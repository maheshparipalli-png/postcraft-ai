import type { createClient } from "@/lib/supabase/server";
import { parseJsonObject } from "@/lib/ai/json";
import { getStudioAIProvider } from "@/lib/ai/orchestrator";
import { getPublicAIConfig } from "@/lib/ai/config";
import { getBrandProfile } from "../studio-store";
import { DELIVERABLE_FORMAT_METADATA, type StudioDeliverableFormat } from "../projects-domain";
import {
  buildDeliverablePrompt,
  isValidDeliverableFormat,
  parseDeliverablePayload,
  type DeliverablePayload,
} from "./domain";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

export type DeliverableRevisionRow = {
  id: string;
  deliverable_id: string;
  revision_number: number;
  payload: DeliverablePayload;
  ai_model: string | null;
  created_by_action: string;
  created_at: string;
};

export type DeliverableWithHistory = {
  id: string;
  project_id: string;
  format: StudioDeliverableFormat;
  title: string;
  status: string;
  current_revision_id: string | null;
  updated_at: string;
  currentPayload: DeliverablePayload | null;
  revisions: DeliverableRevisionRow[];
};

export async function listDeliverablesWithHistory(
  supabase: ServerSupabase,
  userId: string,
  projectId: string,
): Promise<DeliverableWithHistory[]> {
  const { data: deliverables, error } = await supabase
    .from("content_deliverables")
    .select("id,project_id,format,title,status,current_revision_id,updated_at")
    .eq("project_id", projectId)
    .eq("user_id", userId)
    .order("created_at", { ascending: true });

  if (error) throw error;
  const rows = deliverables ?? [];
  if (!rows.length) return [];

  const deliverableIds = rows.map((row) => row.id);
  const { data: revisions, error: revError } = await supabase
    .from("content_revisions")
    .select("id,deliverable_id,revision_number,payload,ai_model,created_by_action,created_at")
    .in("deliverable_id", deliverableIds)
    .eq("user_id", userId)
    .order("revision_number", { ascending: false });

  if (revError) throw revError;
  const revByDeliverable = new Map<string, DeliverableRevisionRow[]>();
  for (const rev of (revisions ?? []) as DeliverableRevisionRow[]) {
    const list = revByDeliverable.get(rev.deliverable_id) ?? [];
    list.push(rev);
    revByDeliverable.set(rev.deliverable_id, list);
  }

  return rows.map((row) => {
    const history = revByDeliverable.get(row.id) ?? [];
    const current = history.find((rev) => rev.id === row.current_revision_id) ?? history[0] ?? null;
    return {
      ...row,
      format: row.format as StudioDeliverableFormat,
      currentPayload: current?.payload ?? null,
      revisions: history,
    };
  });
}

async function appendDeliverableRevision(params: {
  supabase: ServerSupabase;
  userId: string;
  deliverableId: string;
  payload: DeliverablePayload;
  aiModel: string | null;
  createdByAction: string;
  title?: string;
  status?: "draft" | "approved";
}) {
  const { data: latest } = await params.supabase
    .from("content_revisions")
    .select("revision_number")
    .eq("deliverable_id", params.deliverableId)
    .eq("user_id", params.userId)
    .order("revision_number", { ascending: false })
    .limit(1)
    .maybeSingle();

  const nextRevision = (latest?.revision_number ?? 0) + 1;

  const { data: revision, error: revError } = await params.supabase
    .from("content_revisions")
    .insert({
      deliverable_id: params.deliverableId,
      user_id: params.userId,
      revision_number: nextRevision,
      payload: params.payload,
      ai_model: params.aiModel,
      created_by_action: params.createdByAction,
    })
    .select("id,deliverable_id,revision_number,payload,ai_model,created_by_action,created_at")
    .single();

  if (revError) throw revError;

  const updates: Record<string, unknown> = {
    current_revision_id: revision.id,
    updated_at: new Date().toISOString(),
  };
  if (params.title?.trim()) updates.title = params.title.trim().slice(0, 240);
  if (params.status) updates.status = params.status;

  const { data: deliverable, error: delivError } = await params.supabase
    .from("content_deliverables")
    .update(updates)
    .eq("id", params.deliverableId)
    .eq("user_id", params.userId)
    .select("id,project_id,format,title,status,current_revision_id,updated_at")
    .single();

  if (delivError) throw delivError;
  return { deliverable, revision: revision as DeliverableRevisionRow };
}

export async function generateDeliverableForProject(params: {
  supabase: ServerSupabase;
  userId: string;
  projectId: string;
  format: StudioDeliverableFormat;
  customInstruction?: string;
}) {
  if (!isValidDeliverableFormat(params.format)) {
    throw new Error(`Unsupported deliverable format: ${String(params.format)}`);
  }

  const [{ data: project, error: projError }, { data: sources }, { data: strategy }, brandRes] = await Promise.all([
    params.supabase
      .from("content_projects")
      .select("id,title,topic,summary,status")
      .eq("id", params.projectId)
      .eq("user_id", params.userId)
      .maybeSingle(),
    params.supabase
      .from("research_sources")
      .select("title,publisher,extracted_text,verified")
      .eq("project_id", params.projectId)
      .eq("user_id", params.userId)
      .order("created_at", { ascending: true }),
    params.supabase
      .from("content_strategies")
      .select("selected_angle,fact_gaps,editorial_angles")
      .eq("project_id", params.projectId)
      .eq("user_id", params.userId)
      .maybeSingle(),
    getBrandProfile(params.supabase, params.userId),
  ]);

  if (projError) throw projError;
  if (!project) throw new Error("Project not found.");

  const [ai, aiConfig] = await Promise.all([
    getStudioAIProvider({
      userId: params.userId,
      projectId: project.id,
      feature: `deliverable_${params.format}`,
      modality: "text",
    }),
    getPublicAIConfig().catch(() => null),
  ]);

  const prompt = buildDeliverablePrompt({
    format: params.format,
    project,
    sources: sources ?? [],
    strategy,
    brandProfile: brandRes.profile,
    customInstruction: params.customInstruction,
  });

  const raw = await ai.generateText(prompt, {
    format: "json",
    temperature: 0.3,
    numPredict: 2400,
    timeoutMs: 90_000,
  });
  const parsedJson = parseJsonObject(raw, `Studio ${params.format} generation`);
  const payload = parseDeliverablePayload(params.format, parsedJson, project.title);

  const meta = DELIVERABLE_FORMAT_METADATA.find((m) => m.format === params.format);
  const defaultTitle = `${project.title} · ${meta?.label ?? params.format}`.slice(0, 240);

  const { data: existing } = await params.supabase
    .from("content_deliverables")
    .select("id,title")
    .eq("project_id", project.id)
    .eq("user_id", params.userId)
    .eq("format", params.format)
    .maybeSingle();

  let deliverableId = existing?.id;
  if (!deliverableId) {
    const { data: created, error: createError } = await params.supabase
      .from("content_deliverables")
      .insert({
        project_id: project.id,
        user_id: params.userId,
        format: params.format,
        title: defaultTitle,
        status: "draft",
      })
      .select("id")
      .single();
    if (createError) throw createError;
    deliverableId = created.id;
  }

  const saved = await appendDeliverableRevision({
    supabase: params.supabase,
    userId: params.userId,
    deliverableId,
    payload,
    aiModel: aiConfig ? `${aiConfig.provider}:${aiConfig.model}` : null,
    createdByAction: existing ? "ai_regenerate" : "ai_generate",
    status: "draft",
  });

  if (["intake", "analysing", "approved"].includes(project.status)) {
    await params.supabase
      .from("content_projects")
      .update({ status: "producing", updated_at: new Date().toISOString() })
      .eq("id", project.id)
      .eq("user_id", params.userId);
  }

  return saved;
}

export async function updateDeliverableWithRevision(params: {
  supabase: ServerSupabase;
  userId: string;
  projectId: string;
  deliverableId: string;
  payload?: unknown;
  title?: string;
  status?: "draft" | "approved";
  restoreRevisionId?: string;
}) {
  const { data: existing, error } = await params.supabase
    .from("content_deliverables")
    .select("id,format,title,status,current_revision_id")
    .eq("id", params.deliverableId)
    .eq("project_id", params.projectId)
    .eq("user_id", params.userId)
    .maybeSingle();

  if (error) throw error;
  if (!existing) throw new Error("Deliverable not found.");

  if (params.restoreRevisionId) {
    const { data: targetRev, error: revErr } = await params.supabase
      .from("content_revisions")
      .select("id,payload,ai_model")
      .eq("id", params.restoreRevisionId)
      .eq("deliverable_id", existing.id)
      .eq("user_id", params.userId)
      .maybeSingle();
    if (revErr) throw revErr;
    if (!targetRev) throw new Error("Revision not found.");

    return appendDeliverableRevision({
      supabase: params.supabase,
      userId: params.userId,
      deliverableId: existing.id,
      payload: targetRev.payload as DeliverablePayload,
      aiModel: targetRev.ai_model,
      createdByAction: "restore_revision",
      title: params.title,
      status: params.status,
    });
  }

  if (params.payload !== undefined) {
    const normalized = parseDeliverablePayload(
      existing.format as StudioDeliverableFormat,
      params.payload,
      existing.title,
    );
    return appendDeliverableRevision({
      supabase: params.supabase,
      userId: params.userId,
      deliverableId: existing.id,
      payload: normalized,
      aiModel: null,
      createdByAction: params.status === "approved" ? "manual_approve" : "manual_edit",
      title: params.title,
      status: params.status,
    });
  }

  const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (params.title?.trim()) updates.title = params.title.trim().slice(0, 240);
  if (params.status) updates.status = params.status;

  const { data: deliverable, error: updErr } = await params.supabase
    .from("content_deliverables")
    .update(updates)
    .eq("id", existing.id)
    .eq("user_id", params.userId)
    .select("id,project_id,format,title,status,current_revision_id,updated_at")
    .single();
  if (updErr) throw updErr;

  return { deliverable, revision: null };
}

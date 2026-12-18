import crypto from "node:crypto";
import type { createClient } from "@/lib/supabase/server";
import { parseJsonObject } from "@/lib/ai/json";
import { getStudioAIProvider } from "@/lib/ai/orchestrator";
import { userFacingAIError } from "@/lib/ai/errors";
import { isMissingRelationError } from "@/lib/ai/usage";
import { createStudioProject, ensurePersonalWorkspace } from "../studio-store";
import { extractPdfReadableText, inspectUploadedAsset } from "../intelligence/domain";
import {
  buildApplyInspirationProjectInput,
  buildInspirationAnalysisPrompt,
  normalizeInspirationInput,
  parseInspirationAnalysis,
  type InspirationAnalysis,
  type InspirationFormat,
} from "./domain";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;
const PRIVATE_BUCKET = "postcraft-studio-private";

export type InspirationRow = {
  id: string;
  title: string;
  author_label: string;
  source_method: string;
  source_url: string | null;
  raw_text: string;
  asset_path: string | null;
  format_detected: InspirationFormat;
  analysis: Partial<InspirationAnalysis>;
  tags: string[];
  notes: string;
  created_at: string;
  updated_at: string;
};

export async function listInspirationItems(
  supabase: ServerSupabase,
  userId: string,
  filters?: { q?: string; format?: string },
) {
  let query = supabase
    .from("inspiration_items")
    .select("id,title,author_label,source_method,source_url,raw_text,asset_path,format_detected,analysis,tags,notes,created_at,updated_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(60);

  if (filters?.format && filters.format !== "all") {
    query = query.eq("format_detected", filters.format);
  }

  const { data, error } = await query;
  if (error) {
    if (isMissingRelationError(error)) return { items: [] as InspirationRow[], migrationPending: true as const };
    throw error;
  }

  let items = (data ?? []) as InspirationRow[];
  const q = filters?.q?.trim().toLowerCase();
  if (q) {
    items = items.filter((item) => {
      const haystack = [
        item.title,
        item.author_label,
        item.raw_text,
        item.notes,
        item.tags.join(" "),
        item.analysis?.hookArchetype ?? "",
        item.analysis?.structurePattern ?? "",
        item.analysis?.keyTakeaway ?? "",
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }

  return { items, migrationPending: false as const };
}

async function runStructuralAnalysis(params: {
  userId: string;
  sourceMethod: "url" | "text" | "screenshot" | "image" | "pdf";
  formatDetected: InspirationFormat;
  sourceUrl: string | null;
  rawText: string;
  notes: string;
}): Promise<{ analysis: InspirationAnalysis | null; warning: string | null }> {
  if (params.rawText.trim().length < 15) {
    return { analysis: null, warning: "Saved without AI structural analysis (paste post text or extract OCR/PDF text to analyze structure)." };
  }

  try {
    const ai = await getStudioAIProvider({
      userId: params.userId,
      feature: "inspiration_analysis",
      modality: "text",
    });
    const prompt = buildInspirationAnalysisPrompt(params);
    const raw = await ai.generateText(prompt, {
      format: "json",
      temperature: 0.2,
      numPredict: 1200,
      timeoutMs: 60_000,
    });
    const parsed = parseJsonObject(raw, "Inspiration Analysis");
    return {
      analysis: parseInspirationAnalysis(parsed, params.formatDetected),
      warning: null,
    };
  } catch (error) {
    return {
      analysis: null,
      warning: userFacingAIError(error),
    };
  }
}

export async function createInspirationItem(params: {
  supabase: ServerSupabase;
  userId: string;
  body: Record<string, unknown>;
  fileBytes?: Buffer | null;
  fileMime?: string;
  analyzeWithAI?: boolean;
}) {
  const { workspace, migrationPending } = await ensurePersonalWorkspace(params.supabase, params.userId);
  if (migrationPending || !workspace) {
    throw new Error("Studio foundation migration has not been applied yet.");
  }

  let extractedFromPdf = "";
  let assetPath: string | null = null;
  let inspectedKind: "image" | "pdf" | null = null;

  if (params.fileBytes && params.fileBytes.length > 0) {
    const inspected = inspectUploadedAsset(params.fileBytes, params.fileMime);
    inspectedKind = inspected.kind;
    if (inspected.kind === "pdf") {
      extractedFromPdf = extractPdfReadableText(params.fileBytes);
    }

    const storagePath = `${params.userId}/inspiration/${crypto.randomUUID()}.${inspected.extension}`;
    const { error: uploadError } = await params.supabase.storage
      .from(PRIVATE_BUCKET)
      .upload(storagePath, params.fileBytes, {
        contentType: inspected.mimeType,
        upsert: false,
      });

    if (uploadError) {
      throw new Error(`Could not store uploaded file privately: ${uploadError.message}`);
    }
    assetPath = storagePath;
  }

  const rawTextCandidate = typeof params.body.rawText === "string" ? params.body.rawText.trim() : "";
  const mergedRawText = rawTextCandidate || extractedFromPdf;

  let normalized;
  try {
    normalized = normalizeInspirationInput({
      ...params.body,
      rawText: mergedRawText,
      formatDetected:
        typeof params.body.formatDetected === "string" && params.body.formatDetected
          ? params.body.formatDetected
          : inspectedKind === "pdf"
            ? "carousel_pdf"
            : inspectedKind === "image"
              ? "image"
              : undefined,
    });
  } catch (validationError) {
    if (assetPath) {
      await params.supabase.storage.from(PRIVATE_BUCKET).remove([assetPath]).catch(() => null);
    }
    throw validationError;
  }

  const aiResult = params.analyzeWithAI !== false
    ? await runStructuralAnalysis({
        userId: params.userId,
        sourceMethod: normalized.sourceMethod,
        formatDetected: normalized.formatDetected,
        sourceUrl: normalized.sourceUrl,
        rawText: normalized.rawText,
        notes: normalized.notes,
      })
    : { analysis: null, warning: null };

  const mergedTags = aiResult.analysis
    ? [...new Set([...normalized.tags, ...aiResult.analysis.suggestedTags])].slice(0, 12)
    : normalized.tags;

  const { data, error } = await params.supabase
    .from("inspiration_items")
    .insert({
      user_id: params.userId,
      workspace_id: workspace.id,
      title: normalized.title,
      author_label: normalized.authorLabel,
      source_method: normalized.sourceMethod,
      source_url: normalized.sourceUrl,
      raw_text: normalized.rawText,
      asset_path: assetPath,
      format_detected: aiResult.analysis?.formatDetected ?? normalized.formatDetected,
      analysis: aiResult.analysis ?? {},
      tags: mergedTags,
      notes: normalized.notes,
    })
    .select("id,title,author_label,source_method,source_url,raw_text,asset_path,format_detected,analysis,tags,notes,created_at,updated_at")
    .single();

  if (error) {
    if (assetPath) {
      await params.supabase.storage.from(PRIVATE_BUCKET).remove([assetPath]).catch(() => null);
    }
    if (isMissingRelationError(error)) {
      throw new Error("Stage 3 Inspiration migration (20261218120000_inspiration_and_intelligence.sql) has not been applied yet.");
    }
    throw error;
  }

  return { item: data as InspirationRow, warning: aiResult.warning };
}

export async function analyzeInspirationItem(supabase: ServerSupabase, userId: string, itemId: string) {
  const { data: item, error } = await supabase
    .from("inspiration_items")
    .select("id,source_method,format_detected,source_url,raw_text,notes,tags")
    .eq("id", itemId)
    .eq("user_id", userId)
    .maybeSingle();

  if (error) throw error;
  if (!item) throw new Error("Inspiration item not found.");

  const { analysis, warning } = await runStructuralAnalysis({
    userId,
    sourceMethod: item.source_method,
    formatDetected: item.format_detected,
    sourceUrl: item.source_url,
    rawText: item.raw_text,
    notes: item.notes,
  });
  if (!analysis) throw new Error(warning || "Could not analyze inspiration item.");

  const mergedTags = [...new Set([...(item.tags ?? []), ...analysis.suggestedTags])].slice(0, 12);
  const { data: updated, error: updateError } = await supabase
    .from("inspiration_items")
    .update({
      analysis,
      format_detected: analysis.formatDetected,
      tags: mergedTags,
      updated_at: new Date().toISOString(),
    })
    .eq("id", itemId)
    .eq("user_id", userId)
    .select("id,title,author_label,source_method,source_url,raw_text,asset_path,format_detected,analysis,tags,notes,created_at,updated_at")
    .single();

  if (updateError) throw updateError;
  return updated as InspirationRow;
}

export async function deleteInspirationItem(supabase: ServerSupabase, userId: string, itemId: string) {
  const { data: existing, error: fetchError } = await supabase
    .from("inspiration_items")
    .select("id,asset_path")
    .eq("id", itemId)
    .eq("user_id", userId)
    .maybeSingle();

  if (fetchError) throw fetchError;
  if (!existing) throw new Error("Inspiration item not found.");

  const { error } = await supabase
    .from("inspiration_items")
    .delete()
    .eq("id", itemId)
    .eq("user_id", userId);
  if (error) throw error;

  if (existing.asset_path) {
    await supabase.storage.from(PRIVATE_BUCKET).remove([existing.asset_path]).catch(() => null);
  }
}

export async function applyInspirationToStudioProject(params: {
  supabase: ServerSupabase;
  userId: string;
  itemId: string;
  userTopic: string;
  userNotes: string;
}) {
  const { data: item, error } = await params.supabase
    .from("inspiration_items")
    .select("id,title,source_url,analysis")
    .eq("id", params.itemId)
    .eq("user_id", params.userId)
    .maybeSingle();

  if (error) throw error;
  if (!item) throw new Error("Inspiration item not found.");

  const projectInput = buildApplyInspirationProjectInput({
    inspirationTitle: item.title,
    sourceUrl: item.source_url,
    analysis: (item.analysis ?? {}) as Partial<InspirationAnalysis>,
    userTopic: params.userTopic,
    userNotes: params.userNotes,
  });

  return createStudioProject(params.supabase, params.userId, projectInput);
}

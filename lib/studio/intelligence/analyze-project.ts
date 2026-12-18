import type { createClient } from "@/lib/supabase/server";
import { getStudioAIProvider } from "@/lib/ai/orchestrator";
import { parseJsonObject } from "@/lib/ai/json";
import { verifySourceUrl } from "@/lib/research/verify-source";
import { getBrandProfile } from "@/lib/studio/studio-store";
import {
  buildProjectIntelligencePrompt,
  isLinkedInPostUrl,
  parseIntelligenceResponse,
} from "./domain";
import { STUDIO_DELIVERABLE_FORMATS, type StudioDeliverableFormat } from "../projects-domain";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

export async function analyzeStudioProject(params: {
  supabase: ServerSupabase;
  userId: string;
  projectId: string;
  verifySources?: boolean;
}) {
  const { data: project, error: projectError } = await params.supabase
    .from("content_projects")
    .select("id,title,topic,source_kind,summary,status")
    .eq("id", params.projectId)
    .eq("user_id", params.userId)
    .maybeSingle();

  if (projectError) throw projectError;
  if (!project) throw new Error("Project not found.");

  const [{ data: sourcesData }, { profile: brandProfile }] = await Promise.all([
    params.supabase
      .from("research_sources")
      .select("id,url,title,publisher,content_source,extracted_text,verified")
      .eq("project_id", project.id)
      .eq("user_id", params.userId)
      .order("created_at", { ascending: true }),
    getBrandProfile(params.supabase, params.userId),
  ]);

  const sources = sourcesData ?? [];

  if (params.verifySources) {
    for (const src of sources) {
      // Never scrape LinkedIn URLs; only verify public external articles and YouTube URLs.
      if (!src.verified && src.url && !isLinkedInPostUrl(src.url)) {
        try {
          const verified = await verifySourceUrl(src.url);
          const mergedText = verified.content || verified.summary || src.extracted_text;
          await params.supabase
            .from("research_sources")
            .update({
              title: verified.title || src.title,
              publisher: verified.source || src.publisher,
              content_source: verified.contentSource,
              extracted_text: mergedText.slice(0, 50000),
              verified: true,
            })
            .eq("id", src.id)
            .eq("user_id", params.userId);
          src.title = verified.title || src.title;
          src.publisher = verified.source || src.publisher;
          src.extracted_text = mergedText;
          src.verified = true;
        } catch {
          // Keep source as unverified note if live verification fails.
        }
      }
    }
  }

  const prompt = buildProjectIntelligencePrompt({
    title: project.title,
    topic: project.topic,
    summary: project.summary,
    sources,
    brandProfile,
  });

  const ai = await getStudioAIProvider({
    userId: params.userId,
    projectId: project.id,
    feature: "studio_intelligence",
    modality: "text",
  });

  const rawText = await ai.generateText(prompt, {
    format: "json",
    temperature: 0.2,
    numPredict: 2000,
    timeoutMs: 90_000,
  });

  const parsedJson = parseJsonObject(rawText, "Content Intelligence");
  const intelligence = parseIntelligenceResponse(parsedJson, project.topic || project.title);

  if (sources[0]?.id && intelligence.claims.length) {
    await params.supabase
      .from("research_sources")
      .update({ claims: intelligence.claims })
      .eq("id", sources[0].id)
      .eq("user_id", params.userId);
  }

  const selectedAngle = intelligence.editorialAngles[0]?.angle || "";
  const { data: strategy, error: strategyError } = await params.supabase
    .from("content_strategies")
    .upsert(
      {
        project_id: project.id,
        user_id: params.userId,
        editorial_angles: intelligence.editorialAngles,
        fact_gaps: intelligence.factGaps,
        recommended_formats: intelligence.recommendedFormats,
        selected_angle: selectedAngle,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "project_id" },
    )
    .select("id,editorial_angles,selected_angle,fact_gaps,recommended_formats,approved_at,updated_at")
    .single();

  if (strategyError) throw strategyError;

  const nextStatus = project.status === "intake" ? "analysing" : project.status;
  await params.supabase
    .from("content_projects")
    .update({ status: nextStatus, updated_at: new Date().toISOString() })
    .eq("id", project.id)
    .eq("user_id", params.userId);

  return { intelligence, strategy, status: nextStatus };
}

export async function approveStudioStrategy(params: {
  supabase: ServerSupabase;
  userId: string;
  projectId: string;
  selectedAngle: string;
  recommendedFormats: string[];
  userPerspective?: string;
}) {
  const validFormats = new Set<string>(STUDIO_DELIVERABLE_FORMATS);
  const formats = [...new Set(params.recommendedFormats.filter((f): f is StudioDeliverableFormat => validFormats.has(f)))];
  const selectedAngle = params.selectedAngle.trim().slice(0, 1000);
  if (!selectedAngle) {
    throw new Error("Select or enter an editorial angle before approving.");
  }
  if (!formats.length) {
    throw new Error("Select at least one output format to produce.");
  }

  const { data: strategy, error } = await params.supabase
    .from("content_strategies")
    .upsert(
      {
        project_id: params.projectId,
        user_id: params.userId,
        selected_angle: selectedAngle,
        recommended_formats: formats,
        approved_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      { onConflict: "project_id" },
    )
    .select("id,editorial_angles,selected_angle,fact_gaps,recommended_formats,approved_at,updated_at")
    .single();

  if (error) throw error;

  const perspective = params.userPerspective?.trim().slice(0, 8000);
  if (perspective) {
    await params.supabase.from("research_sources").insert({
      project_id: params.projectId,
      user_id: params.userId,
      title: "Author perspective & factual clarifications",
      publisher: "Author input",
      content_source: "user_note",
      extracted_text: perspective,
      verified: false,
    });
  }

  await params.supabase
    .from("content_projects")
    .update({ status: "approved", updated_at: new Date().toISOString() })
    .eq("id", params.projectId)
    .eq("user_id", params.userId);

  return { strategy, status: "approved" as const };
}

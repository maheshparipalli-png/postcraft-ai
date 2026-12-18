import { NextResponse } from "next/server";
import { getBillingAccess } from "@/lib/billing/access";
import { httpStatusForAIError, userFacingAIError } from "@/lib/ai/errors";
import { parseJsonObject } from "@/lib/ai/json";
import { getStudioAIProvider } from "@/lib/ai/orchestrator";
import { createClient } from "@/lib/supabase/server";
import { getBrandProfile, getStudioProjectDetail } from "@/lib/studio/studio-store";
import {
  buildStoryScriptPrompt,
  parseStoryStoryboardResponse,
  STORY_NARRATIVE_MODES,
  type StoryNarrativeMode,
} from "@/lib/video/story-engine";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function POST(request: Request) {
  const access = await getBillingAccess();
  if (!access.authenticated || !access.user) {
    return NextResponse.json({ error: "Please sign in to generate a storyboard." }, { status: 401 });
  }
  if (!access.allowed) {
    return NextResponse.json({ error: "Start your free trial or subscribe to continue." }, { status: 402 });
  }

  try {
    const body = (await request.json()) as {
      studioProjectId?: unknown;
      mode?: unknown;
      topic?: unknown;
      audience?: unknown;
      aspectRatio?: unknown;
      sourceMaterial?: unknown;
    };

    const modeRaw = typeof body?.mode === "string" ? body.mode : "explainer";
    const mode: StoryNarrativeMode = STORY_NARRATIVE_MODES.some((m) => m.id === modeRaw)
      ? (modeRaw as StoryNarrativeMode)
      : "explainer";

    const supabase = await createClient();
    const [{ profile: brandProfile }, projectDetail] = await Promise.all([
      getBrandProfile(supabase, access.user.id),
      typeof body?.studioProjectId === "string" && body.studioProjectId.trim()
        ? getStudioProjectDetail(supabase, access.user.id, body.studioProjectId.trim()).catch(() => ({ project: null }))
        : Promise.resolve({ project: null }),
    ]);

    const studioProject = projectDetail.project;
    const topic =
      (typeof body?.topic === "string" && body.topic.trim()) ||
      studioProject?.topic ||
      studioProject?.title ||
      "";
    const sourceMaterial =
      (typeof body?.sourceMaterial === "string" && body.sourceMaterial.trim()) ||
      [
        studioProject?.summary,
        ...(studioProject?.sources ?? []).map((s) => `${s.title}: ${s.extracted_text.slice(0, 1500)}`),
      ]
        .filter(Boolean)
        .join("\n\n");

    if (!topic && !sourceMaterial) {
      return NextResponse.json({ error: "Provide a story topic or source notes first." }, { status: 400 });
    }

    const audience =
      (typeof body?.audience === "string" && body.audience.trim()) ||
      brandProfile?.audience ||
      "LinkedIn professionals";
    const aspectRatio = typeof body?.aspectRatio === "string" ? body.aspectRatio : "9:16";

    const ai = await getStudioAIProvider({
      userId: access.user.id,
      projectId: studioProject?.id ?? null,
      feature: `story_script_${mode}`,
      modality: "text",
    });

    const prompt = buildStoryScriptPrompt({
      mode,
      topic: topic || sourceMaterial.slice(0, 120),
      audience,
      aspectRatio,
      sourceMaterial: sourceMaterial || topic,
      brandProfile,
    });

    const raw = await ai.generateText(prompt, {
      format: "json",
      temperature: 0.25,
      numPredict: 2000,
      timeoutMs: 90_000,
    });

    const parsedJson = parseJsonObject(raw, "Story Studio script");
    const storyboard = parseStoryStoryboardResponse(parsedJson, topic || "Story Video");
    return NextResponse.json({ storyboard, mode });
  } catch (error) {
    return NextResponse.json({ error: userFacingAIError(error) }, { status: httpStatusForAIError(error) });
  }
}

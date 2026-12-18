import { NextResponse } from "next/server";
import { getBillingAccess } from "@/lib/billing/access";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { isValidRenderPreset } from "@/lib/video/story-engine";
import { executeRenderComposition } from "@/lib/video/worker-runner";
import type { TTSProviderPreference } from "@/lib/video/tts-router";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

function failure(message: string, status: number) {
  return NextResponse.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const access = await getBillingAccess();
  if (!access.authenticated || !access.user) return failure("Please sign in first.", 401);
  if (!access.allowed) return failure("Start your free trial or subscribe to continue.", 402);

  let body: {
    projectId?: unknown;
    preset?: unknown;
    voiceId?: unknown;
    ttsProvider?: unknown;
    subtitleMode?: unknown;
    musicAssetId?: unknown;
    musicVolume?: unknown;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return failure("Invalid render request.", 400);
  }

  if (typeof body.projectId !== "string" || !/^[0-9a-f-]{36}$/i.test(body.projectId)) {
    return failure("Save the project before rendering.", 400);
  }

  const supabase = await createClient();
  const [{ data: project }, { data: assets }] = await Promise.all([
    supabase
      .from("video_projects")
      .select("id,title,aspect_ratio,script,scenes")
      .eq("id", body.projectId)
      .eq("user_id", access.user.id)
      .maybeSingle(),
    supabase
      .from("video_assets")
      .select("id,storage_path,mime_type,size_bytes,kind,rights_confirmed")
      .eq("project_id", body.projectId)
      .eq("user_id", access.user.id),
  ]);

  if (!project) return failure("Video Studio project not found.", 404);

  try {
    const admin = createAdminClient();
    const result = await executeRenderComposition({
      storageClient: admin,
      userId: access.user.id,
      project,
      assets: assets ?? [],
      preset: isValidRenderPreset(body.preset) ? body.preset : undefined,
      voiceId: typeof body.voiceId === "string" && body.voiceId.trim() ? body.voiceId.trim() : "af_heart",
      ttsProvider: ["auto", "freellmapi", "self_hosted", "kokoro_free"].includes(String(body.ttsProvider))
        ? (String(body.ttsProvider) as TTSProviderPreference)
        : "auto",
      subtitleMode: ["none", "soft_sub", "burn_in"].includes(String(body.subtitleMode))
        ? (String(body.subtitleMode) as "none" | "soft_sub" | "burn_in")
        : "soft_sub",
      musicAssetId:
        typeof body.musicAssetId === "string" && /^[0-9a-f-]{36}$/i.test(body.musicAssetId)
          ? body.musicAssetId
          : null,
      musicVolume: typeof body.musicVolume === "number" ? body.musicVolume : 0.18,
    });

    return NextResponse.json(
      {
        asset: result.asset,
        ttsProvider: result.ttsProvider,
        cost:
          result.ttsProvider === "kokoro_free"
            ? "$0 provider charge; Hugging Face ZeroGPU daily quota consumed for narration"
            : `Rendered using ${result.ttsProvider}`,
      },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Video render failed.";
    await supabase
      .from("video_projects")
      .update({ status: "failed", last_error: message.slice(0, 1000), updated_at: new Date().toISOString() })
      .eq("id", project.id)
      .eq("user_id", access.user.id);
    return failure(message, 502);
  }
}

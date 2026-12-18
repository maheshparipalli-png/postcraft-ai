import { NextResponse } from "next/server";
import { getBillingAccess } from "@/lib/billing/access";
import { isMissingRelationError } from "@/lib/ai/usage";
import { createClient } from "@/lib/supabase/server";
import { isValidRenderPreset } from "@/lib/video/story-engine";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const access = await getBillingAccess();
  if (!access.authenticated || !access.user) {
    return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
  }
  if (!access.allowed) {
    return NextResponse.json({ error: "Start your free trial or subscribe to continue." }, { status: 402 });
  }

  const { searchParams } = new URL(request.url);
  const videoProjectId = searchParams.get("videoProjectId")?.trim() || "";
  const supabase = await createClient();

  let query = supabase
    .from("render_jobs")
    .select("id,video_project_id,studio_project_id,status,preset,voice_id,tts_provider,subtitle_mode,progress,output_asset_id,error_message,attempt,created_at,updated_at,completed_at")
    .eq("user_id", access.user.id)
    .order("created_at", { ascending: false })
    .limit(20);

  if (videoProjectId) {
    query = query.eq("video_project_id", videoProjectId);
  }

  const { data, error } = await query;
  if (error) {
    if (isMissingRelationError(error)) {
      return NextResponse.json({ jobs: [], migrationPending: true });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const rows = data ?? [];
  const assetIds = rows.map((r) => r.output_asset_id).filter(Boolean) as string[];
  const signedByAssetId = new Map<string, string>();
  if (assetIds.length) {
    const { data: assets } = await supabase
      .from("video_assets")
      .select("id,storage_path")
      .in("id", assetIds)
      .eq("user_id", access.user.id);
    for (const asset of assets ?? []) {
      const { data: signed } = await supabase.storage.from("postcraft-videos").createSignedUrl(asset.storage_path, 3600);
      if (signed?.signedUrl) signedByAssetId.set(asset.id, signed.signedUrl);
    }
  }

  return NextResponse.json({
    migrationPending: false,
    jobs: rows.map((job) => ({
      ...job,
      outputSignedUrl: job.output_asset_id ? signedByAssetId.get(job.output_asset_id) ?? null : null,
    })),
  });
}

export async function POST(request: Request) {
  const access = await getBillingAccess();
  if (!access.authenticated || !access.user) {
    return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
  }
  if (!access.allowed) {
    return NextResponse.json({ error: "Start your free trial or subscribe to continue." }, { status: 402 });
  }

  try {
    const body = (await request.json()) as {
      videoProjectId?: unknown;
      studioProjectId?: unknown;
      preset?: unknown;
      voiceId?: unknown;
      ttsProvider?: unknown;
      subtitleMode?: unknown;
      musicAssetId?: unknown;
      musicVolume?: unknown;
    };

    const videoProjectId = typeof body?.videoProjectId === "string" ? body.videoProjectId.trim() : "";
    if (!/^[0-9a-f-]{36}$/i.test(videoProjectId)) {
      return NextResponse.json({ error: "Save the Video Studio project before queueing a render." }, { status: 400 });
    }

    const supabase = await createClient();
    const { data: project } = await supabase
      .from("video_projects")
      .select("id,scenes,script")
      .eq("id", videoProjectId)
      .eq("user_id", access.user.id)
      .maybeSingle();

    if (!project) {
      return NextResponse.json({ error: "Video Studio project not found." }, { status: 404 });
    }

    const preset = isValidRenderPreset(body?.preset) ? body.preset : "portrait_1080";
    const voiceId = typeof body?.voiceId === "string" && body.voiceId.trim() ? body.voiceId.trim().slice(0, 80) : "af_heart";
    const ttsProvider = ["auto", "freellmapi", "self_hosted", "kokoro_free", "custom_audio"].includes(String(body?.ttsProvider))
      ? String(body.ttsProvider)
      : "auto";
    const subtitleMode = ["none", "soft_sub", "burn_in"].includes(String(body?.subtitleMode))
      ? String(body.subtitleMode)
      : "soft_sub";
    const musicAssetId =
      typeof body?.musicAssetId === "string" && /^[0-9a-f-]{36}$/i.test(body.musicAssetId)
        ? body.musicAssetId
        : null;
    const musicVolume = Math.max(0, Math.min(0.6, Number(body?.musicVolume ?? 0.18)));
    const studioProjectId =
      typeof body?.studioProjectId === "string" && /^[0-9a-f-]{36}$/i.test(body.studioProjectId)
        ? body.studioProjectId
        : null;

    const { data: job, error } = await supabase
      .from("render_jobs")
      .insert({
        user_id: access.user.id,
        video_project_id: videoProjectId,
        studio_project_id: studioProjectId,
        status: "queued",
        preset,
        voice_id: voiceId,
        tts_provider: ttsProvider,
        subtitle_mode: subtitleMode,
        music_asset_id: musicAssetId,
        music_volume: musicVolume,
      })
      .select("id,video_project_id,status,preset,voice_id,tts_provider,subtitle_mode,progress,created_at")
      .single();

    if (error) {
      if (isMissingRelationError(error)) {
        return NextResponse.json({ error: "Stage 5 migration (20261218140000_story_studio_and_render_jobs.sql) has not been applied yet." }, { status: 503 });
      }
      throw error;
    }

    return NextResponse.json({ job }, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not queue render job." },
      { status: 400 },
    );
  }
}

export async function PATCH(request: Request) {
  const access = await getBillingAccess();
  if (!access.authenticated || !access.user) {
    return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
  }
  if (!access.allowed) {
    return NextResponse.json({ error: "Start your free trial or subscribe to continue." }, { status: 402 });
  }

  try {
    const body = (await request.json()) as { jobId?: unknown; action?: unknown };
    const jobId = typeof body?.jobId === "string" ? body.jobId.trim() : "";
    const action = body?.action === "cancel" || body?.action === "retry" ? body.action : null;
    if (!/^[0-9a-f-]{36}$/i.test(jobId) || !action) {
      return NextResponse.json({ error: "Provide jobId and action (cancel or retry)." }, { status: 400 });
    }

    const supabase = await createClient();
    const { data: existing } = await supabase
      .from("render_jobs")
      .select("id,status,attempt,max_attempts")
      .eq("id", jobId)
      .eq("user_id", access.user.id)
      .maybeSingle();
    if (!existing) return NextResponse.json({ error: "Render job not found." }, { status: 404 });

    if (action === "cancel" && existing.status !== "queued") {
      return NextResponse.json({ error: "Only queued render jobs can be cancelled." }, { status: 409 });
    }
    if (action === "retry" && existing.status !== "failed" && existing.status !== "cancelled") {
      return NextResponse.json({ error: "Only failed or cancelled render jobs can be retried." }, { status: 409 });
    }

    if (action === "retry" && existing.attempt >= existing.max_attempts) {
      return NextResponse.json({ error: "This job has exhausted its retry limit. Queue a new render." }, { status: 409 });
    }

    const updates =
      action === "cancel"
        ? { status: "cancelled", lease_until: null, updated_at: new Date().toISOString() }
        : { status: "queued", progress: 0, error_code: null, error_message: null, lease_until: null, updated_at: new Date().toISOString() };

    const { data: job, error } = await supabase
      .from("render_jobs")
      .update(updates)
      .eq("id", jobId)
      .eq("user_id", access.user.id)
      .eq("status", existing.status)
      .select("id,video_project_id,status,preset,progress,error_message,updated_at")
      .single();
    if (error) throw error;
    return NextResponse.json({ job });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not update render job." },
      { status: 400 },
    );
  }
}

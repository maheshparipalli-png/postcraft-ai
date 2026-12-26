import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { generateFreeLtxScene } from "@/lib/video/free-providers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const PROVIDER = "Hugging Face ZeroGPU";
const MODEL = "LTX Video 0.9.8 Distilled (Lightricks Space)";
const DAILY_SCENE_LIMIT = 5;

function jsonError(message: string, status: number) {
  return NextResponse.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return jsonError("Please sign in first.", 401);
  let body: Record<string, unknown>;
  try { body = await request.json() as Record<string, unknown>; } catch { return jsonError("Invalid scene request.", 400); }
  const projectId = typeof body.projectId === "string" ? body.projectId : "";
  const sceneId = typeof body.sceneId === "string" ? body.sceneId : "";
  const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
  if (!/^[0-9a-f-]{36}$/i.test(projectId) || !/^[0-9a-f-]{1,80}$/i.test(sceneId)) return jsonError("Save the project and scene before generating.", 400);
  if (!prompt || prompt.length > 4000) return jsonError("Scene prompt must be between 1 and 4,000 characters.", 400);

  const { data: project, error: projectError } = await supabase.from("video_projects")
    .select("id,aspect_ratio,scenes,status").eq("id", projectId).single();
  if (projectError || !project) return jsonError("Video Studio project not found.", 404);
  const scenes = Array.isArray(project.scenes) ? project.scenes as Array<Record<string, unknown>> : [];
  const scene = scenes.find((candidate) => candidate.id === sceneId);
  if (!scene) return jsonError("Scene is not part of this Video Studio project.", 404);

  const midnight = new Date();
  midnight.setUTCHours(0, 0, 0, 0);
  const [{ count: todayCount }, { data: active }] = await Promise.all([
    supabase.from("video_generations").select("id", { count: "exact", head: true }).gte("created_at", midnight.toISOString()),
    supabase.from("video_generations").select("id").eq("status", "running").limit(1),
  ]);
  if (active?.length) return jsonError("A Video Studio scene is already generating. Wait for it to finish before starting another.", 429);
  if ((todayCount ?? 0) >= DAILY_SCENE_LIMIT) return jsonError("The free ZeroGPU scene limit for today has been reached. Try again after the quota resets.", 429);

  const { data: generation, error: insertError } = await supabase.from("video_generations").insert({
    user_id: user.id,
    project_id: projectId,
    scene_id: sceneId,
    provider: PROVIDER,
    model: MODEL,
    prompt,
    status: "running",
    started_at: new Date().toISOString(),
  }).select("id").single();
  if (insertError || !generation) return jsonError("Scene generation could not start right now. Your project draft is still available.", 503);

  try {
    const aspectRatio = project.aspect_ratio;
    const size = aspectRatio === "16:9" ? { width: 1024, height: 576 }
      : aspectRatio === "1:1" ? { width: 512, height: 512 }
      : aspectRatio === "4:5" ? { width: 768, height: 960 }
      : { width: 576, height: 1024 };
    const bytes = await generateFreeLtxScene({ prompt, ...size, durationSeconds: 3 });
    const storagePath = `${user.id}/${projectId}/scenes/${sceneId}-${crypto.randomUUID()}.mp4`;
    const { error: uploadError } = await supabase.storage.from("postcraft-videos").upload(storagePath, bytes, {
      contentType: "video/mp4",
      cacheControl: "3600",
      upsert: false,
    });
    if (uploadError) throw new Error("Free inference succeeded, but PostCraft could not store its scene file.");

    const { data: asset, error: assetError } = await supabase.from("video_assets").insert({
      user_id: user.id,
      project_id: projectId,
      kind: "scene",
      storage_path: storagePath,
      mime_type: "video/mp4",
      size_bytes: bytes.length,
      scene_id: sceneId,
      rights_confirmed: true,
      provider: PROVIDER,
      model: MODEL,
    }).select("id,storage_path,size_bytes,created_at").single();
    if (assetError || !asset) {
      await supabase.storage.from("postcraft-videos").remove([storagePath]);
      throw new Error("Could not save generated-scene metadata.");
    }

    const nextScenes = scenes.map((item) => item.id === sceneId ? { ...item, assetId: asset.id } : item);
    await Promise.all([
      supabase.from("video_generations").update({ status: "completed", output_asset_id: asset.id, completed_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", generation.id),
      supabase.from("video_projects").update({ scenes: nextScenes, updated_at: new Date().toISOString(), last_error: null }).eq("id", projectId),
    ]);
    const { data: signed } = await supabase.storage.from("postcraft-videos").createSignedUrl(storagePath, 3600);
    return NextResponse.json({
      asset: { id: asset.id, sceneId, signedUrl: signed?.signedUrl ?? null, sizeBytes: asset.size_bytes, createdAt: asset.created_at },
      provider: PROVIDER,
      model: MODEL,
      cost: "$0 provider charge; Hugging Face ZeroGPU daily quota is consumed",
    }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = "Scene generation is temporarily unavailable. Your project draft is still available.";
    console.warn("[Video Studio] Scene generation failed", {
      kind: error instanceof Error ? error.name : "unknown",
    });
    await Promise.all([
      supabase.from("video_generations").update({ status: "failed", error_code: "free_inference_failed", error_message: message.slice(0, 1000), completed_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", generation.id),
      supabase.from("video_projects").update({ status: "failed", last_error: message.slice(0, 1000), updated_at: new Date().toISOString() }).eq("id", projectId),
    ]);
    return jsonError(message, 502);
  }
}

import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };
const projectFields = "id,title,topic,audience,aspect_ratio,script,scenes,source_records,status,last_error,created_at,updated_at";

function jsonError(message: string, status: number) {
  return NextResponse.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } });
}

export async function GET(_request: Request, { params }: Context) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return jsonError("Please sign in first.", 401);
  const { id } = await params;
  const { data: project, error } = await supabase.from("video_projects").select(projectFields).eq("id", id).single();
  if (error || !project) return jsonError("Video Studio project not found.", 404);
  const [{ data: assets }, { data: generations }, { data: publications }] = await Promise.all([
    supabase.from("video_assets").select("id,kind,storage_path,mime_type,original_filename,size_bytes,scene_id,source_url,license_kind,license_url,creator,attribution,rights_confirmed,provider,model,created_at").eq("project_id", id).order("created_at", { ascending: false }),
    supabase.from("video_generations").select("id,scene_id,provider,model,status,output_asset_id,error_code,error_message,started_at,completed_at,created_at").eq("project_id", id).order("created_at", { ascending: false }).limit(50),
    supabase.from("video_publications").select("id,asset_id,caption,status,linkedin_video_urn,linkedin_post_urn,error_message,created_at,uploaded_at,published_at").eq("project_id", id).order("created_at", { ascending: false }).limit(50),
  ]);
  const withUrls = await Promise.all((assets ?? []).map(async (asset) => {
    const { data } = await supabase.storage.from("postcraft-videos").createSignedUrl(asset.storage_path, 3600);
    return { ...asset, signedUrl: data?.signedUrl ?? null };
  }));
  return NextResponse.json({ project, assets: withUrls, generations: generations ?? [], publications: publications ?? [] }, { headers: { "Cache-Control": "no-store" } });
}

export async function PUT(request: Request, { params }: Context) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return jsonError("Please sign in first.", 401);
  const { id } = await params;
  let body: Record<string, unknown>;
  try { body = await request.json() as Record<string, unknown>; } catch { return jsonError("Invalid project payload.", 400); }
  const update: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (typeof body.title === "string") update.title = body.title.trim().slice(0, 300) || "Untitled video";
  if (typeof body.topic === "string") update.topic = body.topic.trim().slice(0, 1000);
  if (typeof body.audience === "string") update.audience = body.audience.trim().slice(0, 300);
  if (typeof body.script === "string") update.script = body.script.trim().slice(0, 30_000);
  if (Array.isArray(body.scenes) && body.scenes.length <= 20) update.scenes = body.scenes;
  if (Array.isArray(body.sourceRecords) && body.sourceRecords.length <= 100) update.source_records = body.sourceRecords;
  if (["9:16", "16:9", "1:1", "4:5"].includes(String(body.aspectRatio))) update.aspect_ratio = body.aspectRatio;
  const { data, error } = await supabase.from("video_projects").update(update).eq("id", id).select(projectFields).single();
  if (error || !data) return jsonError("Could not save this Video Studio project.", 404);
  return NextResponse.json({ project: data }, { headers: { "Cache-Control": "no-store" } });
}


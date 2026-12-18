import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function jsonError(message: string, status: number) {
  return NextResponse.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } });
}

export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return jsonError("Please sign in first.", 401);
  const { data, error } = await supabase.from("video_projects")
    .select("id,title,topic,audience,aspect_ratio,script,scenes,source_records,status,last_error,created_at,updated_at")
    .order("updated_at", { ascending: false }).limit(50);
  if (error) return jsonError("Could not load Video Studio projects.", 500);
  return NextResponse.json({ projects: data ?? [] }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return jsonError("Please sign in first.", 401);
  let body: Record<string, unknown>;
  try { body = await request.json() as Record<string, unknown>; } catch { return jsonError("Invalid project payload.", 400); }
  const title = typeof body.title === "string" ? body.title.trim().slice(0, 300) : "Untitled video";
  const topic = typeof body.topic === "string" ? body.topic.trim().slice(0, 1000) : "";
  const audience = typeof body.audience === "string" ? body.audience.trim().slice(0, 300) : "LinkedIn audience";
  const script = typeof body.script === "string" ? body.script.trim() : "";
  const aspectRatio = body.aspectRatio;
  const scenes = Array.isArray(body.scenes) ? body.scenes : [];
  const sourceRecords = Array.isArray(body.sourceRecords) ? body.sourceRecords : [];
  if (script.length > 30_000 || scenes.length > 20 || sourceRecords.length > 100) return jsonError("Project exceeds the Video Studio limits.", 413);
  const { data, error } = await supabase.from("video_projects").insert({
    user_id: user.id,
    title: title || "Untitled video",
    topic,
    audience,
    aspect_ratio: ["9:16", "16:9", "1:1", "4:5"].includes(String(aspectRatio)) ? aspectRatio : "9:16",
    script,
    scenes,
    source_records: sourceRecords,
    status: "draft",
  }).select("id,title,topic,audience,aspect_ratio,script,scenes,source_records,status,created_at,updated_at").single();
  if (error || !data) return jsonError("Could not save the Video Studio project. Apply the Video Studio database migration first.", 503);
  return NextResponse.json({ project: data }, { status: 201, headers: { "Cache-Control": "no-store" } });
}

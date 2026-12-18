import path from "node:path";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const MAX_FILE_BYTES = 500 * 1024 * 1024;

function fail(message: string, status: number) {
  return NextResponse.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return fail("Please sign in first.", 401);
  let body: Record<string, unknown>;
  try { body = await request.json() as Record<string, unknown>; } catch { return fail("Invalid uploaded-video metadata.", 400); }
  const projectId = typeof body.projectId === "string" ? body.projectId : "";
  const storagePath = typeof body.storagePath === "string" ? body.storagePath : "";
  const mime = typeof body.mimeType === "string" ? body.mimeType : "";
  const size = Number(body.sizeBytes);
  const licenseKind = body.licenseKind;
  if (!/^[0-9a-f-]{36}$/i.test(projectId) || !new RegExp(`^${user.id}/${projectId}/uploads/[0-9a-f-]{36}\\.(mp4|webm|mov)$`, "i").test(storagePath)) return fail("Invalid project or storage path.", 400);
  if (!new Set(["video/mp4", "video/webm", "video/quicktime"]).has(mime) || !Number.isSafeInteger(size) || size < 1 || size > MAX_FILE_BYTES) return fail("Use MP4, WebM, or MOV video up to 500 MB.", 413);
  if (!new Set(["owned", "licensed", "creative-commons", "public-domain"]).has(String(licenseKind)) || body.rightsConfirmed !== true) return fail("Confirm the required rights before uploading.", 422);
  const detailsRequired = licenseKind !== "owned";
  const sourceUrl = typeof body.sourceUrl === "string" ? body.sourceUrl.trim().slice(0, 1000) : "";
  const licenseUrl = typeof body.licenseUrl === "string" ? body.licenseUrl.trim().slice(0, 1000) : "";
  if (detailsRequired && (!/^https:\/\//i.test(sourceUrl) || !/^https:\/\//i.test(licenseUrl))) return fail("Add the HTTPS source and license/permission evidence URLs.", 422);
  const { data: project } = await supabase.from("video_projects").select("id").eq("id", projectId).single();
  if (!project) return fail("Video Studio project not found.", 404);
  const filename = path.posix.basename(storagePath);
  const { data: listed, error: listError } = await supabase.storage.from("postcraft-videos").list(`${user.id}/${projectId}/uploads`, { search: filename, limit: 10 });
  const stored = listed?.find((item) => item.name === filename);
  if (listError || !stored || Number(stored.metadata?.size ?? 0) !== size) return fail("The uploaded object could not be verified. Retry the upload.", 409);
  const { data, error } = await supabase.from("video_assets").insert({
    user_id: user.id, project_id: projectId, kind: "upload", storage_path: storagePath,
    mime_type: mime, original_filename: typeof body.filename === "string" ? body.filename.replace(/[\\/\0]/g, "_").slice(0, 255) : filename, size_bytes: size, source_url: sourceUrl || null,
    license_kind: licenseKind, license_url: licenseUrl || null,
    creator: typeof body.creator === "string" ? body.creator.trim().slice(0, 160) : null,
    attribution: typeof body.attribution === "string" ? body.attribution.trim().slice(0, 500) : null,
    rights_confirmed: true,
  }).select("id,storage_path,mime_type,size_bytes,source_url,license_kind,license_url,creator,attribution,rights_confirmed,created_at").single();
  if (error || !data) return fail("Could not save uploaded-video metadata.", 503);
  const { data: signed } = await supabase.storage.from("postcraft-videos").createSignedUrl(storagePath, 3600);
  return NextResponse.json({ asset: { ...data, signedUrl: signed?.signedUrl ?? null } }, { status: 201, headers: { "Cache-Control": "no-store" } });
}

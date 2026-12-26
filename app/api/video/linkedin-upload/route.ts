import { NextRequest, NextResponse } from "next/server";
import { decryptLinkedInSession, linkedinCookieName } from "@/lib/linkedin";
import { getBillingAccess } from "@/lib/billing/access";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;
const MAX_LINKEDIN_VIDEO_BYTES = 200 * 1024 * 1024;

function headers(token: string) {
  return { Authorization: `Bearer ${token}`, "Content-Type": "application/json", "Linkedin-Version": process.env.LINKEDIN_VERSION || "202601", "X-Restli-Protocol-Version": "2.0.0" };
}
function fail(message: string, status: number) {
  return NextResponse.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } });
}
function validUploadUrl(value: unknown) {
  if (typeof value !== "string") return false;
  try { const url = new URL(value); return url.protocol === "https:" && (url.hostname === "linkedin.com" || url.hostname.endsWith(".linkedin.com")); } catch { return false; }
}

export async function POST(request: NextRequest) {
  const cookie = request.cookies.get(linkedinCookieName())?.value;
  const session = cookie ? decryptLinkedInSession(cookie) : null;
  if (!session) return fail("Connect your LinkedIn account first.", 401);
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || session.userId !== user.id) return fail("LinkedIn connection does not belong to this account. Reconnect LinkedIn.", 403);
  const billing = await getBillingAccess();
  if (!billing.allowed) return fail("Your PostCraft account does not currently have publishing access.", 402);
  let body: Record<string, unknown>;
  try { body = await request.json() as Record<string, unknown>; } catch { return fail("Invalid LinkedIn video upload request.", 400); }
  const projectId = typeof body.projectId === "string" ? body.projectId : "";
  const assetId = typeof body.assetId === "string" ? body.assetId : "";
  const caption = typeof body.caption === "string" ? body.caption.trim() : "";
  if (!/^[0-9a-f-]{36}$/i.test(projectId) || !/^[0-9a-f-]{36}$/i.test(assetId)) return fail("Choose a saved project and rendered video.", 400);
  if (!caption || caption.length > 3000) return fail("Add a caption of 1 to 3,000 characters.", 400);

  const [{ data: project }, { data: asset }] = await Promise.all([
    supabase.from("video_projects").select("id").eq("id", projectId).single(),
    supabase.from("video_assets").select("id,storage_path,mime_type,size_bytes,kind,rights_confirmed").eq("id", assetId).eq("project_id", projectId).single(),
  ]);
  if (!project || !asset) return fail("Project video not found.", 404);
  if (!new Set(["render", "upload"]).has(asset.kind) || asset.mime_type !== "video/mp4" || !asset.rights_confirmed || asset.size_bytes > MAX_LINKEDIN_VIDEO_BYTES) return fail("LinkedIn upload requires a rights-cleared MP4 no larger than 200 MB.", 422);

  let publicationId: string | null = null;
  let videoUrn: string | null = null;
  try {
    const { data: blob, error: storageError } = await supabase.storage.from("postcraft-videos").download(asset.storage_path);
    if (storageError || !blob) throw new Error("Could not retrieve this MP4 from private project storage.");
    const bytes = Buffer.from(await blob.arrayBuffer());
    if (bytes.length !== asset.size_bytes || bytes.length < 1024 || bytes.subarray(4, 8).toString("ascii") !== "ftyp") throw new Error("The stored file is not a valid MP4.");
    const { data: row, error: rowError } = await supabase.from("video_publications").insert({ user_id: user.id, project_id: projectId, asset_id: assetId, caption, status: "uploading" }).select("id").single();
    if (rowError || !row) throw new Error("The video upload could not start right now. Your project and caption are still saved.");
    publicationId = row.id;

    const initialized = await fetch("https://api.linkedin.com/rest/videos?action=initializeUpload", {
      method: "POST", headers: headers(session.accessToken),
      body: JSON.stringify({ initializeUploadRequest: { owner: session.personUrn, fileSizeBytes: bytes.length, uploadCaptions: false, uploadThumbnail: false } }),
      cache: "no-store", signal: AbortSignal.timeout(30_000),
    });
    if (!initialized.ok) throw new Error(`LinkedIn video upload initialization failed (HTTP ${initialized.status}).`);
    const initializedBody = await initialized.json() as { value?: { video?: string; uploadToken?: string; uploadInstructions?: Array<{ uploadUrl?: string; firstByte?: number; lastByte?: number }> } };
    const value = initializedBody.value;
    if (!value?.video || !/^urn:li:video:[A-Za-z0-9_-]+$/.test(value.video) || !Array.isArray(value.uploadInstructions) || !value.uploadInstructions.length || value.uploadInstructions.length > 64) throw new Error("LinkedIn returned an invalid video upload plan.");
    videoUrn = value.video;
    let expectedByte = 0;
    const ranges = value.uploadInstructions.map((instruction) => {
      const first = instruction.firstByte, last = instruction.lastByte;
      if (!validUploadUrl(instruction.uploadUrl) || !Number.isSafeInteger(first) || !Number.isSafeInteger(last) || first !== expectedByte || last! < first! || last! >= bytes.length) throw new Error("LinkedIn returned an invalid video part range.");
      expectedByte = last! + 1;
      return { uploadUrl: instruction.uploadUrl!, first: first!, last: last! };
    });
    if (expectedByte !== bytes.length) throw new Error("LinkedIn upload instructions did not cover the complete MP4.");
    const partIds = new Array<string>(ranges.length);
    for (let offset = 0; offset < ranges.length; offset += 8) {
      const batch = ranges.slice(offset, offset + 8);
      const completed = await Promise.all(batch.map(async (range, localIndex) => {
        const uploaded = await fetch(range.uploadUrl, { method: "PUT", headers: { "Content-Type": "application/octet-stream" }, body: bytes.subarray(range.first, range.last + 1), cache: "no-store", signal: AbortSignal.timeout(25_000) });
        if (!uploaded.ok) throw new Error(`LinkedIn video part upload failed (HTTP ${uploaded.status}).`);
        const etag = uploaded.headers.get("etag")?.trim().replace(/^"|"$/g, "");
        if (!etag || etag.length > 500) throw new Error("LinkedIn did not return the upload part identifier.");
        return { index: offset + localIndex, etag };
      }));
      for (const part of completed) partIds[part.index] = part.etag;
    }
    const finalized = await fetch("https://api.linkedin.com/rest/videos?action=finalizeUpload", {
      method: "POST", headers: headers(session.accessToken),
      body: JSON.stringify({ finalizeUploadRequest: { video: videoUrn, uploadToken: value.uploadToken ?? "", uploadedPartIds: partIds } }),
      cache: "no-store", signal: AbortSignal.timeout(30_000),
    });
    if (!finalized.ok) throw new Error(`LinkedIn could not finalize the video upload (HTTP ${finalized.status}).`);
    await supabase.from("video_publications").update({ status: "uploaded", linkedin_video_urn: videoUrn, uploaded_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", publicationId).eq("user_id", user.id);
    return NextResponse.json({ publicationId, videoUrn, status: "uploaded", message: "Video uploaded to LinkedIn and saved in PostCraft history. It has not been published." }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch {
    const message = "The video upload could not be completed right now. Your project and caption are still saved.";
    if (publicationId) await supabase.from("video_publications").update({ status: "failed", linkedin_video_urn: videoUrn, error_message: message.slice(0, 1000), updated_at: new Date().toISOString() }).eq("id", publicationId).eq("user_id", user.id);
    return fail(message, 502);
  }
}

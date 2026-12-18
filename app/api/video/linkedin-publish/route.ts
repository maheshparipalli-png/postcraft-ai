import { NextRequest, NextResponse } from "next/server";
import { decryptLinkedInSession, linkedinCookieName } from "@/lib/linkedin";
import { getBillingAccess } from "@/lib/billing/access";
import { linkedinResponseIsUncertain } from "@/lib/linkedin/publication-state";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

function headers(token: string) {
  return { Authorization: `Bearer ${token}`, "Content-Type": "application/json", "Linkedin-Version": process.env.LINKEDIN_VERSION || "202601", "X-Restli-Protocol-Version": "2.0.0" };
}
function fail(message: string, status: number) {
  return NextResponse.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } });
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
  let body: { publicationId?: unknown; confirm?: unknown };
  try { body = await request.json() as { publicationId?: unknown; confirm?: unknown }; } catch { return fail("Invalid LinkedIn publish request.", 400); }
  if (body.confirm !== true) return fail("Explicit publish confirmation is required.", 400);
  const publicationId = typeof body.publicationId === "string" ? body.publicationId : "";
  if (!/^[0-9a-f-]{36}$/i.test(publicationId)) return fail("Choose a completed LinkedIn video upload.", 400);
  const { data: publication, error } = await supabase.from("video_publications").select("id,caption,status,linkedin_video_urn,linkedin_post_urn").eq("id", publicationId).eq("user_id", user.id).single();
  if (error || !publication) return fail("LinkedIn video upload was not found.", 404);
  if (publication.status === "published") return fail("This video has already been published.", 409);
  if (publication.status === "uncertain") return fail("LinkedIn may already have published this video. Check LinkedIn before taking any further action.", 409);
  if (publication.status !== "uploaded" || !publication.linkedin_video_urn) return fail("Upload the video to LinkedIn before publishing it.", 409);

  let postRequestStarted = false;
  try {
    const videoStatusResponse = await fetch(`https://api.linkedin.com/rest/videos/${encodeURIComponent(publication.linkedin_video_urn)}`, { headers: headers(session.accessToken), cache: "no-store", signal: AbortSignal.timeout(20_000) });
    if (!videoStatusResponse.ok) return fail(`LinkedIn could not check the uploaded video (HTTP ${videoStatusResponse.status}).`, 502);
    const videoStatus = await videoStatusResponse.json() as { status?: string };
    if (videoStatus.status !== "AVAILABLE") return fail(`LinkedIn is still processing this video (current status: ${videoStatus.status || "unknown"}). Try again when it is available.`, 409);
    const reserved = await supabase.from("video_publications").update({ status: "publishing", error_message: null, updated_at: new Date().toISOString() }).eq("id", publicationId).eq("user_id", user.id).eq("status", "uploaded").select("id").maybeSingle();
    if (!reserved.data) return fail("This upload is already being published or is no longer available to publish.", 409);
    postRequestStarted = true;
    const response = await fetch("https://api.linkedin.com/rest/posts", {
      method: "POST", headers: headers(session.accessToken),
      body: JSON.stringify({
        author: session.personUrn,
        commentary: publication.caption,
        visibility: "PUBLIC",
        distribution: { feedDistribution: "MAIN_FEED", targetEntities: [], thirdPartyDistributionChannels: [] },
        lifecycleState: "PUBLISHED",
        isReshareDisabledByAuthor: false,
        content: { media: { id: publication.linkedin_video_urn } },
      }),
      cache: "no-store", signal: AbortSignal.timeout(45_000),
    });
    if (!response.ok) {
      const uncertain = linkedinResponseIsUncertain(response.status);
      const message = uncertain
        ? "LinkedIn returned an ambiguous server response. Check LinkedIn before retrying."
        : `LinkedIn rejected the post (HTTP ${response.status}).`;
      await supabase.from("video_publications").update({ status: uncertain ? "uncertain" : "failed", error_message: message, updated_at: new Date().toISOString() }).eq("id", publicationId).eq("user_id", user.id);
      return fail(message, uncertain ? 502 : response.status);
    }
    const postUrn = response.headers.get("x-restli-id");
    if (!postUrn) {
      const message = "LinkedIn accepted the post but returned no post ID. Verify LinkedIn before retrying.";
      await supabase.from("video_publications").update({ status: "uncertain", error_message: message, updated_at: new Date().toISOString() }).eq("id", publicationId).eq("user_id", user.id);
      return NextResponse.json({ status: "uncertain", error: message }, { status: 502 });
    }
    await supabase.from("video_publications").update({ status: "published", linkedin_post_urn: postUrn, published_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", publicationId).eq("user_id", user.id);
    return NextResponse.json({ status: "published", postUrn }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    if (postRequestStarted) {
      await supabase.from("video_publications").update({ status: "uncertain", error_message: "The LinkedIn publishing result could not be confirmed. Check LinkedIn before retrying.", updated_at: new Date().toISOString() }).eq("id", publicationId).eq("user_id", user.id);
      return fail("The LinkedIn publishing result could not be confirmed. Check LinkedIn before retrying.", 502);
    }
    return fail("Could not verify LinkedIn video readiness. No post was sent.", 502);
  }
}

import { NextRequest, NextResponse } from "next/server";
import { decryptLinkedInSession, linkedinCookieName } from "@/lib/linkedin";
import { getBillingAccess } from "@/lib/billing/access";
import { createClient } from "@/lib/supabase/server";
import { fetchImageDataUrl } from "@/lib/research/linkedin-image";
import { sanitizeLinkedInPost } from "@/lib/ai/editorial";
import { normalizePublicationText, safeSourceUrl, POST_LIMIT } from "@/lib/postcard/composer";
import { validatePostCardPng } from "@/lib/postcard/validate-image";
import { failedReservationStatus, linkedinResponseIsUncertain, publicationDuplicateMessage } from "@/lib/linkedin/publication-state";
import { findPublicationDuplicate, normalizedPublicationUrl, publicationHash } from "@/lib/linkedin/duplicate-check";
import { publicationTextQualityIssues } from "@/lib/postcard/publication-quality";
import { sourceEditorialExclusion } from "@/lib/ai/linkedin-suitability-output.mjs";

const linkedinHeaders = (accessToken: string) => ({
  Authorization: `Bearer ${accessToken}`,
  "Content-Type": "application/json",
  "Linkedin-Version": process.env.LINKEDIN_VERSION || "202601",
  "X-Restli-Protocol-Version": "2.0.0",
});

async function publishImage(accessToken: string, owner: string, imageDataUrl: string) {
  const match = imageDataUrl.match(/^data:(image\/(?:png|jpeg|jpg));base64,(.+)$/);
  if (!match) throw new Error("The visual post image is invalid. Please generate it again.");
  const mimeType = match[1] === "image/jpg" ? "image/jpeg" : match[1];
  const bytes = Buffer.from(match[2], "base64");
  if (bytes.length > 10 * 1024 * 1024) throw new Error("The visual post image is too large.");

  const initializeResponse = await fetch("https://api.linkedin.com/rest/images?action=initializeUpload", {
    method: "POST",
    headers: linkedinHeaders(accessToken),
    body: JSON.stringify({ initializeUploadRequest: { owner } }),
  });
  const initializeText = await initializeResponse.text();
  if (!initializeResponse.ok) throw new Error(`LinkedIn image registration failed: ${initializeText}`);
  type LinkedInImageUploadResponse = { value?: { uploadUrl?: string; image?: string } };
  let initializeData: LinkedInImageUploadResponse;
  try { initializeData = JSON.parse(initializeText); } catch { throw new Error("LinkedIn returned an invalid image registration response."); }
  const uploadUrl = initializeData?.value?.uploadUrl;
  const imageUrn = initializeData?.value?.image;
  if (!uploadUrl || !imageUrn) throw new Error("LinkedIn did not return an image upload URL.");

  const uploadResponse = await fetch(uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": mimeType },
    body: bytes,
  });
  if (!uploadResponse.ok) throw new Error(`LinkedIn image upload failed: ${await uploadResponse.text()}`);
  // w_member_social is write-only for versioned Images GET requests. A successful
  // PUT confirms byte upload; the authorized Posts API determines whether it can be used.

  return imageUrn;
}

async function publishDocument(accessToken: string, owner: string, dataUrl: string) {
  const match = dataUrl.match(/^data:application\/pdf;base64,([A-Za-z0-9+/=]+)$/);
  if (!match || match[1].length > 28 * 1024 * 1024) throw new Error("The carousel document is invalid or exceeds 20 MB.");
  const bytes = Buffer.from(match[1], "base64");
  if (!bytes.length || bytes.length > 20 * 1024 * 1024 || bytes.subarray(0, 5).toString("ascii") !== "%PDF-") throw new Error("The carousel PDF must be valid and no larger than 20 MB.");
  const { PDFDocument } = await import("pdf-lib");
  let pageCount = 0;
  try { pageCount = (await PDFDocument.load(bytes, { ignoreEncryption: false })).getPageCount(); } catch { throw new Error("The carousel PDF could not be read. Generate it again."); }
  if (pageCount < 3 || pageCount > 20) throw new Error("A LinkedIn carousel must contain 3 to 20 pages.");

  const initializeResponse = await fetch("https://api.linkedin.com/rest/documents?action=initializeUpload", {
    method: "POST", headers: linkedinHeaders(accessToken), body: JSON.stringify({ initializeUploadRequest: { owner } }),
  });
  const initializeText = await initializeResponse.text();
  if (!initializeResponse.ok) throw new Error(`LinkedIn document registration failed: ${initializeText}`);
  let initializeData: { value?: { uploadUrl?: string; document?: string } };
  try { initializeData = JSON.parse(initializeText); } catch { throw new Error("LinkedIn returned an invalid document registration response."); }
  const uploadUrl = initializeData.value?.uploadUrl, documentUrn = initializeData.value?.document;
  if (!uploadUrl || !documentUrn) throw new Error("LinkedIn did not return a document upload URL.");

  const uploadResponse = await fetch(uploadUrl, { method: "PUT", headers: { "Content-Type": "application/pdf" }, body: bytes });
  if (!uploadResponse.ok) throw new Error(`LinkedIn document upload failed: ${await uploadResponse.text()}`);

  // Document ingestion is asynchronous; wait for LinkedIn to make the uploaded PDF available to Posts API.
  for (let attempt = 0; attempt < 20; attempt++) {
    const statusResponse = await fetch(`https://api.linkedin.com/rest/documents/${encodeURIComponent(documentUrn)}`, { headers: linkedinHeaders(accessToken) });
    if (statusResponse.ok) {
      const statusData = await statusResponse.json().catch(() => ({}));
      if (statusData.status === "AVAILABLE") return documentUrn;
      if (statusData.status === "PROCESSING_FAILED" || statusData.status === "UPLOAD_FAILED") throw new Error("LinkedIn could not process the carousel PDF.");
    }
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  throw new Error("LinkedIn is still processing the carousel PDF. Wait a moment and try again.");
}

export async function POST(request: NextRequest) {
  let dbClient: Awaited<ReturnType<typeof createClient>> | null = null;
  let reservationId: string | null = null;
  let postRequestStarted = false;
  let publishStatus: "failed" | "uncertain" | undefined;
  try {
    const cookie = request.cookies.get(linkedinCookieName())?.value;
    const session = cookie ? decryptLinkedInSession(cookie) : null;
    if (!session) return NextResponse.json({ error: "Connect your LinkedIn account first." }, { status: 401 });

    const body = await request.json();
    const postId = typeof body?.postId === "string" ? body.postId.trim() : null;
    const isV2 = body?.composerVersion === 2;
    const sourceUrl = isV2 ? safeSourceUrl(body?.sourceUrl) || null : typeof body?.sourceUrl === "string" ? body.sourceUrl.trim() : null;
    const sourceTitle = typeof body?.sourceTitle === "string" ? body.sourceTitle.trim() : null;
    const ideaId = isV2 && typeof body?.ideaId === "string" && body.ideaId.trim().length <= 150 ? body.ideaId.trim() : null;
    const quoteHash = typeof body?.quoteHash === "string" ? body.quoteHash.trim() : null;
    // V2 preview is a reviewed publication snapshot; do not rewrite or strip its links.
    const commentary = (isV2 ? normalizePublicationText : sanitizeLinkedInPost)(typeof body?.commentary === "string" ? body.commentary : "");
    const imageAltText = typeof body?.imageAltText === "string" ? body.imageAltText.trim() : "";
    const documentDataUrl = isV2 && typeof body?.documentDataUrl === "string" ? body.documentDataUrl : null;
    const documentTitle = isV2 && typeof body?.documentTitle === "string" ? body.documentTitle.trim().slice(0, 200) : "";
    if (commentary.length > POST_LIMIT) return NextResponse.json({ error: "LinkedIn posts cannot exceed 3,000 characters." }, { status: 400 });
    const qualityIssues = publicationTextQualityIssues(commentary, Boolean(sourceUrl));
    if (qualityIssues.length) return NextResponse.json({ error: qualityIssues[0], qualityIssues }, { status: 422 });
    const sourceExclusion = sourceUrl ? sourceEditorialExclusion({ title: sourceTitle, summary: commentary }) : null;
    if (sourceExclusion) return NextResponse.json({ error: `This source is excluded from PostCraft's professional editorial policy: ${sourceExclusion}.` }, { status: 422 });
    const imageUrl = typeof body?.imageUrl === "string" ? body.imageUrl.trim() : null;
    const includeSourceImage = !isV2 && body?.includeSourceImage === true;
    const imageDataUrl = typeof body?.imageDataUrl === "string" ? body.imageDataUrl : (includeSourceImage ? await fetchImageDataUrl(imageUrl, sourceUrl) : null);
    if (!commentary) return NextResponse.json({ error: "There is no post to publish." }, { status: 400 });
    if (documentDataUrl && imageDataUrl) return NextResponse.json({ error: "Attach either a carousel document or a single image, not both." }, { status: 400 });
    if (documentDataUrl && !documentTitle) return NextResponse.json({ error: "Add a title for the LinkedIn carousel document." }, { status: 400 });

    const supabase = await createClient();
    dbClient = supabase;
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
    if (session.userId !== user.id) return NextResponse.json({ error: "LinkedIn connection does not belong to this account. Please reconnect LinkedIn." }, { status: 403 });

    if (postId) {
      const { data: savedPost, error: savedPostError } = await supabase
        .from("posts")
        .select("id,status")
        .eq("id", postId)
        .eq("user_id", user.id)
        .maybeSingle();
      if (savedPostError) throw savedPostError;
      if (!savedPost) return NextResponse.json({ error: "The saved post could not be found." }, { status: 404 });
      if (savedPost.status === "published") return NextResponse.json({ error: "This post has already been published." }, { status: 409 });
    }

    const billing = await getBillingAccess();
    if (!billing.allowed) {
      return NextResponse.json({
        error: billing.status === "expired" ? "Your free trial has expired. Subscribe to continue publishing." : "Start your free trial or subscribe to continue publishing.",
        status: billing.status,
      }, { status: 402 });
    }

    if (isV2 && imageDataUrl) {
      const imageError = await validatePostCardPng(imageDataUrl, imageAltText);
      if (imageError) return NextResponse.json({ error: imageError }, { status: 400 });
    }
    const normalizedSourceUrl = normalizedPublicationUrl(sourceUrl);
    const contentHash = publicationHash(commentary);
    const duplicate = await findPublicationDuplicate(supabase, user.id, commentary, normalizedSourceUrl);
    if (duplicate) {
      return NextResponse.json({ error: publicationDuplicateMessage(duplicate.publish_status) }, { status: 409 });
    }

    const { data: reservation, error: reservationError } = await supabase.from("postcraft_publications").insert({
      user_id: user.id,
      source_url: normalizedSourceUrl,
      source_title: sourceTitle,
      post_text: commentary,
      content_hash: contentHash,
      publish_status: "publishing",
      published_at: null,
    }).select("id").single();
    if (reservationError?.code === "23505") {
      return NextResponse.json({ error: "This post or source is already published or has an active publishing attempt. Check LinkedIn before retrying." }, { status: 409 });
    }
    if (reservationError) throw reservationError;
    reservationId = reservation.id;

    const content: Record<string, unknown> = {};
    if (imageDataUrl) {
      const imageUrn = await publishImage(session.accessToken, session.personUrn, imageDataUrl);
      content.media = { altText: isV2 ? imageAltText : sourceTitle || "PostCraft visual LinkedIn post", id: imageUrn };
    } else if (documentDataUrl) {
      const documentUrn = await publishDocument(session.accessToken, session.personUrn, documentDataUrl);
      content.media = { title: documentTitle, id: documentUrn };
    }

    const postBody: Record<string, unknown> = {
      author: session.personUrn,
      commentary,
      visibility: "PUBLIC",
      distribution: { feedDistribution: "MAIN_FEED", targetEntities: [], thirdPartyDistributionChannels: [] },
      lifecycleState: "PUBLISHED",
      isReshareDisabledByAuthor: false,
    };
    if (imageDataUrl || documentDataUrl) postBody.content = content;

    postRequestStarted = true;
    const response = await fetch("https://api.linkedin.com/rest/posts", {
      method: "POST",
      headers: linkedinHeaders(session.accessToken),
      body: JSON.stringify(postBody),
    });
    const responseText = await response.text();
    if (!response.ok) {
      let detail = responseText;
      try { detail = JSON.parse(responseText)?.message || detail; } catch { /* plain text */ }
      const uncertain = linkedinResponseIsUncertain(response.status);
      const { error: reservationUpdateError } = await supabase.from("postcraft_publications")
        .update({ publish_status: uncertain ? "uncertain" : "failed" })
        .eq("id", reservationId)
        .eq("user_id", user.id);
      if (reservationUpdateError) console.error("Could not update failed LinkedIn reservation:", reservationUpdateError);
      return NextResponse.json({
        ok: false,
        status: uncertain ? "uncertain" : "failed",
        error: uncertain
          ? "LinkedIn returned a server error, so PostCraft cannot confirm whether it published. Check LinkedIn before retrying."
          : response.status === 401
            ? "LinkedIn authorization expired. Reconnect your account and try again."
            : response.status === 403
              ? "LinkedIn denied publishing permission. Reconnect and grant the requested posting permission."
              : `LinkedIn publishing failed: ${detail}`,
      }, { status: uncertain ? 502 : response.status });
    }
    const linkedinPostId = response.headers.get("x-restli-id") || null;
    const { data: historyRow, error: historyError } = await supabase.from("postcraft_publications").update({
      linkedin_post_id: linkedinPostId,
      published_at: new Date().toISOString(),
      publish_status: "published",
    }).eq("id", reservationId).eq("user_id", user.id).select("id").maybeSingle();
    let warning: string | null = null;
    if (historyError || !historyRow) {
      console.error("Could not save publication history:", historyError || "LinkedIn reservation row was not updated.");
      warning = "LinkedIn accepted the post, but PostCraft could not save its publication history. Do not retry this post; verify it on LinkedIn first.";
    } else if (!linkedinPostId) {
      warning = "LinkedIn accepted the post but did not return a post ID. PostCraft could not verify its LinkedIn link. Do not retry; check your LinkedIn profile first.";
    }

    if (quoteHash) {
      const { error: quoteUsageError } = await supabase.from("postcard_quote_usage").upsert({
        user_id: user.id,
        quote_hash: quoteHash,
        used_at: new Date().toISOString(),
        cooldown_until: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString(),
        action: "published",
      }, { onConflict: "user_id,quote_hash" });
      if (quoteUsageError) console.error("Could not record published PostCard quote cooldown:", quoteUsageError);
    }

    if (postId) {
      const { error: postUpdateError } = await supabase
        .from("posts")
        .update({ status: "published", updated_at: new Date().toISOString(), ...(isV2 ? { content: commentary, title: sourceTitle, source_url: normalizedSourceUrl } : {}) })
        .eq("id", postId)
        .eq("user_id", user.id);
      if (postUpdateError) {
        console.error("Could not mark post as published:", postUpdateError);
        warning = warning || "The post was published, but its workspace status could not be updated.";
      }
    }

    // Preserve the final published text in Workspace even when V2 began as a local draft.
    if (isV2 && !postId) {
      const { error: workspaceError } = await supabase.from("posts").insert({
        user_id: user.id, title: sourceTitle || "LinkedIn post", content: commentary,
        source_url: normalizedSourceUrl, status: "published",
      });
      if (workspaceError) {
        console.error("Could not save published V2 post to workspace:", workspaceError);
        warning = warning || "Published to LinkedIn, but Workspace could not save the post.";
      }
    }
    let ideaMarkedUsed = false;
    if (ideaId) {
      const { error: ideaActionError } = await supabase.from("idea_radar_user_actions").upsert({
        user_id: user.id, idea_id: ideaId, action: "used", updated_at: new Date().toISOString(),
      }, { onConflict: "user_id,idea_id,action" });
      if (ideaActionError) {
        console.error("LinkedIn publication succeeded but Idea Radar could not be marked used:", ideaActionError);
        warning = warning || "Published to LinkedIn, but Idea Radar could not update this story's used status. Do not republish; refresh Idea Radar and check its status.";
      } else {
        ideaMarkedUsed = true;
      }
    }
    const url = linkedinPostId && /^urn:li:(?:share|ugcPost|activity):[A-Za-z0-9_-]+$/.test(linkedinPostId)
      ? `https://www.linkedin.com/feed/update/${linkedinPostId}/` : null;
    return NextResponse.json({ ok: true, id: linkedinPostId, url, format: documentDataUrl ? "document" : imageDataUrl ? "image" : "text", ideaMarkedUsed, warning });
  } catch (error) {
    if (dbClient && reservationId) {
      publishStatus = failedReservationStatus(postRequestStarted);
      const { error: reservationUpdateError } = await dbClient.from("postcraft_publications")
        .update({ publish_status: publishStatus })
        .eq("id", reservationId);
      if (reservationUpdateError) console.error("Could not recover LinkedIn reservation state:", reservationUpdateError);
    }
    const message = postRequestStarted
      ? "PostCraft could not confirm LinkedIn’s response. Check your LinkedIn profile before retrying."
      : error instanceof Error ? error.message : "Could not prepare this LinkedIn post.";
    return NextResponse.json({ error: message, status: publishStatus }, { status: 500 });
  }
}

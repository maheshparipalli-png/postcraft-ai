import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getBillingAccess } from "@/lib/billing/access";
import { CommentInputError, generateLocalComments, refineLocalComment } from "@/lib/comment-intelligence-v2/local";
import { classifyCommentSource } from "@/lib/comment-intelligence-v2/local-quality.mjs";
import { isAIProviderError, httpStatusForAIError, userFacingAIError } from "@/lib/ai/errors";
export const maxDuration=60;

const MAX_POST_CHARS = 60_000;
const MAX_IMAGE_DATA_CHARS = 3_500_000;
const MAX_SOURCE_URL_CHARS = 2_000;

export async function POST(request: Request) {
  try {
    const supabaseUrl = process.env.COMMENT_SUPABASE_URL || process.env.NEXT_PUBLIC_COMMENT_SUPABASE_URL;
    const anonKey = process.env.COMMENT_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_COMMENT_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_COMMENT_SUPABASE_PUBLISHABLE_KEY;

    const billing=await getBillingAccess();
    if(!billing.authenticated||!billing.allowed) return NextResponse.json({error:"Sign in with an active subscription to use CommentCraft."},{status:billing.authenticated?402:401});
    const supabase = await createClient();
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.access_token) return NextResponse.json({error:"Your session expired. Sign in again to use CommentCraft."},{status:401});
    const body = await request.json().catch(()=>null);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
    }

    if (body.action === "refine") {
      const result = await refineLocalComment({
        comment: body.comment,
        instruction: body.instruction,
      });
      return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
    }

    const post = typeof body.post === "string" ? body.post.trim() : "";
    const imageDataUrl = typeof body.imageDataUrl === "string" ? body.imageDataUrl : "";
    const sourceUrl = typeof body.sourceUrl === "string" ? body.sourceUrl.trim() : "";
    if (!post && !imageDataUrl && !sourceUrl) {
      return NextResponse.json({ error: "Please provide post text, an image, or a public link." }, { status: 400 });
    }
    if (post.length > MAX_POST_CHARS) {
      return NextResponse.json({ error: "Please keep the post under 60,000 characters." }, { status: 400 });
    }
    if (imageDataUrl && (!/^data:image\/(?:png|jpe?g|webp|gif);base64,/i.test(imageDataUrl) || imageDataUrl.length > MAX_IMAGE_DATA_CHARS)) {
      return NextResponse.json({ error: "The image is too large or is not a supported image format." }, { status: 413 });
    }
    if (sourceUrl.length > MAX_SOURCE_URL_CHARS || (sourceUrl && !/^https?:\/\//i.test(sourceUrl))) {
      return NextResponse.json({ error: "Please provide a valid public http or https link." }, { status: 400 });
    }

    const source=classifyCommentSource(post,sourceUrl,imageDataUrl);
    // Link-only requests use the shared SSRF-safe source verifier; never send a bare URL as post text.
    if (!supabaseUrl || !anonKey || source.kind==="link") {
      return NextResponse.json(await generateLocalComments({post,sourceUrl,imageDataUrl,position:body.position,style:body.style,length:body.length,voice:body.voice}));
    }
    const endpoint = `${supabaseUrl.replace(/\/$/, "")}/functions/v1/commentcraft-ai-v2`;
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: anonKey,
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify({ post: source.kind==="text"?source.text:"Image source", imageDataUrl: imageDataUrl || undefined, platform:"linkedin",position:body.position,style:body.style,length:body.length,voice:body.voice }),
      signal:AbortSignal.timeout(55_000),
      cache: "no-store",
    });

    const text = await response.text();
    let data: unknown = {};
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      data = { error: text || "The Comment Intelligence V2 service returned an invalid response." };
    }

    if (!response.ok) {
      const payload = typeof data === "object" && data !== null ? data as Record<string, unknown> : {};
      const error = typeof payload.error === "string"
        ? payload.error
        : "Comment Intelligence V2 could not complete the analysis.";
      const requestId = response.headers.get("x-request-id")
        || (typeof payload.request_id === "string" ? payload.request_id : null);
      const stage = ["request_validation", "source_fetch", "image_extraction", "comment_intelligence"].includes(String(payload.stage))
        ? String(payload.stage)
        : undefined;
      const errorCode = ["invalid_response", "overloaded", "timeout", "rate_limited", "not_configured", "unavailable"].includes(String(payload.error_code))
        ? String(payload.error_code) : undefined;
      return NextResponse.json(
        { error, ...(requestId ? { requestId } : {}), ...(stage ? { stage } : {}), ...(errorCode ? { errorCode } : {}) },
        { status: response.status, headers: requestId ? { "X-Request-ID": requestId } : undefined },
      );
    }

    const successRequestId = response.headers.get("x-request-id");
    return NextResponse.json(
      typeof data === "object" && data !== null
        ? { ...data as Record<string, unknown>, ...(successRequestId ? { requestId: successRequestId } : {}) }
        : data,
      { headers: successRequestId ? { "X-Request-ID": successRequestId } : undefined },
    );
  } catch (error) {
    if(error instanceof CommentInputError) return NextResponse.json({error:error.message},{status:422});
    const requestId = crypto.randomUUID();
    console.error("Comment Intelligence V2 request failed:", { requestId, error: error instanceof Error ? error.message : "Unknown error" });
    if(error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) {
      return NextResponse.json({error:"The AI did not finish within the time limit. Your source is unchanged. Please try generating again.",errorCode:"timeout",requestId},{status:504,headers:{"X-Request-ID":requestId}});
    }
    if(isAIProviderError(error)) {
      return NextResponse.json(
        { error: userFacingAIError(error), requestId },
        { status: httpStatusForAIError(error), headers: { "X-Request-ID": requestId } },
      );
    }
    return NextResponse.json(
      { error: "Comment Intelligence V2 could not complete the analysis.", requestId },
      { status: 502, headers: { "X-Request-ID": requestId } },
    );
  }
}

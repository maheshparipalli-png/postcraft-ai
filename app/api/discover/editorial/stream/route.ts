import { NextResponse } from "next/server";
import { getBillingAccess } from "@/lib/billing/access";
import { generateEditorialDraft, generateEditorialCardPoints } from "@/lib/ai/editorial";
import { getEditorialFailure } from "@/lib/ai/editorial-error";
import { generateOptionalEditorialCard } from "@/lib/ai/editorial-card";
import { verifySourceUrl, type VerifiedSource } from "@/lib/research/verify-source";
import { hasSufficientSourceEvidence } from "@/lib/ai/editorial-evidence";
import { isYouTubeUrl } from "@/lib/research/youtube-transcript";
import { assessLinkedInSuitability } from "@/lib/ai/linkedin-suitability";
import { verifyDiscoverAssessment } from "@/lib/research/discover-proof";
import { reviewedDraftTakeaway } from "@/lib/ai/post-output.mjs";
import { decodeHtmlEntities } from "@/lib/text/decode-html";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

function canUseDiscoveryFallback(error: unknown, summary: string) {
  const message = error instanceof Error ? error.message : String(error ?? "");
  return (
    summary.length >= 40 &&
    /could not be opened|returned HTTP (401|403|408|429|5\d\d)|timed out|timeout|fetch failed|network/i.test(
      message,
    )
  );
}

function event(controller: ReadableStreamDefaultController<Uint8Array>, encoder: TextEncoder, type: string, payload: unknown) {
  controller.enqueue(encoder.encode(JSON.stringify({ type, ...((payload && typeof payload === "object") ? payload : { value: payload }) }) + "\n"));
}

export async function POST(request: Request) {
  const access = await getBillingAccess();
  if (!access.authenticated) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }
  if (!access.allowed) {
    return NextResponse.json(
      {
        error:
          access.status === "billing_unavailable"
            ? "Unable to verify billing access"
            : "Start your free trial or subscribe to continue",
        billingStatus: access.status,
      },
      { status: access.status === "billing_unavailable" ? 500 : 402 },
    );
  }

  const body = await request.json();
  const url = typeof body?.url === "string" ? body.url.trim() : "";
  const fallbackTitle = typeof body?.title === "string" ? body.title.trim() : "";
  const fallbackSource = typeof body?.source === "string" ? body.source.trim() : "";
  const fallbackSummary = typeof body?.summary === "string" ? body.summary.trim() : "";
  const interest = typeof body?.interest === "string" ? body.interest.trim() : "";
  const preferredAngle = typeof body?.perspective === "string" ? body.perspective.trim() : "";

  if (!url) {
    return NextResponse.json({ error: "The original source URL is required." }, { status: 400 });
  }

  const priorAssessment = verifyDiscoverAssessment(body?.sourceAssessment, access.user?.id || "", url, process.env.AI_CONFIG_ENCRYPTION_KEY || "");
  let verified: VerifiedSource | null = priorAssessment;
  let sourceAccessFallback = false;

  try {
    try {
      if (!verified) verified = await verifySourceUrl(url);
    } catch (error) {
      if (!canUseDiscoveryFallback(error, fallbackSummary)) throw error;
      sourceAccessFallback = true;
      console.warn("Discover editorial stream source verification fallback:", {
        url,
        error: error instanceof Error ? error.message : String(error),
      });
    }

    if (isYouTubeUrl(url) && verified?.contentSource !== "youtube_transcript") {
      return NextResponse.json({
        error: "PostCraft could not retrieve a usable transcript for this YouTube video. Please retry transcript extraction before generating a LinkedIn post.",
        transcriptStatus: verified?.transcriptStatus || "unavailable",
        transcriptMethod: verified?.transcriptMethod || "none",
      }, { status: 422 });
    }

    const story = {
      topic: interest || "PostCraft",
      headline: decodeHtmlEntities(
        verified?.title?.trim().length && verified.title.trim().length > 8
          ? verified.title
          : fallbackTitle,
      ),
      source: verified?.source || fallbackSource || "the original publisher",
      summary: verified?.summary || fallbackSummary,
      content: verified?.content || fallbackSummary,
      url: verified?.url || url,
    };

    if (!story.headline || !hasSufficientSourceEvidence(story)) {
      return NextResponse.json(
        {
          error: sourceAccessFallback
            ? "The publisher blocked automated access and the discovery result did not contain enough article detail for a grounded editorial draft."
            : "PostCraft verified the source, but it did not expose enough article detail for a grounded editorial draft.",
        },
        { status: 422 },
      );
    }

    const suitability = priorAssessment ? null : await assessLinkedInSuitability({
      title: story.headline,
      source: story.source,
      url: story.url,
      summary: story.summary,
      content: story.content,
      publishedAt: verified?.publishedAt,
    });
    if (suitability && !suitability.eligible) {
      return NextResponse.json(
        { error: "This source does not have a sufficiently clear, evidence-based professional connection for a LinkedIn post. Choose another story.", suitability: suitability.reason },
        { status: 422 },
      );
    }
    if (priorAssessment) console.info("[PostCraft] reused_discover_source_assessment");

    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        try {
          event(controller, encoder, "status", {
            message: "Source verified. Building the editorial angle…",
          });

          const editorial = await generateEditorialDraft(story, (token) => {
            event(controller, encoder, "token", { token });
          }, preferredAngle);
          const reviewedAngle = { ...editorial.selectedAngle, angle: reviewedDraftTakeaway(editorial.post), why: "Taken from the source-reviewed LinkedIn draft." };
          event(controller, encoder, "status", {
            message: "Building a factual PostCard from the verified article…",
          });

          const cardContent = await generateOptionalEditorialCard(() =>
            sourceAccessFallback || !verified?.title.trim()
              ? Promise.reject(new Error("Publisher verification incomplete."))
              : generateEditorialCardPoints({
                ...story,
                // Never let an unsigned client-supplied excerpt become evidence
                // for an automatically prepared factual visual.
                headline: decodeHtmlEntities(verified.title),
                summary: verified.summary,
                content: verified.content,
              }, editorial.post, { timeoutMs: 24_000 }),
          );
          if (cardContent.cardWarning) {
            console.warn("[PostCraft] optional_postcard_unavailable");
          }

          event(controller, encoder, "done", {
            article: {
              title: story.headline,
              source: story.source,
              url: story.url,
              publishedAt: verified?.publishedAt || "",
              content: story.content || story.summary,
              summary: story.summary,
              sourceVerified: !sourceAccessFallback,
              contentSource: verified?.contentSource || "article",
              transcriptStatus: verified?.transcriptStatus || null,
              transcriptMethod: verified?.transcriptMethod || null,
              transcriptConfidence: verified?.transcriptConfidence || null,
              transcriptLanguage: verified?.transcriptLanguage || null,
              transcriptJobId: verified?.transcriptJobId || null,
            },
            angle: reviewedAngle,
            angles: [reviewedAngle],
            evidence: [{ claim: reviewedAngle.angle, support: reviewedAngle.evidence, type: "interpretation" }],
            post: editorial.post,
            discoveryInsight: editorial.discoveryInsight,
            ...cardContent,
            ranking: {
              reason: sourceAccessFallback
                ? "Selected story came from a direct publisher URL with sufficient discovery evidence; the publisher blocked automated verification, so the draft was grounded only in the discovery evidence."
                : "Selected story was verified at the original publisher, then processed through the same editorial pipeline as Auto-post.",
            },
            nextStep: "Review the source, angle, post and PostCard before publishing.",
          });

          controller.close();
        } catch (error) {
          const failure = getEditorialFailure(error);
          console.error("Discover editorial stream API error:", error);
          event(controller, encoder, "error", { error: failure.message });
          controller.close();
        }
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "application/x-ndjson; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
      },
    });
  } catch (error) {
    console.error("Discover editorial stream setup error:", error);
    const failure = getEditorialFailure(error);
    return NextResponse.json({ error: failure.message }, { status: failure.status });
  }
}

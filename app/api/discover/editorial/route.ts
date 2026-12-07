import { NextResponse } from "next/server";
import { getBillingAccess } from "@/lib/billing/access";
import { generateEditorialDraft } from "@/lib/ai/editorial";
import { getEditorialFailure } from "@/lib/ai/editorial-error";
import { verifySourceUrl, type VerifiedSource } from "@/lib/research/verify-source";
import { assessLinkedInSuitability } from "@/lib/ai/linkedin-suitability";
import { verifyDiscoverAssessment } from "@/lib/research/discover-proof";
import { reviewedDraftTakeaway } from "@/lib/ai/post-output.mjs";
import { hasSufficientSourceEvidence } from "@/lib/ai/editorial-evidence";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

function decodeHtmlEntities(value: string) {
  return value
    .replace(/&rsquo;|&#8217;|&#x2019;/gi, "’")
    .replace(/&lsquo;|&#8216;|&#x2018;/gi, "‘")
    .replace(/&rdquo;|&#8221;|&#x201D;/gi, "”")
    .replace(/&ldquo;|&#8220;|&#x201C;/gi, "“")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, " ");
}

function canUseDiscoveryFallback(error: unknown, summary: string) {
  const message = error instanceof Error ? error.message : String(error ?? "");
  return (
    summary.length >= 40 &&
    /could not be opened|returned HTTP (401|403|408|429|5\d\d)|timed out|timeout|fetch failed|network/i.test(
      message,
    )
  );
}

export async function POST(request: Request) {
  try {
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

    if (!url) {
      return NextResponse.json({ error: "The original source URL is required." }, { status: 400 });
    }

    const priorAssessment = verifyDiscoverAssessment(body?.sourceAssessment, access.user?.id || "", url, process.env.AI_CONFIG_ENCRYPTION_KEY || "");
    let verified: VerifiedSource | null = priorAssessment;
    let sourceAccessFallback = false;

    try {
      if (!verified) verified = await verifySourceUrl(url);
    } catch (error) {
      // Some publishers block server-side requests (403/429/5xx) even though
      // the article is valid and readable by the user. Discovery already has a
      // publisher URL plus a vetted feed summary, so do not discard the story
      // when that evidence is sufficient. We clearly mark it as unverified.
      if (!canUseDiscoveryFallback(error, fallbackSummary)) throw error;
      sourceAccessFallback = true;
      console.warn("Discover editorial source verification fallback:", {
        url,
        error: error instanceof Error ? error.message : String(error),
      });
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

    const editorial = await generateEditorialDraft(story);
    const reviewedAngle = { ...editorial.selectedAngle, angle: reviewedDraftTakeaway(editorial.post), why: "Taken from the source-reviewed LinkedIn draft." };

    return NextResponse.json({
      article: {
        title: story.headline,
        source: story.source,
        url: story.url,
        publishedAt: verified?.publishedAt || "",
        content: story.summary,
        sourceVerified: !sourceAccessFallback,
      },
      angle: reviewedAngle,
      angles: [reviewedAngle],
      evidence: [{ claim: reviewedAngle.angle, support: reviewedAngle.evidence, type: "interpretation" }],
      post: editorial.post,
      ranking: {
        reason: sourceAccessFallback
          ? "Selected story came from a direct publisher URL with sufficient discovery evidence; the publisher blocked automated verification, so the draft was grounded only in the discovery evidence."
          : "Selected story was verified at the original publisher, then processed through the same editorial pipeline as Auto-post.",
      },
      nextStep: "Review the source, angle, post and PostCard before publishing.",
    });
  } catch (error) {
    console.error("Discover editorial API error:", error);
    const failure = getEditorialFailure(error);
    const message = failure.message;
    const status =
      failure.status === 422 ||
      message.includes("could not be opened") ||
      message.includes("source URL") ||
      message.includes("aggregator")
        ? 422
        : 500;
    return NextResponse.json({ error: message }, { status });
  }
}

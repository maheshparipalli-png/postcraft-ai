import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getBillingAccess } from "@/lib/billing/access";
import { generateEditorialCardPoints } from "@/lib/ai/editorial";
import { verifySourceUrl } from "@/lib/research/verify-source";
import { safeSourceUrl, sourceEvidence, POST_LIMIT, trendSourceFallback } from "@/lib/postcard/composer";

export const maxDuration = 300;

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    const billing = await getBillingAccess();
    if (!billing.allowed) return NextResponse.json({ error: "Start your trial or subscribe to continue." }, { status: 402 });
    const body = await request.json();
    const commentary = typeof body?.commentary === "string" ? body.commentary.trim() : "";
    const title = typeof body?.title === "string" ? body.title.slice(0, 500) : "";
    const trend = body?.origin === "idea-radar-trend";
    const requested = Array.isArray(body?.urls) ? body.urls : [];
    const urls = [...new Set<string>(requested.slice(0, 4).map(safeSourceUrl).filter(Boolean))];
    if (!commentary || commentary.length > POST_LIMIT || !urls.length) {
      return NextResponse.json({ error: "A LinkedIn draft and at least one source URL are required." }, { status: 400 });
    }
    const results = await Promise.allSettled(urls.map(url => verifySourceUrl(url)));
    const verified = results.flatMap(result => result.status === "fulfilled" && sourceEvidence(result.value).status === "verified" ? [result.value] : []);
    if (!verified.length) return NextResponse.json({ error: "No publisher article or transcript could be verified. Keep the post text-only, or create a visual manually with independently checked facts." }, { status: 422 });
    const content = verified.map(source => source.title + "\nPublisher: " + source.source + "\n" + source.content.slice(0, 6000)).join("\n\n").slice(0, 16000);
    const summary = verified.map(source => source.summary.slice(0, 1000)).join("\n");
    const single = verified.length === 1;
    const headline = trend ? title || "Trend insights" : verified[0].title;
    try {
      const result = await generateEditorialCardPoints({
        topic: single ? "Source brief" : "Trend snapshot",
        headline, source: verified.map(source => source.source).join(", "),
        content, summary, url: verified[0].url,
      }, commentary, { allowSourceFallback: !trend && single });
      const allVerified = verified.length === urls.length && requested.length <= 4;
      const sourceLabel = [...new Set(verified.map(source => source.source))].join(" · ");
      const fallbackLabel = result.mode === "excerpt" ? "Publisher excerpt" : result.mode === "headline" ? "Publisher headline" : "";
      return NextResponse.json({
        headline, points: result.points, takeaway: result.takeaway, mode: result.mode,
        sourceLabel: fallbackLabel ? sourceLabel + " · " + fallbackLabel : sourceLabel,
        evidence: allVerified ? "verified" : "limited",
        evidenceLabel: allVerified ? "Visual prepared from verified source content" : "Visual uses a subset of verified sources; review all references",
      });
    } catch (generationError) {
      // For multi-source trends, never invent a synthesis when the AI factual
      // gate fails. A transparent source-headline visual is still useful.
      const fallback = trend ? trendSourceFallback(title, verified) : null;
      if (!fallback) throw generationError;
      return NextResponse.json({ ...fallback, sourceLabel: [...new Set(verified.map(source => source.source))].join(" · "), evidence: "limited",
        evidenceLabel: fallback.points.length === 1 ? "Only one publisher report was verified; no trend-wide claim was generated" : "Source-report headlines from verified publisher pages; no new factual synthesis",
        fallback: true,
      });
    }
  } catch (error) {
    console.error("[PostCard V2] visual generation failed", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Could not prepare a validated visual from the source. The LinkedIn draft is unchanged." }, { status: 422 });
  }
}

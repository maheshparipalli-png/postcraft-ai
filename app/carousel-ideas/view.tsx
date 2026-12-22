"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { sendToCarouselStudio } from "@/lib/postcard/handoff";
import { shouldRefreshCarouselShortlist } from "@/lib/postcard/carousel-quality";

type Recommendation = {
  id: string; title: string; publisher: string; url: string; publishedAt: string | null;
  type: "how-to" | "business-lesson" | "data" | "short-story" | "motivational-story";
  summary: string; angle: string; reason: string; evidenceQuotes: string[];
  scores: { sourceQuality: number; evidenceDepth: number; professionalRelevance: number; carouselPotential: number; distinctiveness: number; timeliness: number };
  totalScore: number; qualityBand?: "strong" | "review";
};
type Shortlist = { status: "missing" | "building" | "ready" | "empty" | "failed"; recommendations: Recommendation[]; reviewedCandidateCount?: number; updatedAt?: string; errorCode?: string };

const labels: Record<Recommendation["type"], string> = {
  "how-to": "How-to / framework", "business-lesson": "Business lesson", data: "Data / comparison",
  "short-story": "Short story", "motivational-story": "Motivational story",
};

function dateLabel(value: string | null) {
  if (!value) return "Date not stated";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Date not stated" : date.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

export default function CarouselIdeas() {
  const router = useRouter();
  const [shortlist, setShortlist] = useState<Shortlist | null>(null);
  const [loading, setLoading] = useState(true);
  const [workingId, setWorkingId] = useState("");
  const [error, setError] = useState("");
  const started = useRef(false);

  const poll = useCallback(async (signal?: AbortSignal) => {
    let consecutiveFailures = 0;
    let missingCount = 0;
    for (let attempt = 0; attempt < 120; attempt += 1) {
      if (signal?.aborted) return;
      try {
        const response = await fetch("/api/carousel-ideas", { cache: "no-store", signal });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || "Today's carousel shortlist could not be loaded.");
        const next = data as Shortlist;
        if (signal?.aborted) return;
        consecutiveFailures = 0;
        if (next.status === "missing") {
          if (++missingCount >= 4) throw new Error("The daily review has not started yet. Retry to start it.");
        } else {
          missingCount = 0;
          setShortlist(next);
          if (next.status !== "building") return;
        }
      } catch (cause) {
        if (signal?.aborted) return;
        if (missingCount >= 4 || ++consecutiveFailures >= 3) throw cause;
      }
      await new Promise(resolve => window.setTimeout(resolve, 2500));
    }
    throw new Error("Today's source review is taking longer than expected. You can retry it shortly.");
  }, []);

  const curate = useCallback(async (retry = false, signal?: AbortSignal) => {
    setError("");
    setShortlist(current => ({ status: "building", recommendations: current?.recommendations || [] }));
    try {
      const response = await fetch("/api/carousel-ideas", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: retry ? "retry" : "curate" }), signal,
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Today's carousel shortlist could not be prepared.");
      setShortlist(data as Shortlist);
      if ((data as Shortlist).status === "building") await poll(signal);
    } catch (cause) {
      // A response can be interrupted after the server has locked and started
      // the review. Recover from its persisted status before showing failure.
      if (!signal?.aborted && cause instanceof TypeError) {
        try { await poll(signal); return; } catch { /* Share the original failure if recovery also fails. */ }
      }
      if (!signal?.aborted) setShortlist(current => ({ status: "failed", recommendations: current?.recommendations || [] }));
      throw cause;
    }
  }, [poll]);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const controller = new AbortController();
    (async () => {
      try {
        const response = await fetch("/api/carousel-ideas", { cache: "no-store", signal: controller.signal });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || "Today's carousel shortlist could not be loaded.");
        setShortlist(data as Shortlist);
        if (shouldRefreshCarouselShortlist(data as Shortlist)) await curate((data as Shortlist).status !== "missing", controller.signal);
        else if ((data as Shortlist).status === "building") await poll(controller.signal);
      } catch (cause) {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Today's carousel shortlist could not be prepared.");
      } finally { if (!controller.signal.aborted) setLoading(false); }
    })();
    return () => controller.abort();
  }, [curate, poll]);

  async function createCarousel(item: Recommendation) {
    setWorkingId(item.id); setError("");
    try {
      const response = await fetch("/api/carousel-ideas", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "source", ideaId: item.id }), signal: AbortSignal.timeout(45_000) });
      const source = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(source.error || "The article could not be verified again.");
      const carouselFormat = item.type === "short-story" || item.type === "motivational-story" ? "short-story" : item.type === "business-lesson" ? "news-insight" : "explainer";
      const carouselTemplate = item.type === "short-story" || item.type === "motivational-story" ? "illustrated" : item.type === "data" ? "infographic" : "editorial";
      router.push(sendToCarouselStudio({
        headline: source.title, sourceTitle: source.title, sourceUrl: source.url, source: source.publisher,
        body: source.content, sourceSummary: source.content,
        angle: source.angle, origin: "carousel-ideas", ideaId: item.id, autoBuildCarousel: true,
        carouselFormat, carouselTemplate, sourceVerified: true, sourceProvenance: { contentSource: "article", sourceVerified: true },
        sources: [{ title: source.title, publisher: source.publisher, url: source.url, summary: source.content, contentSource: "article", sourceVerified: true }],
      }));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not open Carousel Studio."); }
    finally { setWorkingId(""); }
  }

  const recommendations = shortlist?.recommendations || [];
  return <main className="mx-auto min-h-[70vh] max-w-6xl px-5 py-12 md:px-8">
    <div className="mb-9 flex flex-wrap items-end justify-between gap-5">
      <div>
        <p className="mb-3 text-xs font-semibold uppercase tracking-[0.2em] text-emerald-800">Carousel Ideas · Daily editorial shortlist</p>
        <h1 className="font-serif text-4xl tracking-tight text-neutral-950 md:text-5xl">A few stories worth swiping through.</h1>
        <p className="mt-4 max-w-3xl text-lg leading-8 text-neutral-600">PostCraft reviews recent source material and ranks up to two evidence-backed LinkedIn carousel ideas. Each idea shows its quality score so you can decide whether it is ready to develop.</p>
      </div>
      <Link href="/carousels" className="rounded-full border border-neutral-300 px-5 py-3 font-medium text-neutral-900 hover:bg-neutral-100">Open Carousel Studio →</Link>
    </div>

    <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-neutral-200 bg-white px-5 py-4">
      <div><p className="font-semibold text-neutral-950">Today’s top carousel ideas</p><p className="mt-1 text-sm text-neutral-600">Ranked by source quality, evidence, professional relevance, carousel potential, distinctiveness and freshness.</p></div>
      {shortlist?.status === "ready" && <span className="rounded-full bg-emerald-50 px-3 py-1.5 text-sm font-semibold text-emerald-900">{recommendations.length} options · {shortlist.reviewedCandidateCount || 0} sources checked</span>}
      {shortlist?.status === "empty" && <button type="button" onClick={() => void curate(true).catch(cause => setError(cause instanceof Error ? cause.message : "Retry failed."))} className="rounded-full border border-neutral-300 px-4 py-2 text-sm font-medium">Review again</button>}
    </div>

    {error && <div role="alert" className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-red-800"><span>{error}</span><button type="button" onClick={() => void curate(true).catch(cause => setError(cause instanceof Error ? cause.message : "Retry failed."))} className="font-semibold underline">Retry today’s review</button></div>}
    {loading || shortlist?.status === "building" ? <section aria-live="polite" className="rounded-2xl border border-neutral-200 bg-white p-8"><p className="font-medium text-neutral-900">Reviewing recent source material…</p><p className="mt-2 text-sm leading-6 text-neutral-600">PostCraft is verifying article text, checking evidence and comparing candidate stories for overlap. This may take a minute.</p></section> : null}

    {!loading && shortlist?.status === "failed" && !error && <section className="rounded-2xl border border-amber-200 bg-amber-50 p-6"><h2 className="font-semibold text-amber-950">Today’s review could not finish</h2><p className="mt-2 text-sm leading-6 text-amber-900">The source or editorial checks were unavailable. Retry to rebuild the shortlist; no unreviewed ideas have been shown.</p><button type="button" onClick={() => void curate(true).catch(cause => setError(cause instanceof Error ? cause.message : "Retry failed."))} className="mt-4 rounded-full bg-amber-900 px-4 py-2 text-sm font-semibold text-white">Retry review</button></section>}
    {!loading && shortlist?.status === "empty" && <section className="rounded-2xl border border-dashed border-neutral-300 bg-white p-8"><h2 className="font-serif text-2xl text-neutral-950">No source-verified ideas are available yet</h2><p className="mt-2 max-w-2xl text-sm leading-6 text-neutral-600">PostCraft will not invent a carousel idea when current sources have no usable article text. Refresh the source feeds, or review recent stories in Discover and Idea Radar V2.</p><div className="mt-4 flex flex-wrap gap-4"><Link href="/" className="font-medium text-neutral-800 underline underline-offset-4">Open Discover</Link><Link href="/ideas-v2" className="font-medium text-neutral-800 underline underline-offset-4">Open Idea Radar V2</Link><button type="button" onClick={() => void curate(true).catch(cause => setError(cause instanceof Error ? cause.message : "Retry failed."))} className="font-medium text-neutral-800 underline underline-offset-4">Review sources again</button></div></section>}

    {!loading && shortlist?.status === "ready" && <div className="grid gap-5">
      {recommendations.map((item, index) => <article key={item.id} className="rounded-2xl border border-neutral-200 bg-white p-6 shadow-sm md:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-xs font-semibold uppercase tracking-[0.14em] text-emerald-800">#{index + 1} · {labels[item.type]}</p><span className={`rounded-full px-3 py-1 text-sm font-semibold ${item.qualityBand === "review" ? "bg-amber-50 text-amber-950" : "bg-emerald-50 text-emerald-950"}`}>{item.qualityBand === "review" ? "Worth your review" : "Strong candidate"} · {item.totalScore}/100</span></div>
        <h2 className="mt-3 max-w-4xl font-serif text-2xl leading-snug text-neutral-950 md:text-3xl">{item.title}</h2>
        <p className="mt-2 text-sm text-neutral-500">{item.publisher} · {dateLabel(item.publishedAt)}</p>
        <p className="mt-5 max-w-4xl whitespace-pre-line text-[15px] leading-7 text-neutral-700">{item.summary}</p>
        <div className="mt-5 grid gap-4 md:grid-cols-2">
          <div className="rounded-xl bg-neutral-50 p-4"><p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Carousel angle</p><p className="mt-2 text-sm leading-6 text-neutral-800">{item.angle}</p></div>
          <div className="rounded-xl bg-neutral-50 p-4"><p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Why it cleared the bar</p><p className="mt-2 text-sm leading-6 text-neutral-800">{item.reason}</p></div>
        </div>
        <details className="mt-4 rounded-xl border border-neutral-200 p-4"><summary className="cursor-pointer text-sm font-semibold text-neutral-800">View evidence and quality breakdown</summary><div className="mt-3 flex flex-wrap gap-2">{[["Source", item.scores.sourceQuality, 20], ["Evidence", item.scores.evidenceDepth, 25], ["Relevance", item.scores.professionalRelevance, 20], ["Carousel fit", item.scores.carouselPotential, 15], ["Distinctiveness", item.scores.distinctiveness, 10], ["Freshness", item.scores.timeliness, 10]].map(([label, score, max]) => <span key={String(label)} className="rounded-full bg-neutral-100 px-3 py-1.5 text-xs text-neutral-700">{label}: {score}/{max}</span>)}</div><ul className="mt-4 space-y-3">{item.evidenceQuotes.map((quote, quoteIndex) => <li key={quoteIndex} className="border-l-2 border-emerald-700 pl-3 text-sm leading-6 text-neutral-700">“{quote}”</li>)}</ul></details>
        <div className="mt-6 flex flex-wrap items-center gap-4">{item.url && <a href={item.url} target="_blank" rel="noreferrer" className="font-medium text-neutral-800 underline underline-offset-4">Review original source ↗</a>}<button type="button" onClick={() => void createCarousel(item)} disabled={!!workingId} className="rounded-full bg-emerald-800 px-5 py-3 font-semibold text-white hover:bg-emerald-900 disabled:cursor-wait disabled:opacity-60">{workingId === item.id ? "Verifying source…" : "Create carousel →"}</button></div>
      </article>)}
    </div>}
    <p className="mt-8 text-sm text-neutral-500">A shortlist is saved for the day to avoid changing recommendations while you review them. Already-shown stories are excluded from the following 14 days when possible.</p>
  </main>;
}

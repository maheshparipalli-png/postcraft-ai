"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { sendToCarouselStudio } from "@/lib/postcard/handoff";

type Format = "all" | "process" | "event" | "story" | "data";
type Candidate = {
  id: string;
  title: string;
  summary: string;
  source: string;
  url: string;
  publishedAt: string | null;
  origin: "idea-radar" | "discover";
  category?: string;
  why?: string;
  opportunity?: { score?: number; label?: string };
};

const formats: { id: Format; label: string; description: string }[] = [
  { id: "all", label: "All ideas", description: "Choose a source with enough evidence to build a useful carousel." },
  { id: "process", label: "How-to & frameworks", description: "Steps, methods, checklists and practical frameworks." },
  { id: "event", label: "Business lessons", description: "A real company or market event, with a lesson readers can apply." },
  { id: "story", label: "Short stories", description: "A person, decision or turning point with a clear beginning and outcome." },
  { id: "data", label: "Data & comparisons", description: "Numbers, benchmarks or comparisons that can be explained with a source." },
];

const patterns: Record<Exclude<Format, "all">, RegExp> = {
  process: /\b(how to|steps?|framework|process|checklist|guide|playbook|method|workflow|principles?)\b/i,
  event: /\b(acquisition|launch|layoff|partnership|expansion|restructur|investment|funding|company|business|market|strategy|decision|announced|event)\b/i,
  story: /\b(founder|leader|team|employee|customer|career|journey|turned|after|when|decision|story|built|failed|succeeded)\b/i,
  data: /\b(data|percent|%|study|survey|report|benchmark|compared|comparison|versus|\bvs\b|growth|revenue|users|million|billion|\d+(?:\.\d+)?\s?(?:%|percent|x|million|billion))\b/i,
};

function formatScore(candidate: Candidate, format: Exclude<Format, "all">) {
  const text = `${candidate.title} ${candidate.summary} ${candidate.why || ""}`;
  let score = patterns[format].test(text) ? 2 : 0;
  if (format === "event" && candidate.origin === "discover") score += 1;
  if (format === "story" && /story|people|leadership|culture/i.test(candidate.category || "")) score += 1;
  if (format === "process" && /how|framework|management|leadership|technology/i.test(candidate.category || "")) score += 1;
  if (format === "data" && /technology|business|finance|market/i.test(candidate.category || "")) score += 1;
  if (candidate.url) score += 1;
  if (candidate.summary.trim().length >= 180) score += 1;
  return score;
}

function displayDate(value: string | null) {
  if (!value) return "Date unavailable";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Date unavailable" : date.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

export default function CarouselIdeas() {
  const router = useRouter();
  const [ideas, setIdeas] = useState<Candidate[]>([]);
  const [format, setFormat] = useState<Format>("all");
  const [loading, setLoading] = useState(true);
  const [discovering, setDiscovering] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const response = await fetch("/api/ideas?sort=opportunity", { cache: "no-store", signal: AbortSignal.timeout(25_000) });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || "Could not load Idea Radar candidates.");
        const mapped: Candidate[] = (Array.isArray(data.ideas) ? data.ideas : []).map((item: Record<string, unknown>) => ({
          id: String(item.id || item.source_url || item.title), title: String(item.title || "Untitled idea"),
          summary: [item.description, item.insight].filter((part): part is string => typeof part === "string" && !!part.trim()).join("\n\n"),
          source: String(item.source_name || "Idea Radar"), url: String(item.source_url || ""),
          publishedAt: typeof item.published_at === "string" ? item.published_at : null,
          origin: "idea-radar", category: String(item.category || ""), why: typeof item.why_interesting === "string" ? item.why_interesting : "",
          opportunity: item.opportunity as Candidate["opportunity"],
        }));
        if (active) setIdeas(mapped);
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Could not load ideas.");
      } finally { if (active) setLoading(false); }
    })();
    return () => { active = false; };
  }, []);

  async function discoverFresh() {
    setDiscovering(true); setError("");
    try {
      const response = await fetch("/api/discover", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({}), signal: AbortSignal.timeout(180_000) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Fresh discovery could not be completed.");
      const incoming: Candidate[] = (Array.isArray(data.ideas) ? data.ideas : []).map((item: Record<string, unknown>, index: number) => ({
        id: String(item.url || item.title || index), title: String(item.title || "Untitled story"),
        summary: [item.description, item.whyItMatters].filter((part): part is string => typeof part === "string" && !!part.trim()).join("\n\n"),
        source: String(item.source || "Discover"), url: String(item.url || ""),
        publishedAt: typeof item.publishedAt === "string" ? item.publishedAt : null,
        origin: "discover", category: typeof item.interest === "string" ? item.interest : "",
      }));
      setIdeas((current) => {
        const keys = new Set(current.map((item) => (item.url || item.title).toLowerCase()));
        return [...incoming.filter((item) => !keys.has((item.url || item.title).toLowerCase())), ...current];
      });
      if (!incoming.length) setError("No fresh stories met the current source and quality checks.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Fresh discovery failed."); }
    finally { setDiscovering(false); }
  }

  const visibleIdeas = useMemo(() => {
    if (format === "all") return ideas.slice(0, 18);
    const ranked = ideas.map((item) => ({ item, score: formatScore(item, format) }))
      .filter((entry) => entry.score >= 3)
      .sort((a, b) => b.score - a.score || (b.item.opportunity?.score || 0) - (a.item.opportunity?.score || 0));
    return ranked.slice(0, 12).map(({ item }) => item);
  }, [format, ideas]);

  function openStudio(item: Candidate) {
    const sourceSummary = [item.summary, item.why].filter(Boolean).join("\n\n");
    router.push(sendToCarouselStudio({
      headline: item.title, body: sourceSummary, source: item.source, sourceTitle: item.title,
      sourceUrl: item.url, sourceSummary, origin: item.origin === "discover" ? "discover" : "idea-radar",
      ideaId: item.id, ideaCategory: item.category, template: "story",
    }));
  }

  const selectedFormat = formats.find((item) => item.id === format)!;
  return <main className="mx-auto min-h-[70vh] max-w-7xl px-5 py-12 md:px-8">
    <div className="mb-10 flex flex-wrap items-end justify-between gap-5">
      <div>
        <p className="mb-3 text-xs font-semibold uppercase tracking-[0.2em] text-emerald-800">Carousel Ideas</p>
        <h1 className="font-serif text-4xl tracking-tight text-neutral-950 md:text-5xl">Find a story worth swiping through.</h1>
        <p className="mt-4 max-w-3xl text-lg leading-8 text-neutral-600">Explore timely stories and practical ideas, then turn a selected source into a LinkedIn carousel. Each card keeps its source attached for review.</p>
      </div>
      <Link href="/carousels" className="rounded-full border border-neutral-300 px-5 py-3 font-medium text-neutral-900 hover:bg-neutral-100">Open Carousel Studio →</Link>
    </div>

    <section className="mb-8 rounded-2xl border border-neutral-200 bg-white p-5 md:p-7">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div><h2 className="text-xl font-semibold text-neutral-950">Start with a format</h2><p className="mt-1 text-sm text-neutral-600">Format matches are ranked using visible source details and simple editorial signals.</p></div>
        <button type="button" onClick={discoverFresh} disabled={discovering} className="rounded-full bg-emerald-800 px-5 py-3 font-semibold text-white disabled:opacity-60">{discovering ? "Finding fresh stories…" : "Find fresh stories"}</button>
      </div>
      <div className="mt-5 flex flex-wrap gap-2" role="tablist" aria-label="Carousel content format">
        {formats.map((item) => <button key={item.id} type="button" role="tab" aria-selected={format === item.id} onClick={() => setFormat(item.id)} className={`rounded-full px-4 py-2 text-sm font-medium ${format === item.id ? "bg-neutral-950 text-white" : "border border-neutral-300 text-neutral-700 hover:bg-neutral-100"}`}>{item.label}</button>)}
      </div>
      <p className="mt-4 text-sm text-neutral-600">{selectedFormat.description}</p>
    </section>

    {error && <div role="alert" className="mb-6 rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">{error}</div>}
    <div className="mb-4 flex items-center justify-between"><h2 className="text-2xl font-semibold text-neutral-950">{format === "all" ? "Recent candidates" : `${selectedFormat.label} candidates`}</h2><span className="text-sm text-neutral-500">{visibleIdeas.length} shown</span></div>
    {loading ? <p className="py-12 text-neutral-600">Loading Idea Radar…</p> : visibleIdeas.length === 0 ? <section className="rounded-2xl border border-dashed border-neutral-300 bg-white p-8 text-neutral-700"><h3 className="font-semibold">No strong matches in this format yet</h3><p className="mt-2">Try another format or find fresh stories. The format matcher avoids claiming a fit when the source offers too little evidence.</p></section> :
      <div className="grid gap-5 md:grid-cols-2">
        {visibleIdeas.map((item) => <article key={`${item.origin}-${item.id}`} className="flex flex-col rounded-2xl border border-neutral-200 bg-white p-6 shadow-sm">
          <div className="flex items-start justify-between gap-4"><p className="text-xs font-semibold uppercase tracking-wider text-emerald-800">{item.source} · {item.origin === "discover" ? "Discover" : "Idea Radar"}</p>{item.opportunity?.label && <span className="shrink-0 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-900">{item.opportunity.label}</span>}</div>
          <h3 className="mt-3 font-serif text-2xl leading-snug text-neutral-950">{item.title}</h3>
          <p className="mt-2 text-xs text-neutral-500">Published {displayDate(item.publishedAt)}</p>
          <p className="mt-4 whitespace-pre-line text-[15px] leading-7 text-neutral-700">{item.summary || "No summary is available yet. Review the source before building a carousel."}</p>
          <div className="mt-auto flex flex-wrap items-center gap-4 pt-6">
            {item.url && <a href={item.url} target="_blank" rel="noreferrer" className="font-medium text-neutral-800 underline underline-offset-4">Review source ↗</a>}
            <button type="button" onClick={() => openStudio(item)} disabled={item.summary.trim().length < 40} title={item.summary.trim().length < 40 ? "This item needs more source detail before it can be handed to the carousel builder." : undefined} className="rounded-full bg-emerald-800 px-5 py-3 font-semibold text-white hover:bg-emerald-900 disabled:cursor-not-allowed disabled:opacity-50">Create carousel →</button>
          </div>
        </article>)}
      </div>}
    <p className="mt-8 text-sm text-neutral-500">Carousel content is drafted for human review. Check the source, claims and slide sequence before exporting or publishing.</p>
  </main>;
}

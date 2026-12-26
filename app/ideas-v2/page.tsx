"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { sendToPostCard } from "@/lib/postcard/handoff";
import { sendToCarouselStudio } from "@/lib/postcard/handoff";
import { visualExplainerHandoff } from "@/lib/visual-explainer/handoff";
import IdeaDiscoveryCardV2, { type DiscoveryIdeaV2 } from "./idea-discovery-card-v2";

type Range = 6 | 24 | 48 | 72;
type SourceHealth = { source: string; storiesFound: number; storiesLast72Hours?: number; latestPublishedAt?: string | null; status: "OK" | "NO_RECENT" | "UNAVAILABLE"; error?: string | null };
const ranges: Range[] = [6, 24, 48, 72];
const configuredSources = [
  "Ars Technica",
  "BBC Technology",
  "Carbon Brief",
  "Entrepreneur",
  "Google DeepMind",
  "Google Research",
  "Greater Good Magazine",
  "Hugging Face Blog",
  "McKinsey Insights",
  "MIT Sloan Management Review",
  "NPR Technology",
  "TechCrunch",
  "The Guardian Environment",
  "The Verge",
];

export default function IdeasV2Page() {
  const router = useRouter();
  const [ideas, setIdeas] = useState<DiscoveryIdeaV2[]>([]);
  const [range, setRange] = useState<Range>(72);
  const [source, setSource] = useState("All sources");
  const [minimum, setMinimum] = useState(0);
  const [sort, setSort] = useState("recommended");
  const [saved, setSaved] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [sourceHealth, setSourceHealth] = useState<SourceHealth[]>([]);
  const [busy, setBusy] = useState("");
  const [now, setNow] = useState(0);

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const query = new URLSearchParams({ sort: sort === "recommended" ? "opportunity" : "newest" });
      if (saved) query.set("saved", "true");
      const response = await fetch("/api/ideas?" + query, { cache: "no-store" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Unable to load discoveries.");
      setIdeas(Array.isArray(data.ideas) ? data.ideas : []);
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to load discoveries."); }
    finally { setLoading(false); }
  }, [saved, sort]);

  useEffect(() => { setNow(Date.now()); void load(); }, [load]);

  const sources = useMemo(() => [...new Set([...configuredSources, ...ideas.map(item => item.source_name).filter(Boolean)])].sort(), [ideas]);
  const visible = useMemo(() => {
    const cutoff = now - range * 3600000;
    return ideas.filter(item => {
      const date = Date.parse(item.published_at || "");
      if (item.source_url && (!Number.isFinite(date) || date < cutoff)) return false;
      if (source !== "All sources" && item.source_name !== source) return false;
      return (item.opportunity?.score ?? 0) >= minimum;
    }).sort((a,b) => sort === "newest"
      ? Date.parse(b.published_at || b.created_at) - Date.parse(a.published_at || a.created_at)
      : (b.opportunity?.score ?? 0) - (a.opportunity?.score ?? 0));
  }, [ideas, range, source, minimum, sort, now]);

  async function action(id: string, name: "save" | "hide" | "used") {
    setBusy(id + name); setNotice("");
    try {
      const response = await fetch("/api/ideas", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: name, ideaId: id }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Action failed.");
      if (name === "hide" || name === "used") setIdeas(items => items.filter(item => item.id !== id));
      else setIdeas(items => items.map(item => item.id === id ? { ...item, actions: [...new Set([...(item.actions || []), "saved"])] } : item));
      setNotice(name === "save" ? "Idea saved." : name === "hide" ? "Idea hidden." : "Idea marked used.");
    } catch(e) { setNotice(e instanceof Error ? e.message : "Action failed."); }
    finally { setBusy(""); }
  }

  function send(item: DiscoveryIdeaV2) {
    router.push(sendToPostCard({ headline: item.title, body: item.description || item.why_interesting || "", closing: item.insight || "", template: "story", source: item.source_name || "Idea Radar V2", sourceTitle: item.title, sourceUrl: item.source_url || "", sourceSummary: item.description || "", origin: "idea-radar-v2", ideaId: item.id, ideaCategory: item.category, angle: item.insight || item.why_interesting || "" }));
  }

  function createCarousel(item: DiscoveryIdeaV2) {
    router.push(sendToCarouselStudio({ headline: item.title, sourceTitle: item.title, source: item.source_name || "Idea Radar V2", sourceUrl: item.source_url || "", sourceSummary: item.description || item.why_interesting || "", body: item.description || item.why_interesting || "", origin: "idea-radar-v2", ideaId: item.id, ideaCategory: item.category, angle: item.insight || item.why_interesting || "", carouselFormat: "news-insight", carouselTemplate: "editorial", autoBuildCarousel: true, sources: [{ title: item.title, publisher: item.source_name || "Idea Radar V2", url: item.source_url || "", summary: item.description || item.why_interesting || "" }] }));
  }

  function visualExplainer(item: DiscoveryIdeaV2) {
    const topic = visualExplainerHandoff(item.title, item.description || item.why_interesting || "");
    router.push(`/visual-explainer?topic=${encodeURIComponent(topic)}&source=${encodeURIComponent(item.source_name || "Idea Radar V2")}&sourceUrl=${encodeURIComponent(item.source_url || "")}&auto=1`);
  }

  async function refresh() {
    setRefreshing(true); setNotice("");
    try {
      const response = await fetch("/api/ideas-v2/refresh", { method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(240000) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Discovery refresh failed.");
      await load();
      const failed = Array.isArray(data.failedSources) ? data.failedSources.length : 0;
      const represented = data.sourceCoverage?.suitable && typeof data.sourceCoverage.suitable === "object" ? Object.keys(data.sourceCoverage.suitable).length : 0;
      setSourceHealth(Array.isArray(data.sourceHealth) ? data.sourceHealth : []);
      setNotice(`Checked ${Number(data.candidatesDiscovered || 0)} candidates; ${Number(data.suitable || 0)} passed checks across ${represented} sources, and ${Number(data.added || 0)} ideas were added.${failed ? ` ${failed} source${failed === 1 ? "" : "s"} reported a retrieval problem.` : ""}`);
    } catch(e) { setNotice(e instanceof Error ? e.message : "Discovery refresh failed."); }
    finally { setRefreshing(false); }
  }

  function resetFilters() {
    setRange(72);
    setSource("All sources");
    setMinimum(0);
    setSort("recommended");
    setSaved(false);
  }

  return <main className="mx-auto min-h-screen max-w-7xl px-4 py-8 sm:px-8">
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div><p className="text-xs font-semibold uppercase tracking-[.2em] text-emerald-700">PostCraft · Idea Radar</p><h1 className="mt-2 font-serif text-4xl tracking-tight">Idea Radar V2</h1><p className="mt-2 max-w-2xl text-sm text-neutral-600">Fresh reporting and research, ranked for useful professional conversations.</p></div>
      <button onClick={() => void refresh()} disabled={refreshing} className="rounded-full bg-neutral-900 px-5 py-3 text-sm font-medium text-white disabled:opacity-50">{refreshing ? "Refreshing…" : "Refresh discoveries"}</button>
    </div>
    <section aria-label="Discovery filters" className="mt-7 flex flex-wrap gap-3 rounded-2xl border border-neutral-200 bg-white p-4">
      <label className="text-xs text-neutral-500">Published within<select value={range} onChange={e => setRange(Number(e.target.value) as Range)} className="mt-1 block rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900">{ranges.map(n => <option key={n} value={n}>Last {n} hours</option>)}</select></label>
      <label className="text-xs text-neutral-500">Source<select value={source} onChange={e => setSource(e.target.value)} className="mt-1 block max-w-48 rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900"><option>All sources</option>{sources.map(s => <option key={s}>{s}</option>)}</select></label>
      <label className="text-xs text-neutral-500">Minimum score<select value={minimum} onChange={e => setMinimum(Number(e.target.value))} className="mt-1 block rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900">{[0,50,60,75,85].map(n => <option key={n} value={n}>{n ? `${n}/100` : "Any score"}</option>)}</select></label>
      <label className="text-xs text-neutral-500">Sort by<select value={sort} onChange={e => setSort(e.target.value)} className="mt-1 block rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900"><option value="recommended">Recommended</option><option value="newest">Newest</option></select></label>
      <button onClick={() => setSaved(v => !v)} aria-pressed={saved} className={`self-end rounded-lg border px-3 py-2 text-sm ${saved ? "border-emerald-700 bg-emerald-50 text-emerald-800" : "border-neutral-300"}`}>{saved ? "Showing saved" : "Saved ideas"}</button>
    </section>
    {notice && <p role="status" className="mt-4 text-sm text-neutral-600">{notice}</p>}
    {sourceHealth.length > 0 && <details className="mt-2 rounded-xl border border-neutral-200 bg-white px-4 py-3 text-sm">
      <summary className="cursor-pointer font-medium">Source check details ({sourceHealth.length})</summary>
      <ul className="mt-3 divide-y divide-neutral-100">
        {sourceHealth.map(item => <li key={item.source} className="grid gap-1 py-2 sm:grid-cols-[13rem_1fr]">
          <span className="font-medium">{item.source}</span>
          <span className="text-neutral-600">
            {item.status === "UNAVAILABLE"
              ? `Feed unavailable: ${item.error || "retrieval failed"}`
              : item.storiesLast72Hours
                ? `${item.storiesLast72Hours} recent feed ${item.storiesLast72Hours === 1 ? "story" : "stories"} in the last 72 hours; ${item.storiesFound} passed the 14-day feed filters.`
                : `No feed stories in the last 72 hours${item.latestPublishedAt ? `; latest published ${new Date(item.latestPublishedAt).toISOString().replace("T", " ").slice(0, 16)} UTC` : ""}.`}
          </span>
        </li>)}
      </ul>
    </details>}
    {error && <div role="alert" className="mt-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}<button onClick={() => void load()} className="ml-3 underline">Try again</button></div>}
    {loading ? <div className="mt-8 grid gap-5 md:grid-cols-2">{[1,2,3,4].map(n => <div key={n} className="h-80 animate-pulse rounded-2xl bg-neutral-100" />)}</div> : visible.length ? <div className="mt-6 grid gap-5 md:grid-cols-2">{visible.map(item => <IdeaDiscoveryCardV2 key={item.id} item={item} now={now} busy={busy} onSend={send} onCarousel={createCarousel} onVisual={visualExplainer} onAction={action} />)}</div> : !error && <div className="mt-8 rounded-2xl border border-dashed border-neutral-300 p-10 text-center"><h2 className="font-serif text-2xl">No discoveries in this window</h2><p className="mt-2 text-sm text-neutral-600">No stories match the current filters. Reset them or refresh source results.</p><div className="mt-4 flex flex-wrap justify-center gap-2"><button onClick={resetFilters} className="rounded-full border border-neutral-300 bg-white px-4 py-2 text-sm font-medium hover:border-neutral-900">Reset filters</button><button onClick={() => void refresh()} disabled={refreshing} className="rounded-full bg-neutral-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">{refreshing ? "Refreshing…" : "Refresh discoveries"}</button></div></div>}
  </main>;
}

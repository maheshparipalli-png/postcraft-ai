"use client";

import Link from "next/link";
import type { Opportunity } from "@/lib/idea-radar/opportunity";
import FormatRecommendation from "@/app/ui/format-recommendation";

export type DiscoveryIdeaV2 = {
  id: string; title: string; description: string; why_interesting: string; insight: string;
  category: string; source_name: string; source_url: string; published_at: string | null;
  created_at: string; actions: string[]; opportunity?: Opportunity;
};

export default function IdeaDiscoveryCardV2({ item, now, busy, onSend, onCarousel, onVisual, onAction }: {
  item: DiscoveryIdeaV2; now: number; busy: string; onSend: (item: DiscoveryIdeaV2) => void; onCarousel: (item: DiscoveryIdeaV2) => void; onVisual: (item: DiscoveryIdeaV2) => void;
  onAction: (id: string, action: "save" | "hide" | "used") => void;
}) {
  const published = item.published_at ? Date.parse(item.published_at) : NaN;
  const age = Number.isFinite(published) && now ? Math.max(0, Math.floor((now - published) / 3600000)) : null;
  const score = item.opportunity?.score;
  return <article className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-sm">
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-100 px-5 py-4">
      <div className="flex min-w-0 flex-wrap items-center gap-2"><span className="max-w-48 truncate text-sm font-semibold">{item.source_name || "Unknown source"}</span><span className="rounded-full bg-neutral-100 px-2.5 py-1 text-[11px] text-neutral-600">{item.category || "General"}</span><span className="text-xs text-neutral-500">{age === null ? "Date unavailable" : age < 1 ? "Published within the last hour" : `${age}h ago`}</span></div>
      <span title={item.opportunity?.reason || "Editorial estimate"} className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">{score === undefined ? "Unscored" : `${score}/100`}</span>
    </div>
    <div className="flex flex-1 flex-col p-5">
      <div aria-hidden="true" className="mb-4 grid h-28 place-items-center rounded-xl bg-gradient-to-br from-emerald-50 via-stone-50 to-amber-50"><span className="font-serif text-4xl text-emerald-800/30">{(item.source_name || "P").slice(0,1).toUpperCase()}</span></div>
      <h2 className="break-words font-serif text-2xl leading-tight tracking-tight">{item.title}</h2>
      <p className="mt-3 text-[10px] font-semibold uppercase tracking-[.16em] text-neutral-500">Source summary</p><p className="mt-1 text-sm leading-6 text-neutral-700">{item.description || "No summary is available yet. Open the source for the full story."}</p>
      {(item.why_interesting || item.insight) && <div className="mt-4 rounded-xl bg-neutral-50 p-4">{item.why_interesting && <><p className="text-[10px] font-semibold uppercase tracking-[.16em] text-neutral-500">Why it matters</p><p className="mt-2 text-sm leading-5">{item.why_interesting}</p></>}{item.insight && <><p className="mt-3 text-[10px] font-semibold uppercase tracking-[.16em] text-neutral-500">Possible editorial perspective</p><p className="mt-2 text-sm leading-5">{item.insight}</p></>}</div>}
      <div className="mt-4 flex items-center justify-between gap-3 text-xs text-neutral-500"><span>{item.source_name || "Source"}</span>{item.source_url && /^https?:\/\//i.test(item.source_url) ? <Link href={item.source_url} target="_blank" rel="noreferrer" className="shrink-0 font-medium underline underline-offset-4">View source ↗</Link> : <span>Source link unavailable</span>}</div>
      <FormatRecommendation title={item.title} source={item.source_name} summary={item.description || item.why_interesting || item.insight} />
      <div className="mt-auto pt-5"><button onClick={() => onSend(item)} className="w-full rounded-xl bg-emerald-800 px-4 py-3 text-sm font-semibold text-white hover:bg-emerald-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800">Send to PostCard</button><div className="mt-3 flex flex-wrap gap-2"><button onClick={() => onSend(item)} className="rounded-lg border border-neutral-300 px-3 py-2 text-xs font-medium">Write</button><button onClick={() => onCarousel(item)} className="rounded-lg border border-neutral-300 px-3 py-2 text-xs font-medium">Create carousel</button><button onClick={() => onVisual(item)} className="rounded-lg border border-neutral-300 px-3 py-2 text-xs font-medium">Visual Explainer</button><button disabled={busy === item.id+"save"} onClick={() => onAction(item.id,"save")} className="rounded-lg border border-neutral-300 px-3 py-2 text-xs font-medium disabled:opacity-50">{item.actions?.includes("saved") ? "Saved" : "Save"}</button><button disabled={busy === item.id+"hide"} onClick={() => onAction(item.id,"hide")} className="rounded-lg border border-neutral-300 px-3 py-2 text-xs font-medium disabled:opacity-50">Hide</button><button disabled={busy === item.id+"used"} onClick={() => onAction(item.id,"used")} className="rounded-lg border border-neutral-300 px-3 py-2 text-xs font-medium disabled:opacity-50">Mark Used</button></div></div>
    </div>
  </article>;
}

"use client";

import { useState } from "react";

type Format = "postcard" | "carousel" | "visual-explainer";
const labels: Record<Format, string> = { postcard: "PostCard", carousel: "Carousel", "visual-explainer": "Visual Explainer" };

export default function FormatRecommendation({ title, source, summary, compact = false }: { title: string; source: string; summary: string; compact?: boolean }) {
  const [result, setResult] = useState<{ format: Format; reason: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function recommend() {
    if (busy) return;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/ideas/recommend-format", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title, source, summary }), signal: AbortSignal.timeout(23_000) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !["postcard", "carousel", "visual-explainer"].includes(data.format) || typeof data.reason !== "string") throw new Error(data.error || "Could not get an AI format recommendation.");
      setResult({ format: data.format as Format, reason: data.reason });
    } catch (cause) { setError(cause instanceof DOMException && cause.name === "TimeoutError" ? "The AI recommendation timed out. Please try again." : cause instanceof Error ? cause.message : "Could not get an AI format recommendation."); }
    finally { setBusy(false); }
  }
  return <div className={compact ? "mt-3" : "mt-4 rounded-xl border border-violet-100 bg-violet-50/60 p-3"}>
    <div className="flex flex-wrap items-center gap-2"><span className="text-[10px] font-semibold uppercase tracking-[.14em] text-violet-800">AI format recommendation</span>{result && <span className="rounded-full bg-violet-800 px-2.5 py-1 text-[11px] font-semibold text-white">{labels[result.format]}</span>}<button type="button" onClick={() => void recommend()} disabled={busy || !summary.trim()} className="rounded-full border border-violet-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-violet-900 disabled:opacity-50">{busy ? "Assessing…" : result ? "Reassess" : "Recommend format"}</button></div>
    {result && <p className="mt-2 text-xs leading-5 text-violet-950">{result.reason}</p>}
    {error && <p role="status" className="mt-2 text-xs leading-5 text-amber-800">{error}</p>}
  </div>;
}

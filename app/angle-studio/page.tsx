"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { sendToCarouselStudio, sendToPostCard } from "@/lib/postcard/handoff";

const perspectives = ["Explain the business impact", "Offer a counterpoint", "Add evidence", "Apply it to a team or workflow", "Leadership reflection"];
type Result = { angle: string; draft: string; recommendedFormat: "PostCard" | "Carousel" | "Visual Explainer"; formatReason: string; claimsToVerify: string[] };

export default function AngleStudioPage() {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [publisher, setPublisher] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [sourceText, setSourceText] = useState("");
  const [audience, setAudience] = useState("");
  const [perspective, setPerspective] = useState(perspectives[0]);
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [loadingSource, setLoadingSource] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function loadSource() {
    if (!sourceUrl.trim()) return;
    setLoadingSource(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/verify-source", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: sourceUrl.trim(), includeTranscript: false }) });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.verified) throw new Error(data?.error || "Could not read this public source. Paste the post text below instead.");
      setTitle(data.title || ""); setPublisher(data.source || ""); setSourceUrl(data.url || sourceUrl.trim());
      setSourceText(data.content || data.summary || "");
      setNotice(data.contentSource === "article" ? "Source text loaded. Check it for completeness before generating." : "Only source metadata or a short description was available. Add more of the post or article text for a stronger result.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not load this source."); }
    finally { setLoadingSource(false); }
  }

  async function generate() {
    setBusy(true); setError(""); setNotice(""); setResult(null);
    try {
      const response = await fetch("/api/angle-studio", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title, publisher, sourceUrl, sourceText, audience, perspective }) });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error || "Angle Studio could not create a draft.");
      setResult(data as Result);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Angle Studio could not create a draft."); }
    finally { setBusy(false); }
  }

  function handoffPayload() {
    return { headline: title || "A professional insight", sourceTitle: title || "Source post", sourceUrl, source: publisher || "Angle Studio", sourceSummary: sourceText, body: sourceText, linkedinPost: result?.draft || "", angle: result?.angle || "", origin: "angle-studio" };
  }

  function openVisualExplainer() {
    if (!result) return;
    const topic = `${title}\n${result.angle}\n${result.draft}\nSource context: ${sourceText}`.slice(0, 1200);
    router.push(`/visual-explainer?topic=${encodeURIComponent(topic)}&source=${encodeURIComponent("Angle Studio")}&auto=1`);
  }

  return <main className="mx-auto max-w-6xl px-5 py-10 sm:px-8">
    <p className="text-xs font-semibold uppercase tracking-[0.24em] text-emerald-700">PostCraft · Editorial workspace</p>
    <div className="mt-3 flex flex-wrap items-end justify-between gap-5">
      <div><h1 className="font-serif text-4xl tracking-tight text-neutral-950 sm:text-5xl">Angle Studio</h1><p className="mt-3 max-w-2xl text-base text-neutral-600">Turn a post or article into an original professional point of view. Start with text or load a public source.</p></div>
      <span className="rounded-full border border-neutral-300 px-4 py-2 text-sm text-neutral-600">Drafts only · Nothing publishes</span>
    </div>

    <section className="mt-8 grid gap-6 lg:grid-cols-[1.05fr_.95fr]">
      <div className="rounded-3xl border border-neutral-200 bg-white p-6 shadow-sm sm:p-8">
        <h2 className="font-serif text-2xl">01 / Source</h2>
        <label htmlFor="angle-source-url" className="mt-5 block text-sm font-medium text-neutral-700">Post or article URL <span className="font-normal text-neutral-500">(optional)</span></label>
        <div className="mt-2 flex gap-2"><input id="angle-source-url" type="url" value={sourceUrl} onChange={(e) => setSourceUrl(e.target.value)} placeholder="https://…" className="min-w-0 flex-1 rounded-xl border border-neutral-300 px-4 py-3 outline-none focus:border-emerald-700" /><button type="button" onClick={loadSource} disabled={loadingSource || !sourceUrl.trim()} className="rounded-xl border border-neutral-300 px-4 text-sm font-medium disabled:opacity-50">{loadingSource ? "Loading…" : "Load source"}</button></div>
        <p className="mt-2 text-xs leading-5 text-neutral-500">Public LinkedIn pages may block automated reading. If loading fails, paste the visible post text below.</p>
        <label htmlFor="angle-source-text" className="mt-5 block text-sm font-medium text-neutral-700">Source text</label>
        <textarea id="angle-source-text" value={sourceText} onChange={(e) => setSourceText(e.target.value)} rows={11} maxLength={12000} placeholder="Paste the post or the relevant article text here…" className="mt-2 w-full resize-y rounded-xl border border-neutral-300 px-4 py-3 leading-6 outline-none focus:border-emerald-700" />
        <div className="mt-1 flex justify-between text-xs text-neutral-500"><span>At least 80 characters · Source text stays in this request</span><span>{sourceText.length}/12,000</span></div>
        <details className="mt-5"><summary className="cursor-pointer text-sm font-medium text-neutral-700">Add context</summary><div className="mt-4 grid gap-4 sm:grid-cols-2"><label className="text-sm text-neutral-700">Source title<input value={title} onChange={(e) => setTitle(e.target.value)} className="mt-2 w-full rounded-xl border border-neutral-300 px-3 py-2.5" /></label><label className="text-sm text-neutral-700">Publisher or author<input value={publisher} onChange={(e) => setPublisher(e.target.value)} className="mt-2 w-full rounded-xl border border-neutral-300 px-3 py-2.5" /></label></div></details>
      </div>

      <div className="rounded-3xl bg-[#0b1920] p-6 text-white sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-[0.22em] text-emerald-300">02 / Editorial direction</p>
        <h2 className="mt-3 font-serif text-2xl">What can you add?</h2>
        <label htmlFor="angle-perspective" className="mt-6 block text-sm text-white/75">Perspective</label><select id="angle-perspective" value={perspective} onChange={(e) => setPerspective(e.target.value)} className="mt-2 w-full rounded-xl border border-white/20 bg-white/10 px-4 py-3 text-white outline-none [&>option]:text-neutral-900">{perspectives.map((item) => <option key={item}>{item}</option>)}</select>
        <label htmlFor="angle-audience" className="mt-5 block text-sm text-white/75">Who is this for? <span className="text-white/50">(optional)</span></label><input id="angle-audience" value={audience} onChange={(e) => setAudience(e.target.value)} placeholder="e.g. startup operators" className="mt-2 w-full rounded-xl border border-white/20 bg-white/10 px-4 py-3 text-white placeholder:text-white/45 outline-none" />
        <div className="mt-6 rounded-2xl border border-white/15 bg-white/5 p-4 text-sm leading-6 text-white/75">Angle Studio recommends the format that suits the idea: a compact PostCard, a step-by-step carousel, or a visual explainer for a process or system. It does not publish.</div>
        <button type="button" onClick={generate} disabled={busy || sourceText.trim().length < 80} className="mt-7 rounded-full bg-emerald-700 px-6 py-3.5 font-semibold text-white transition hover:bg-emerald-600 disabled:cursor-not-allowed disabled:opacity-50">{busy ? "Finding an angle…" : "Create an original angle →"}</button>
      </div>
    </section>

    {error && <p role="alert" className="mt-5 rounded-xl bg-rose-50 p-4 text-sm text-rose-800">{error}</p>}{notice && <p className="mt-5 rounded-xl bg-amber-50 p-4 text-sm text-amber-900">{notice}</p>}
    {result && <section className="mt-8 rounded-3xl border border-neutral-200 bg-white p-6 shadow-sm sm:p-8"><div className="flex flex-wrap items-start justify-between gap-4"><div><p className="text-xs font-semibold uppercase tracking-[0.22em] text-emerald-700">03 / Recommended approach · {result.recommendedFormat}</p><h2 className="mt-2 font-serif text-2xl">{result.angle}</h2><p className="mt-2 text-sm text-neutral-600">{result.formatReason}</p></div><span className="rounded-full bg-emerald-50 px-4 py-2 text-sm font-medium text-emerald-800">AI draft · Review before use</span></div>
      <label className="mt-7 block text-sm font-medium text-neutral-700">Editable LinkedIn draft</label><textarea value={result.draft} onChange={(e) => setResult({ ...result, draft: e.target.value })} rows={10} className="mt-2 w-full rounded-xl border border-neutral-300 px-4 py-3 leading-7 outline-none focus:border-emerald-700" />
      {result.claimsToVerify.length > 0 && <div className="mt-5 rounded-xl bg-amber-50 p-4"><h3 className="text-sm font-semibold text-amber-950">Claims to check against the original</h3><ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-amber-900">{result.claimsToVerify.map((claim, i) => <li key={i}>{claim}</li>)}</ul></div>}
      <div className="mt-6 flex flex-wrap gap-3"><button type="button" onClick={() => router.push(sendToPostCard(handoffPayload()))} className="rounded-full bg-neutral-950 px-5 py-3 text-sm font-semibold text-white">Send to PostCard</button><button type="button" onClick={() => router.push(sendToCarouselStudio({ ...handoffPayload(), autoBuildCarousel: true, carouselFormat: "explainer", carouselTemplate: "editorial" }))} className="rounded-full border border-neutral-300 px-5 py-3 text-sm font-semibold">Create a carousel</button><button type="button" onClick={openVisualExplainer} className="rounded-full border border-neutral-300 px-5 py-3 text-sm font-semibold">Open Visual Explainer</button></div>
      <p className="mt-4 text-xs leading-5 text-neutral-500">Drafting support only. Confirm facts, attribution, permissions, and your own viewpoint before publishing anywhere.</p>
    </section>}
  </main>;
}

"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

type SourceType = "url" | "text" | "image";
type Format = "auto" | "insight" | "story" | "how-to" | "framework" | "contrarian" | "news-reaction" | "data";

const formats: Array<{id: Format; label: string}> = [
  { id: "auto", label: "Auto" },
  { id: "insight", label: "Insight" },
  { id: "story", label: "Story + lesson" },
  { id: "how-to", label: "How-to" },
  { id: "framework", label: "Framework" },
  { id: "contrarian", label: "Contrarian" },
  { id: "news-reaction", label: "News reaction" },
  { id: "data", label: "Data / statistic" },
];

export default function PostCardV2Page() {
  const [sourceType, setSourceType] = useState<SourceType>("url");
  const [url, setUrl] = useState("");
  const [text, setText] = useState("");
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [format, setFormat] = useState<Format>("auto");
  const [post, setPost] = useState("");
  const [source, setSource] = useState<{type:string;title:string;source:string;url:string|null} | null>(null);
  const [angle, setAngle] = useState("");
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      const raw = window.sessionStorage.getItem("postcraft-postcard-source");
      if (!raw) return;
      const value = JSON.parse(raw) as { url?: string; text?: string; sourceType?: SourceType };
      if (value.url) { setUrl(value.url); setSourceType("url"); }
      if (value.text) { setText(value.text); setSourceType("text"); }
      window.sessionStorage.removeItem("postcraft-postcard-source");
    } catch {}
  }, []);

  function handleImage(file?: File) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setImagePreview(typeof reader.result === "string" ? reader.result : null);
      setSourceType("image");
      setError("Image input is captured. Image-to-text extraction will be enabled in the next source-ingestion step.");
    };
    reader.readAsDataURL(file);
  }

  async function generate() {
    setGenerating(true);
    setError("");
    setPost("");
    setSource(null);
    setAngle("");
    try {
      if (sourceType === "image") {
        throw new Error("Image is ready, but image-to-text extraction is not enabled in this first V2 build. Use Paste Text or URL for now.");
      }
      const response = await fetch("/api/postcard/v2", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: sourceType === "url" ? url : "", text: sourceType === "text" ? text : "", format }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data?.error || "PostCard V2 could not generate the post.");
      setPost(data.post || "");
      setSource(data.source || null);
      setAngle(data.selectedAngle?.angle || "");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Generation failed.");
    } finally {
      setGenerating(false);
    }
  }

  async function copyPost() {
    await navigator.clipboard.writeText(post);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  }

  return (
    <main className="min-h-screen bg-[#f7f7f5] text-neutral-900">
      <div className="mx-auto max-w-6xl px-5 py-8 sm:px-8 sm:py-12">
        <header className="flex items-start justify-between border-b border-neutral-300 pb-7">
          <div>
            <div className="font-serif text-4xl tracking-[-0.04em]">POSTCARD</div>
            <div className="mt-2 text-[11px] uppercase tracking-[0.22em] text-neutral-500">V2 · source to LinkedIn</div>
          </div>
          <Link href="/postcard" className="text-sm text-neutral-500 underline underline-offset-4">Current PostCard</Link>
        </header>

        <section className="grid gap-10 py-10 lg:grid-cols-[0.85fr_1.15fr]">
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-[0.22em] text-neutral-400">01 · Source</div>
            <h1 className="mt-4 max-w-xl font-serif text-5xl leading-[.98] tracking-[-0.045em] sm:text-6xl">
              Turn anything interesting into a LinkedIn post.
            </h1>
            <p className="mt-5 max-w-xl text-base leading-7 text-neutral-600">
              Paste an article, YouTube, X, or Instagram URL, or paste the source text. PostCraft extracts what is accessible, finds the strongest angle, and creates a concise LinkedIn-ready draft.
            </p>

            <div className="mt-8 flex flex-wrap gap-2">
              {([["url","URL"],["text","Paste text"],["image","Image"]] as Array<[SourceType,string]>).map(([id,label]) => (
                <button key={id} onClick={() => { setSourceType(id); setError(""); }} className={`rounded-full border px-4 py-2 text-sm ${sourceType === id ? "border-neutral-900 bg-neutral-900 text-white" : "border-neutral-300 bg-white"}`}>
                  {label}
                </button>
              ))}
            </div>

            <div className="mt-5">
              {sourceType === "url" && (
                <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Paste an article, YouTube, X, or Instagram URL…" className="w-full rounded-xl border border-neutral-300 bg-white px-4 py-4 text-sm outline-none focus:border-neutral-900" />
              )}
              {sourceType === "text" && (
                <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder="Paste the content here…" className="min-h-[300px] w-full resize-y rounded-xl border border-neutral-300 bg-white px-4 py-4 text-sm leading-6 outline-none focus:border-neutral-900" />
              )}
              {sourceType === "image" && (
                <div
                  onPaste={(event) => {
                    const item = Array.from(event.clipboardData.items).find((item) => item.type.startsWith("image/"));
                    if (item) handleImage(item.getAsFile() || undefined);
                  }}
                  className="min-h-[300px] rounded-xl border-2 border-dashed border-neutral-300 bg-white p-6"
                >
                  <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => handleImage(e.target.files?.[0])} />
                  <button onClick={() => fileRef.current?.click()} className="rounded-lg border border-neutral-900 px-4 py-2 text-sm font-semibold">Add image</button>
                  <p className="mt-4 text-sm text-neutral-500">You can also paste an image directly into this box.</p>
                  {imagePreview && <img src={imagePreview} alt="Source preview" className="mt-5 max-h-[360px] rounded-lg border object-contain" />}
                </div>
              )}
            </div>

            <div className="mt-8">
              <div className="text-[10px] font-semibold uppercase tracking-[0.22em] text-neutral-400">02 · Format</div>
              <div className="mt-4 flex flex-wrap gap-2">
                {formats.map((item) => (
                  <button key={item.id} disabled={item.id !== "auto"} onClick={() => setFormat(item.id)} className={`rounded-full border px-3 py-2 text-xs ${item.id !== "auto" ? "cursor-not-allowed border-neutral-200 bg-neutral-50 text-neutral-400" : format === item.id ? "border-neutral-900 bg-neutral-900 text-white" : "border-neutral-300 bg-white"}`}>
                    {item.label}{item.id !== "auto" ? " · soon" : ""}
                  </button>
                ))}
              </div>
            </div>

            <button disabled={generating} onClick={generate} className="mt-8 w-full rounded-xl bg-neutral-900 px-5 py-4 text-sm font-semibold text-white disabled:opacity-50">
              {generating ? "Understanding the source…" : "Create LinkedIn post"}
            </button>
            {error && <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
          </div>

          <div className="lg:pt-12">
            <div className="rounded-2xl border border-neutral-200 bg-white p-6 shadow-sm sm:p-8">
              <div className="flex items-center justify-between">
                <div className="text-[10px] font-semibold uppercase tracking-[0.22em] text-neutral-400">03 · LinkedIn preview</div>
                {post && <button onClick={copyPost} className="text-xs font-semibold underline underline-offset-4">{copied ? "Copied" : "Copy post"}</button>}
              </div>

              {source ? (
                <div className="mt-5 rounded-xl bg-neutral-50 p-4 text-xs text-neutral-600">
                  <div className="font-semibold text-neutral-900">{source.title}</div>
                  <div className="mt-1">{source.source}{source.url ? " · " + source.url : ""}</div>
                </div>
              ) : (
                <div className="mt-5 rounded-xl bg-neutral-50 p-5 text-sm text-neutral-500">Your generated post will appear here.</div>
              )}

              {angle && (
                <div className="mt-5 border-l-2 border-neutral-900 pl-4">
                  <div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-neutral-400">Recommended angle</div>
                  <div className="mt-2 text-sm leading-6">{angle}</div>
                </div>
              )}

              <textarea value={post} onChange={(e) => setPost(e.target.value)} placeholder="LinkedIn-ready content…" className="mt-6 min-h-[420px] w-full resize-y rounded-xl border border-neutral-200 bg-white p-5 text-[15px] leading-7 outline-none focus:border-neutral-900" />

              {post && (
                <div className="mt-5 grid grid-cols-3 gap-3 text-center text-xs">
                  <div className="rounded-lg bg-neutral-50 p-3"><div className="font-semibold">{post.length}</div><div className="mt-1 text-neutral-500">characters</div></div>
                  <div className="rounded-lg bg-neutral-50 p-3"><div className="font-semibold">{post.split(/\s+/).filter(Boolean).length}</div><div className="mt-1 text-neutral-500">words</div></div>
                  <div className="rounded-lg bg-neutral-50 p-3"><div className="font-semibold">{post.split(/\n\s*\n/).filter(Boolean).length}</div><div className="mt-1 text-neutral-500">paragraphs</div></div>
                </div>
              )}

              <div className="mt-6 flex flex-wrap gap-3">
                <button onClick={copyPost} disabled={!post} className="rounded-lg bg-neutral-900 px-4 py-3 text-sm font-semibold text-white disabled:opacity-40">Copy</button>
                <a href="/publish" className="rounded-lg border border-neutral-300 px-4 py-3 text-sm font-semibold">Publish later</a>
              </div>
            </div>

            <div className="mt-5 rounded-2xl border border-neutral-200 bg-white p-6">
              <div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-neutral-400">Coming next</div>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {["3 alternative angles","Carousel generation","Image understanding","Discover → PostCard","Idea Radar → PostCard","LinkedIn feed preview"].map((item) => (
                  <div key={item} className="rounded-lg bg-neutral-50 px-4 py-3 text-sm">{item}</div>
                ))}
              </div>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}

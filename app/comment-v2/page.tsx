"use client";

import { useState } from "react";

type Result = {
  comment_text: string;
  why_it_works?: string;
  rank_score?: number;
  opportunity?: { type?: string; target?: string; idea?: string };
};

type V2Response = {
  version?: string;
  noStrongOpportunity?: boolean;
  message?: string;
  analysis?: {
    postType?: string;
    coreMessage?: string;
    emotionalTone?: string;
    authorIntent?: string;
    keyClaims?: string[];
    interestingTensions?: string[];
    questionsLeftOpen?: string[];
  };
  opportunities?: Array<{ type?: string; target?: string; idea?: string }>;
  comments?: Result[];
  requestId?: string;
};

const intents = [
  ["extend", "Add something useful"],
  ["question", "Ask a useful question"],
  ["counterpoint", "Offer a different view"],
  ["practical-implication", "Make it practical"],
  ["connection", "Connect it to another idea"],
  ["empathy", "Respond to the human side"],
] as const;

const styles = ["Natural", "Thoughtful", "Sharp", "Warm", "Bold", "Witty"] as const;
const lengths = ["Quick", "Standard", "Thoughtful"] as const;

function label(value?: string) {
  return (value || "").replace(/-/g, " ").replace(/\b\w/g, c => c.toUpperCase());
}

export default function CommentV2Page() {
  const [post, setPost] = useState("");
  const [imageDataUrl, setImageDataUrl] = useState("");
  const [imageName, setImageName] = useState("");
  const [intent, setIntent] = useState("extend");
  const [style, setStyle] = useState("Natural");
  const [length, setLength] = useState("Standard");
  const [voice, setVoice] = useState("");
  const [useVoice, setUseVoice] = useState(false);
  const [result, setResult] = useState<V2Response | null>(null);
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState<number | null>(null);
  const [error, setError] = useState("");

  function readImage(file: File) {
    if (!file.type.startsWith("image/")) {
      setError("Please paste or choose an image file.");
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setError("That image is too large. Please use an image under 8 MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const value = typeof reader.result === "string" ? reader.result : "";
      setImageDataUrl(value);
      setImageName(file.name || "Pasted image");
      setError("");
    };
    reader.onerror = () => setError("Could not read that image. Please try again.");
    reader.readAsDataURL(file);
  }

  function handlePaste(event: React.ClipboardEvent<HTMLTextAreaElement>) {
    const image = Array.from(event.clipboardData.items).find(item => item.type.startsWith("image/"));
    if (image) {
      event.preventDefault();
      const file = image.getAsFile();
      if (file) readImage(file);
    }
  }

  async function generate() {
    setError("");
    setResult(null);
    if (!post.trim() && !imageDataUrl) {
      setError("Paste the LinkedIn post, a public link, or an image containing the post.");
      return;
    }

    setLoading(true);
    try {
      const response = await fetch("/api/commentcraft-ai-v2", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          post: post.trim(),
          platform: "linkedin",
          position: intent,
          style,
          length,
          voice: useVoice ? voice.trim() : "",
          imageDataUrl: imageDataUrl || undefined,
        }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "V2 generation failed.");
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "V2 generation failed.");
    } finally {
      setLoading(false);
    }
  }

  async function copy(text: string, index: number) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(index);
      window.setTimeout(() => setCopied(null), 1200);
    } catch {
      setError("Copy failed. Your browser may have blocked clipboard access.");
    }
  }

  return (
    <main className="min-h-screen bg-[#f7f6f2] text-neutral-950">
      <div className="mx-auto max-w-6xl px-4 pb-16 sm:px-6 lg:px-8">
        <header className="border-b border-neutral-300/80 py-8">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-[.22em] text-neutral-500">Ninety6 AI · Experimental</div>
              <h1 className="mt-1 font-serif text-3xl font-semibold tracking-[-.04em]">COMMENT INTELLIGENCE V2</h1>
              <p className="mt-2 text-sm text-neutral-500">Understand the post first. Find a real reason to respond. Then write.</p>
            </div>
            <div className="rounded-full border border-amber-300 bg-amber-50 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[.12em] text-amber-700">V2 · Test</div>
          </div>
        </header>

        <section className="grid gap-8 py-10 lg:grid-cols-[1.05fr_.95fr]">
          <div>
            <div className="mb-4">
              <div className="text-[10px] font-semibold uppercase tracking-[.16em] text-neutral-400">1 · Source</div>
              <h2 className="mt-1 font-serif text-3xl tracking-[-.04em]">Paste the LinkedIn post</h2>
            </div>
            <textarea
              value={post}
              onChange={e => setPost(e.target.value)}
              onPaste={handlePaste}
              placeholder="Paste the full post, a LinkedIn URL, or paste an image here…"
              className="min-h-[300px] w-full resize-y border border-neutral-200 bg-white p-5 text-sm leading-6 outline-none focus:border-neutral-900"
            />

            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-neutral-500">
              <label className="cursor-pointer border border-neutral-300 bg-white px-3 py-2 font-semibold hover:border-neutral-900">
                Add image
                <input type="file" accept="image/*" className="hidden" onChange={e => { const file = e.target.files?.[0]; if (file) readImage(file); e.currentTarget.value = ""; }} />
              </label>
              <span>or paste an image directly into the box</span>
            </div>

            {imageDataUrl && (
              <div className="mt-3 border border-neutral-200 bg-white p-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <img src={imageDataUrl} alt="Attached post" className="h-20 w-20 object-cover" />
                    <div>
                      <div className="text-xs font-semibold text-neutral-800">Image attached</div>
                      <div className="mt-1 text-[11px] text-neutral-500">{imageName || "Pasted image"} · V2 will read the text from it.</div>
                    </div>
                  </div>
                  <button type="button" onClick={() => { setImageDataUrl(""); setImageName(""); }} className="text-xs font-semibold text-neutral-500 hover:text-neutral-900">Remove</button>
                </div>
              </div>
            )}

            <div className="mt-5 border border-neutral-200 bg-white p-5">
              <div className="text-[10px] font-semibold uppercase tracking-[.16em] text-neutral-400">2 · Response intent</div>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {intents.map(([value, text]) => (
                  <button key={value} type="button" onClick={() => setIntent(value)}
                    className={intent === value ? "border border-neutral-900 bg-neutral-900 px-3 py-3 text-left text-xs font-semibold text-white" : "border border-neutral-200 bg-white px-3 py-3 text-left text-xs text-neutral-600 hover:border-neutral-900"}>
                    {text}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <div className="mb-4">
              <div className="text-[10px] font-semibold uppercase tracking-[.16em] text-neutral-400">3 · Writing controls</div>
              <h2 className="mt-1 font-serif text-3xl tracking-[-.04em]">Shape the voice</h2>
            </div>

            <Control title="Style">
              <div className="flex flex-wrap gap-2">
                {styles.map(item => <Chip key={item} active={style === item} onClick={() => setStyle(item)}>{item}</Chip>)}
              </div>
            </Control>

            <Control title="Length">
              <div className="flex flex-wrap gap-2">
                {lengths.map(item => <Chip key={item} active={length === item} onClick={() => setLength(item)}>{item}</Chip>)}
              </div>
            </Control>

            <Control title="Optional voice">
              <label className="flex items-center gap-2 text-xs text-neutral-700">
                <input type="checkbox" checked={useVoice} onChange={e => setUseVoice(e.target.checked)} />
                Use my writing voice
              </label>
              {useVoice && (
                <textarea value={voice} onChange={e => setVoice(e.target.value)}
                  placeholder="Paste 2–3 examples of comments you would actually write. V2 will not invent personal experience."
                  className="mt-3 min-h-28 w-full border border-neutral-200 bg-neutral-50 p-3 text-xs leading-5 outline-none focus:border-neutral-900" />
              )}
            </Control>

            <button type="button" disabled={loading} onClick={() => void generate()}
              className="mt-2 w-full bg-neutral-900 px-5 py-4 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">
              {loading ? "Analyzing post and finding response opportunities…" : "Generate with Comment Intelligence V2"}
            </button>

            {error && <div className="mt-4 border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>}
          </div>
        </section>

        {result && (
          <section className="border-t border-neutral-300 pt-10">
            <div className="grid gap-8 lg:grid-cols-[.8fr_1.2fr]">
              <aside className="space-y-4">
                <Panel title="Post intelligence">
                  <div className="text-xs font-semibold uppercase tracking-[.12em] text-neutral-400">{label(result.analysis?.postType)}</div>
                  <p className="mt-3 text-sm leading-6 text-neutral-700">{result.analysis?.coreMessage || "No core message returned."}</p>
                  <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
                    <div><span className="text-neutral-400">Tone</span><div className="mt-1 font-medium">{result.analysis?.emotionalTone || "—"}</div></div>
                    <div><span className="text-neutral-400">Intent</span><div className="mt-1 font-medium">{result.analysis?.authorIntent || "—"}</div></div>
                  </div>
                </Panel>

                <Panel title="Why respond?">
                  {result.opportunities?.length ? (
                    <div className="space-y-3">{result.opportunities.map((item, i) => (
                      <div key={i} className="border-l-2 border-neutral-300 pl-3">
                        <div className="text-[10px] font-semibold uppercase tracking-[.12em] text-neutral-400">{label(item.type)}</div>
                        <p className="mt-1 text-xs leading-5 text-neutral-700">{item.idea}</p>
                      </div>
                    ))}</div>
                  ) : <p className="text-sm text-neutral-500">{result.message || "No strong response opportunity found."}</p>}
                </Panel>
              </aside>

              <div>
                <div className="mb-4 flex items-end justify-between">
                  <div>
                    <div className="text-[10px] font-semibold uppercase tracking-[.16em] text-neutral-400">4 · Human review</div>
                    <h2 className="mt-1 font-serif text-3xl">Best responses</h2>
                  </div>
                  <span className="text-xs text-neutral-500">{result.comments?.length || 0} options</span>
                </div>

                {result.noStrongOpportunity ? (
                  <div className="border border-neutral-200 bg-white p-8">
                    <div className="text-sm font-semibold">No strong comment opportunity.</div>
                    <p className="mt-2 text-sm leading-6 text-neutral-500">{result.message || "V2 chose not to manufacture a response for this post."}</p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {(result.comments || []).map((item, index) => (
                      <article key={index} className="border border-neutral-200 bg-white p-6">
                        <div className="flex items-center justify-between gap-4">
                          <div className="text-[10px] font-semibold uppercase tracking-[.14em] text-neutral-400">Option {index + 1}</div>
                          {item.opportunity?.type && <div className="text-[10px] font-semibold uppercase tracking-[.12em] text-neutral-400">{label(item.opportunity.type)}</div>}
                        </div>
                        <p className="mt-4 whitespace-pre-wrap text-[15px] leading-7 text-neutral-800">{item.comment_text}</p>
                        {item.why_it_works && <div className="mt-5 border-t border-neutral-100 pt-4"><div className="text-[10px] font-semibold uppercase tracking-[.12em] text-neutral-400">Why this works</div><p className="mt-1 text-xs leading-5 text-neutral-600">{item.why_it_works}</p></div>}
                        <button type="button" onClick={() => void copy(item.comment_text, index)}
                          className="mt-5 border border-neutral-300 px-4 py-2 text-xs font-semibold hover:border-neutral-900">
                          {copied === index ? "Copied" : "Copy comment"}
                        </button>
                      </article>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </section>
        )}
      </div>
    </main>
  );
}

function Control({ title, children }: { title: string; children: React.ReactNode }) {
  return <div className="mb-4 border border-neutral-200 bg-white p-5"><div className="mb-3 text-[10px] font-semibold uppercase tracking-[.16em] text-neutral-400">{title}</div>{children}</div>;
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return <button type="button" onClick={onClick} className={active ? "rounded-full bg-neutral-900 px-3.5 py-2 text-xs font-semibold text-white" : "rounded-full border border-neutral-300 bg-white px-3.5 py-2 text-xs text-neutral-600 hover:border-neutral-900"}>{children}</button>;
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return <div className="border border-neutral-200 bg-white p-5"><div className="mb-3 text-[10px] font-semibold uppercase tracking-[.16em] text-neutral-400">{title}</div>{children}</div>;
}

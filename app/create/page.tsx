"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { sendToPostCard } from "@/lib/postcard/handoff";
import { sendToCarouselStudio } from "@/lib/postcard/handoff";
import FormatRecommendation from "@/app/ui/format-recommendation";

const MAX_DRAFT_LENGTH = 12000;

type Profile = { name: string; headline: string; photo: string | null };

function openingPreview(text: string, max = 210) {
  const firstLines = text.split("\n").slice(0, 3).join("\n");
  if (firstLines.length <= max) return firstLines;
  return firstLines.slice(0, max).replace(/\s+\S*$/, "").trimEnd();
}

export default function CreatePostPage() {
  const router = useRouter();
  const [draft, setDraft] = useState("");
  const [post, setPost] = useState("");
  const [profile, setProfile] = useState<Profile>({ name: "Your name", headline: "LinkedIn member", photo: null });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [previewExpanded, setPreviewExpanded] = useState(false);
  const [copied, setCopied] = useState(false);

  async function analyzeAndFormat() {
    const source = draft.trim();
    if (!source) {
      setError("Write your idea or draft first.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    setCopied(false);
    setPost("");
    try {
      const response = await fetch("/api/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "manualInstruction", instructions: source, reduceLength: false }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || typeof data?.post !== "string" || !data.post.trim()) {
        throw new Error(data?.error || "PostCraft could not format this LinkedIn post.");
      }
      setPost(data.post.trim());
      setNotice(typeof data.notice === "string" ? data.notice : "");
      setPreviewExpanded(false);
      void loadProfile();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "PostCraft could not format this LinkedIn post.");
    } finally {
      setBusy(false);
    }
  }

  async function loadProfile() {
    try {
      const response = await fetch("/api/postcard/profile", { cache: "no-store" });
      const data = await response.json();
      if (response.ok && data?.profile) {
        setProfile({
          name: data.profile.name || "Your name",
          headline: data.profile.headline || data.profile.handle || "LinkedIn member",
          photo: typeof data.profile.photo === "string" ? data.profile.photo : null,
        });
      }
    } catch { /* The preview has a clear fallback if profile details are unavailable. */ }
  }

  function continueToPostCard() {
    if (!post.trim()) return;
    router.push(sendToPostCard({
      headline: "Your LinkedIn post",
      linkedinPost: post.trim(),
      source: "Your own draft",
      origin: "create",
    }));
  }

  function continueToCarousel() {
    if (!post.trim()) return;
    router.push(sendToCarouselStudio({ headline: "Your LinkedIn post", sourceTitle: "Your LinkedIn post", body: draft.trim(), sourceSummary: draft.trim(), linkedinPost: post.trim(), source: "Your own draft", origin: "create", autoBuildCarousel: true, carouselFormat: "explainer", carouselTemplate: "editorial" }));
  }

  function openVisualExplainer() {
    if (!post.trim()) return;
    const topic = `${draft.trim()} ${post.trim()}`.slice(0, 1200);
    router.push(`/visual-explainer?topic=${encodeURIComponent(topic)}&source=Write&auto=1`);
  }

  async function copyPost() {
    try {
      await navigator.clipboard.writeText(post.trim());
      setCopied(true);
      setError("");
    } catch {
      setError("Could not copy automatically. Select the post text and copy it.");
    }
  }

  const opening = openingPreview(post);
  const isTruncated = Boolean(post) && opening !== post;

  return (
    <main className="min-h-screen bg-[#f3f2ef] px-4 py-5 text-[#1f2328] dark:bg-neutral-950 dark:text-neutral-100 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-6xl">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[#dedbd3] pb-4 dark:border-white/10">
          <div className="flex items-center gap-3">
            <Link href="/" className="text-lg font-bold tracking-tight">POSTCRAFT</Link>
            <span className="hidden text-[#b4afa4] sm:inline">/</span>
            <span className="hidden text-sm text-neutral-500 sm:inline">LinkedIn post writer</span>
          </div>
          <nav className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-neutral-500" aria-label="Main navigation">
            <Link href="/">Discover</Link>
            <Link href="/ideas-v2">Idea Radar V2</Link>
            <span className="font-semibold text-[#24251f] dark:text-white">Write</span>
            <Link href="/postcard-v2">PostCard</Link>
            <Link href="/workspace">Workspace</Link>
          </nav>
        </header>

        <section className="mx-auto max-w-3xl py-8 sm:py-10">
          <p className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-[#6a6a63]">Write for LinkedIn</p>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Start with your own words.</h1>
          <p className="mt-3 max-w-2xl text-base leading-7 text-neutral-600 dark:text-neutral-400">
            Share the idea in your voice. PostCraft will improve clarity and structure while keeping your meaning, facts, and perspective intact.
          </p>
        </section>

        {error && <div role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>}
        {notice && <div role="status" className="mb-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">{notice}</div>}

        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.94fr)]">
          <section className="rounded-2xl border border-[#dedbd3] bg-white p-5 shadow-sm dark:border-white/10 dark:bg-neutral-900 sm:p-6">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-semibold">Your draft</h2>
                <p className="mt-1 text-sm text-neutral-500">Write freely. A rough draft is enough to begin.</p>
              </div>
              <span className="rounded-full bg-[#f3f2ef] px-3 py-1 text-xs font-medium text-neutral-600 dark:bg-white/5 dark:text-neutral-300">{draft.length.toLocaleString()} / {MAX_DRAFT_LENGTH.toLocaleString()}</span>
            </div>
            <label htmlFor="linkedin-source-draft" className="sr-only">Write your LinkedIn post in your own words</label>
            <textarea
              id="linkedin-source-draft"
              value={draft}
              onChange={event => setDraft(event.target.value)}
              maxLength={MAX_DRAFT_LENGTH}
              rows={17}
              placeholder="What happened? What did you learn or notice? Why might it matter to your professional community?\n\nWrite it the way you would explain it to a colleague."
              className="mt-5 min-h-[360px] w-full resize-y rounded-xl border border-[#e3e1dc] bg-[#fcfbf9] px-4 py-4 text-[15px] leading-7 outline-none focus:border-[#77766d] focus:ring-2 focus:ring-[#77766d]/15 dark:border-white/15 dark:bg-neutral-950 dark:placeholder:text-neutral-600"
            />
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <p className="max-w-md text-xs leading-5 text-neutral-500">PostCraft won’t add personal experiences, statistics, or claims you didn’t provide.</p>
              <button type="button" onClick={analyzeAndFormat} disabled={busy || !draft.trim()} className="inline-flex min-w-48 items-center justify-center gap-2 rounded-full bg-[#175c49] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#124737] disabled:cursor-not-allowed disabled:opacity-50">
                {busy ? <><span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" /> Formatting your post…</> : <>Analyze &amp; format <span aria-hidden="true">→</span></>}
              </button>
            </div>
          </section>

          <section aria-labelledby="linkedin-preview-title" className="rounded-2xl border border-[#dedbd3] bg-[#e9e8e4] p-4 dark:border-white/10 dark:bg-neutral-900 sm:p-5">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.15em] text-neutral-500">Preview</p>
                <h2 id="linkedin-preview-title" className="mt-1 text-lg font-semibold">LinkedIn feed</h2>
              </div>
              <span className="rounded-full border border-[#d7d5ce] bg-white px-2.5 py-1 text-[10px] font-semibold text-neutral-600 dark:border-white/10 dark:bg-neutral-950 dark:text-neutral-300">Post preview</span>
            </div>
            <article aria-label="LinkedIn post preview" className="mx-auto max-w-[600px] rounded-xl border border-[#e4e4e4] bg-white text-neutral-900 shadow-sm">
              <div className="flex items-start gap-3 p-4 pb-3">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#e8e0d1] text-lg font-semibold text-[#69583e]">
                  {profile.photo ? <img src={profile.photo} alt="" className="h-full w-full object-cover" /> : (profile.name.trim()[0] || "Y").toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{profile.name}</p>
                  <p className="truncate text-xs text-neutral-500">{profile.headline}</p>
                  <p className="mt-0.5 text-[11px] text-neutral-500">Just now · <span aria-label="Visible to anyone">🌐</span></p>
                </div>
                <span aria-hidden="true" className="text-xl leading-none text-neutral-500">···</span>
              </div>
              <div className="px-4 pb-4">
                <p className="whitespace-pre-wrap break-words text-sm leading-[1.55] text-neutral-900">{post ? (previewExpanded ? post : opening) : <span className="text-neutral-400">Your formatted LinkedIn post will appear here.</span>}</p>
                {isTruncated && <button type="button" onClick={() => setPreviewExpanded(value => !value)} className="mt-1 text-sm font-medium text-neutral-500 hover:text-[#175c49]">{previewExpanded ? "see less" : "…see more"}</button>}
              </div>
              <div className="flex items-center justify-between border-t border-[#efefef] px-4 py-3 text-xs text-neutral-500"><span>Like</span><span>Comment</span><span>Repost</span><span>Send</span></div>
            </article>
            {post && (
              <>
                <div className="mt-3 flex items-center justify-between text-xs text-neutral-500"><span>{post.trim().split(/\s+/).length} words</span><span>{post.length} / 3,000 characters</span></div>
                <label htmlFor="linkedin-formatted-post" className="mt-5 block text-sm font-semibold">Formatted post <span className="font-normal text-neutral-500">(editable)</span></label>
                <textarea id="linkedin-formatted-post" value={post} onChange={event => setPost(event.target.value)} rows={9} maxLength={3000} className="mt-2 w-full resize-y rounded-xl border border-[#dedbd3] bg-white px-4 py-3 text-[14px] leading-6 text-neutral-900 outline-none focus:border-[#77766d] focus:ring-2 focus:ring-[#77766d]/15" />
                <div className="mt-4 flex flex-wrap justify-end gap-2">
                  <button type="button" onClick={copyPost} className="rounded-full border border-[#c8c6c0] bg-white px-4 py-2.5 text-sm font-semibold text-neutral-800 hover:bg-neutral-50">{copied ? "Copied" : "Copy post"}</button>
                  <button type="button" onClick={continueToPostCard} className="rounded-full bg-[#175c49] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#124737]">Continue to PostCard →</button>
                  <button type="button" onClick={continueToCarousel} className="rounded-full border border-[#175c49] px-5 py-2.5 text-sm font-semibold text-[#175c49]">Create carousel →</button>
                  <button type="button" onClick={openVisualExplainer} className="rounded-full border border-neutral-300 px-5 py-2.5 text-sm font-semibold text-neutral-800">Visual Explainer →</button>
                </div>
                <FormatRecommendation title="Your LinkedIn post" source="Write" summary={draft.trim() || post} />
              </>
            )}
          </section>
        </div>
        <p className="py-7 text-center text-xs text-neutral-400">Your perspective, clearly told. Always review before posting.</p>
      </div>
    </main>
  );
}

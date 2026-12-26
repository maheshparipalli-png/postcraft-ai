"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { carouselAccentColors, carouselFormats, carouselTemplates } from "@/lib/postcard/carousel-templates";
import { carouselLayoutIssues } from "@/lib/postcard/carousel-layout";
import { carouselSlideSvg, renderCarouselPdf } from "@/lib/postcard/carousel-pdf";
import { isSavedDraft, normalizeHandoff, publicationIssues, type CarouselFormat, type CarouselSlide, type CarouselTemplate, type ComposerDraft } from "@/lib/postcard/composer";
import { consumePostCardHandoff, readPostCardHandoff } from "@/lib/postcard/handoff";
import { findEquivalentDraft, readDrafts, storeDraft } from "@/lib/postcard/draft-store";
import { validRevision, validateAccountDraft } from "@/lib/postcard/account-drafts";
import { downloadBlob } from "@/lib/postcard/png";
import { hasEditorialPlaceholder, isCopiedSourceText } from "@/lib/postcard/publication-quality";

const button = "rounded-full border border-neutral-300 px-4 py-2.5 text-sm font-semibold hover:border-neutral-900 disabled:cursor-not-allowed disabled:opacity-50";
const primary = "rounded-full bg-[#175c49] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#124737] disabled:cursor-not-allowed disabled:opacity-50";
const input = "w-full rounded-lg border border-neutral-200 bg-white px-3 py-2.5 text-sm leading-6 outline-none focus:border-[#175c49] focus:ring-2 focus:ring-[#175c49]/15";
const panel = "rounded-2xl border border-[#e1dfd6] bg-white p-5 sm:p-6";
type Tab = "create" | "templates" | "drafts";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block space-y-1.5"><span className="block text-xs font-semibold text-neutral-700">{label}</span>{children}</label>;
}

function withDeadline<T>(promise: Promise<T>, milliseconds: number, message: string) {
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([promise, new Promise<T>((_, reject) => { timer = setTimeout(() => reject(new Error(message)), milliseconds); })]).finally(() => clearTimeout(timer!));
}

export default function CarouselStudio({ importId, draftId, autoBuild = false }: { importId: string; draftId: string; autoBuild?: boolean }) {
  const router = useRouter();
  const [userId, setUserId] = useState("");
  const [tab, setTab] = useState<Tab>("create");
  const [draft, setDraft] = useState<ComposerDraft | null>(null);
  const [title, setTitle] = useState("");
  const [commentary, setCommentary] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [format, setFormat] = useState<CarouselFormat>("explainer");
  const [template, setTemplate] = useState<CarouselTemplate>("editorial");
  const [accentColor, setAccentColor] = useState(carouselAccentColors[0]);
  const [previewIndex, setPreviewIndex] = useState(0);
  const swipeStart = useRef<{ x: number; y: number } | null>(null);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [localDrafts, setLocalDrafts] = useState<ComposerDraft[]>([]);
  const [accountDrafts, setAccountDrafts] = useState<{ id: string; title: string; revision: number; updatedAt: string }[]>([]);
  const autoBuildStarted = useRef(false);

  useEffect(() => {
    let active = true;
    async function initialize() {
      try {
        const auth = await withDeadline(createClient().auth.getUser(), 12000, "Sign-in check took too long. Reload Carousel Studio and try again.");
        const user = auth.data.user;
        if (!user) throw new Error("Sign in to use Carousel Studio.");
        if (!active) return;
        setUserId(user.id);
        const saved = readDrafts(user.id).filter(row => row.carousel?.enabled);
        setLocalDrafts(saved);
        try { setFavorites(JSON.parse(localStorage.getItem("postcraft-carousel-favorites:" + user.id) || "[]").filter((id: unknown) => typeof id === "string")); } catch { setFavorites([]); }
        void fetch("/api/postcard-v2/drafts?type=carousel", { cache: "no-store", signal: AbortSignal.timeout(10000) }).then(async res => res.ok ? res.json() : null).then(remote => {
          if (active && Array.isArray(remote?.drafts)) setAccountDrafts(remote.drafts.map((row: { id: string; title: string; revision: number; updatedAt: string }) => ({ id: row.id, title: row.title, revision: row.revision, updatedAt: row.updatedAt })));
        }).catch(() => {});
        if (draftId) {
          const local = saved.find(row => row.id === draftId);
          if (local) openDraft(local);
          else {
            const remoteDraft = await fetch("/api/postcard-v2/drafts?id=" + encodeURIComponent(draftId), { cache: "no-store", signal: AbortSignal.timeout(12000) }).then(async res => res.ok ? res.json() : null).catch(() => null);
            if (remoteDraft?.draft && isSavedDraft(remoteDraft.draft) && validRevision(remoteDraft.revision)) openDraft({ ...remoteDraft.draft, accountRevision: remoteDraft.revision });
            else setMessage("That carousel draft is not available in this browser or your account.");
          }
        } else if (importId) {
          const incoming = readPostCardHandoff(importId);
          if (incoming && isSavedDraft(incoming)) {
            const equivalent = findEquivalentDraft(saved, incoming);
            openDraft(equivalent || incoming);
            if (equivalent) {
              autoBuildStarted.current = true;
              setMessage("This carousel already exists. Opening your previous work with your edits preserved.");
              router.replace("/carousels?draft=" + encodeURIComponent(equivalent.id));
            }
            consumePostCardHandoff(importId);
          } else setMessage("This imported item could not be opened. Return to its source and send it again.");
        }
      } catch (error) { if (active) setMessage(error instanceof Error ? error.message : "Could not open Carousel Studio."); }
      finally { if (active) setLoading(false); }
    }
    void initialize();
    return () => { active = false; };
  }, [importId, draftId]);

  function openDraft(value: ComposerDraft) {
    setPreviewIndex(0);
    setDraft(value);
    setTitle(value.title);
    setCommentary(value.origin === "carousel-ideas" ? value.sources[0]?.summary || value.commentary : value.commentary || value.sources[0]?.summary || "");
    setSourceUrl(value.sources.find(source => source.url)?.url || "");
    setFormat(value.carousel?.format || "explainer");
    setTemplate(value.carousel?.template || "editorial");
    setAccentColor(value.carousel?.accentColor || carouselAccentColors[0]);
    setTab("create");
  }

  function saveLocal(value: ComposerDraft) {
    if (!userId) return value;
    const saved = storeDraft(userId, value);
    setLocalDrafts(readDrafts(userId).filter(row => row.carousel?.enabled));
    return saved;
  }

  function updateDraft(update: (current: ComposerDraft) => ComposerDraft) {
    if (!draft || draft.status === "published") return;
    const next = update(draft);
    setDraft(saveLocal(next));
    setMessage("Edits saved to this browser.");
  }

  async function buildCarousel() {
    if (commentary.trim().length < 40 || busy) return;
    setBusy("generate"); setMessage("Building the slide outline from your source…");
    try {
      const base = draft || normalizeHandoff({ origin: sourceUrl ? "carousel-studio" : "create", headline: title || "LinkedIn carousel", sourceTitle: title, sourceUrl, linkedinPost: commentary, sourceSummary: commentary, angle: "" }, crypto.randomUUID());
      if (!base) throw new Error("Add a title and enough source content first.");
      if (autoBuild && base.sources.length > 0) {
        const editorialEvidence = commentary
          .replace(/<[^>]*>/g, " ").replace(/https?:\/\/\S+/gi, " ").replace(/#[\p{L}\p{N}_-]+/gu, " ")
          .toLowerCase().split(base.sources[0].title.trim().toLowerCase()).join(" ")
          .replace(/\s+/g, " ").trim();
        const evidenceWords = editorialEvidence.split(/\s+/).filter(word => word.replace(/[^\p{L}\p{N}]/gu, "").length > 2);
        const evidenceSentences = editorialEvidence.split(/[.!?]+/).filter(sentence => sentence.trim().length > 20);
        if (evidenceWords.length < 40 || evidenceSentences.length < 2) {
          throw new Error("This discovery only includes a headline or short excerpt, which cannot support a factual multi-slide carousel. Add more detail from the original article, then generate the outline again.");
        }
      }
      // A publisher article is source material, not publication commentary.
      // Generate a distinct caption for raw imports and new/pasted ideas, but
      // retain a reviewed Discover/Idea Radar/Write post when supplied.
      const generateCaption = !draft || base.origin === "carousel-ideas" || base.origin === "carousel-studio" || !base.commentary.trim() ||
        commentary !== base.commentary || hasEditorialPlaceholder(base.commentary) || base.sources.some(source => isCopiedSourceText(base.commentary, source.summary));
      const response = await fetch("/api/postcard-v2/carousel", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: title || base.title, commentary, angle: base.angle, sources: base.sources, format, template, generateCaption }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !Array.isArray(data.slides)) throw new Error(data.error || "Could not prepare the slide outline.");
      const carousel = { enabled: true, documentTitle: String(data.documentTitle || title || base.title).slice(0, 200), slides: data.slides as CarouselSlide[], format, template, accentColor };
      if (carousel.slides.length < 5 || carousel.slides.length > 8 || carousel.slides[0]?.role !== "cover" || carousel.slides.at(-1)?.role !== "takeaway") throw new Error("The generated outline was incomplete. Please try again.");
      const caption = generateCaption ? typeof data.caption === "string" ? data.caption.trim() : "" : commentary;
      if (!caption) throw new Error("The slides did not include a finished LinkedIn caption. Your original source remains available; retry generation.");
      const next = { ...base, title: title || base.title, commentary: caption, originalCommentary: generateCaption ? caption : base.originalCommentary || caption, carousel, visual: { ...base.visual, enabled: false }, status: "draft" as const, updatedAt: new Date().toISOString() };
      setDraft(saveLocal(next)); setMessage("Outline generated. Edit the slides, then review the PDF preview.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Carousel generation failed."); }
    finally { setBusy(""); }
  }

  useEffect(() => {
    if (!autoBuild || autoBuildStarted.current || loading || !draft || !["carousel-ideas", "trends", "idea-radar-v2", "create", "idea-radar", "discover"].includes(draft.origin) || commentary.trim().length < 40 || busy) return;
    autoBuildStarted.current = true;
    void buildCarousel();
  }, [autoBuild, loading, draft, commentary, busy]);

  function selectFormat(value: CarouselFormat) {
    setFormat(value);
    updateDraft(row => row.carousel ? { ...row, carousel: { ...row.carousel, format: value } } : row);
  }
  function selectTemplate(value: CarouselTemplate) {
    setTemplate(value);
    updateDraft(row => row.carousel ? { ...row, carousel: { ...row.carousel, template: value } } : row);
  }
  function setAccent(value: string) {
    setAccentColor(value);
    updateDraft(row => row.carousel ? { ...row, carousel: { ...row.carousel, accentColor: value } } : row);
  }
  function editSlide(index: number, changes: Partial<CarouselSlide>) {
    updateDraft(row => row.carousel ? { ...row, carousel: { ...row.carousel, slides: row.carousel.slides.map((slide, i) => i === index ? { ...slide, ...changes } : slide) } } : row);
  }
  async function generateIllustration(index: number) {
    const slide = draft?.carousel?.slides[index];
    if (!slide || busy || slide.imageUrl) return;
    setBusy("art-" + index); setMessage("Creating illustrative artwork for this slide…");
    try {
      const response = await fetch("/api/postcard-v2/carousel/illustration", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: slide.title, body: slide.body }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || typeof data.image?.url !== "string") throw new Error(data.error || "Could not generate illustration.");
      editSlide(index, { imageUrl: data.image.url, imageAltText: String(data.image.altText || "Illustrative editorial artwork").slice(0, 300), illustrationReviewed: false });
      setMessage("Illustration added. Review it in the preview and confirm it is clearly illustrative and not misleading.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not generate illustration."); }
    finally { setBusy(""); }
  }
  function moveSlide(index: number, direction: -1 | 1) {
    updateDraft(row => {
      if (!row.carousel) return row;
      const target = index + direction;
      if (index <= 0 || index >= row.carousel.slides.length - 1 || target <= 0 || target >= row.carousel.slides.length - 1) return row;
      const slides = [...row.carousel.slides]; [slides[index], slides[target]] = [slides[target], slides[index]];
      return { ...row, carousel: { ...row.carousel, slides } };
    });
  }
  function toggleFavorite(id: string) {
    const next = favorites.includes(id) ? favorites.filter(item => item !== id) : [...favorites, id];
    setFavorites(next);
    localStorage.setItem("postcraft-carousel-favorites:" + userId, JSON.stringify(next));
  }
  async function saveToAccount() {
    if (!draft || !draft.carousel || busy) return;
    setBusy("account");
    try {
      const value = validateAccountDraft(draft);
      if (!value) throw new Error("This draft needs a valid title and complete slide text before it can be saved.");
      const response = await fetch("/api/postcard-v2/drafts", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ draft: value, expectedRevision: draft.accountRevision || 0 }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !validRevision(data.revision)) throw new Error(data.error || "Could not save this account draft.");
      const saved = { ...draft, accountRevision: data.revision };
      setDraft(saved); saveLocal(saved);
      const remote = await fetch("/api/postcard-v2/drafts?type=carousel", { cache: "no-store" }).then(async res => res.ok ? res.json() : null).catch(() => null);
      if (Array.isArray(remote?.drafts)) setAccountDrafts(remote.drafts.map((row: { id: string; title: string; revision: number; updatedAt: string }) => ({ id: row.id, title: row.title, revision: row.revision, updatedAt: row.updatedAt })));
      setMessage("Carousel draft saved to your PostCraft account.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not save account draft."); }
    finally { setBusy(""); }
  }
  async function openAccountDraft(id: string) {
    setBusy("open");
    try {
      const response = await fetch("/api/postcard-v2/drafts?id=" + encodeURIComponent(id), { cache: "no-store" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !isSavedDraft(data.draft) || !validRevision(data.revision)) throw new Error(data.error || "Could not open the account draft.");
      const value = { ...data.draft, accountRevision: data.revision };
      setDraft(saveLocal(value)); openDraft(value); setMessage("Account draft opened.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not open account draft."); }
    finally { setBusy(""); }
  }
  async function downloadPdf() {
    if (!draft?.carousel?.enabled || busy || fitIssues.length) return;
    setBusy("pdf");
    try {
      const blob = await renderCarouselPdf(draft.carousel);
      if (blob.size > 20 * 1024 * 1024) throw new Error("PDF is over 20 MB. Simplify the artwork or text and retry.");
      const filename = draft.carousel.documentTitle.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 70) || "linkedin-carousel";
      downloadBlob(blob, filename + ".pdf"); setMessage("LinkedIn document PDF downloaded.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not export the PDF."); }
    finally { setBusy(""); }
  }
  function openPublisher() {
    if (!draft?.carousel?.enabled) { setMessage("Generate the slide outline before opening the LinkedIn review."); return; }
    if (fitIssues.length) return;
    saveLocal(draft);
    router.push("/postcard-v2?draft=" + encodeURIComponent(draft.id));
  }

  const currentCarousel = draft?.carousel?.enabled ? { ...draft.carousel, format, template, accentColor } : null;
  const previewSlides = useMemo(() => currentCarousel?.slides.map((slide, index) => ({ slide, svg: carouselSlideSvg(slide, index, currentCarousel.slides.length, { template, accentColor }) })) || [], [currentCarousel, template, accentColor]);
  const fitIssues = currentCarousel ? carouselLayoutIssues(currentCarousel) : [];
  const qualityIssues = draft ? publicationIssues(draft, false).filter(message => !fitIssues.some(issue => issue.message === message)) : [];
  const activeIndex = Math.min(previewIndex, Math.max(0, previewSlides.length - 1));
  const activeSlide = previewSlides[activeIndex];
  function goToSlide(index: number) {
    setPreviewIndex(Math.max(0, Math.min(index, previewSlides.length - 1)));
  }
  const filteredAccountDrafts = accountDrafts.filter(row => !localDrafts.some(local => local.id === row.id));

  return <main className="min-h-screen bg-[#f5f4ee] text-neutral-900"><div className="mx-auto max-w-7xl px-4 pb-16 sm:px-8 lg:px-10">
    <header className="border-b border-[#dad8ce] py-7"><p className="text-[10px] font-semibold uppercase tracking-[.23em] text-[#175c49]">PostCraft / LinkedIn documents</p><div className="mt-1 flex flex-wrap items-end justify-between gap-4"><div><h1 className="font-serif text-4xl tracking-tight sm:text-5xl">Carousel Studio</h1><p className="mt-3 max-w-2xl text-sm leading-6 text-neutral-600">Turn source material or your own ideas into an editable, swipeable LinkedIn document.</p></div><div role="tablist" aria-label="Carousel Studio" className="flex gap-1 rounded-full border border-neutral-200 bg-white p-1">{(["create", "templates", "drafts"] as const).map(id => <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={"rounded-full px-4 py-2 text-xs font-semibold capitalize " + (tab === id ? "bg-neutral-900 text-white" : "text-neutral-600 hover:bg-neutral-100")}>{id === "create" ? "Create" : id === "templates" ? "Templates" : "My drafts"}</button>)}</div></div></header>
    {message && <p role="status" className="mt-4 rounded-xl border border-neutral-200 bg-white px-4 py-3 text-sm text-neutral-700">{message}</p>}
    {loading && (Boolean(importId || draftId) || tab === "drafts") ? <p className="py-16 text-sm text-neutral-500">Opening Carousel Studio…</p> : tab === "templates" ? <section className="py-8"><div className="max-w-2xl"><p className="text-[10px] font-semibold uppercase tracking-[.18em] text-[#175c49]">Template library</p><h2 className="mt-2 font-serif text-3xl">Choose a visual system</h2><p className="mt-2 text-sm leading-6 text-neutral-600">Formats control the story structure. Templates control the visual treatment. Save favorites for quick access; brand color is applied to the selected template.</p></div><div className="mt-6 grid gap-4 md:grid-cols-3">{carouselTemplates.map(item => <article key={item.id} className="overflow-hidden rounded-2xl border border-neutral-200 bg-white"><div className="grid h-32 grid-cols-3">{item.swatches.map(color => <div key={color} style={{ backgroundColor: color }} />)}</div><div className="p-5"><div className="flex items-center justify-between gap-2"><h3 className="font-serif text-xl">{item.title}</h3><button type="button" onClick={() => toggleFavorite(item.id)} aria-pressed={favorites.includes(item.id)} aria-label={(favorites.includes(item.id) ? "Remove " : "Save ") + item.title + " favorite"} className="rounded-full border border-neutral-200 px-3 py-1.5 text-xs">{favorites.includes(item.id) ? "★ Saved" : "☆ Save"}</button></div><p className="mt-2 text-sm leading-5 text-neutral-600">{item.summary}</p><p className="mt-3 text-xs text-neutral-500">Good for: {item.suitable}</p><button type="button" onClick={() => { selectTemplate(item.id); setTab("create"); setMessage(item.title + " selected."); }} className="mt-4 text-xs font-semibold text-[#175c49] underline underline-offset-4">Use this template →</button></div></article>)}</div><section className={panel + " mt-6"}><h3 className="font-semibold">Brand accent</h3><p className="mt-1 text-xs text-neutral-500">This preference is used for new slides and saved in each draft.</p><div className="mt-3 flex flex-wrap gap-3">{carouselAccentColors.map(color => <button key={color} type="button" onClick={() => setAccent(color)} aria-label={"Set brand color " + color} aria-pressed={accentColor === color} className={"h-9 w-9 rounded-full border border-white " + (accentColor === color ? "ring-2 ring-neutral-900 ring-offset-2" : "ring-1 ring-neutral-300")} style={{ backgroundColor: color }} />)}</div></section></section> : tab === "drafts" ? <section className="py-8"><h2 className="font-serif text-3xl">Continue a carousel</h2><p className="mt-2 text-sm text-neutral-600">Browser drafts are available on this device. Save a draft to your account to continue on another device.</p><div className="mt-5 grid gap-3 md:grid-cols-2">{localDrafts.map(row => <article key={row.id} className="rounded-xl border border-neutral-200 bg-white p-5"><p className="text-[10px] font-semibold uppercase tracking-wide text-[#175c49]">{row.carousel?.format || "Carousel"} · {row.carousel?.template || "Editorial"}</p><h3 className="mt-2 font-serif text-xl">{row.title}</h3><p className="mt-2 line-clamp-2 text-sm text-neutral-600">{row.commentary}</p><button type="button" onClick={() => openDraft(row)} className="mt-4 text-xs font-semibold text-[#175c49] underline">Open draft →</button></article>)}</div>{filteredAccountDrafts.length > 0 && <><h3 className="mt-8 font-serif text-2xl">Account drafts</h3><div className="mt-4 grid gap-3 md:grid-cols-2">{filteredAccountDrafts.map(row => <article key={row.id} className="rounded-xl border border-[#d6e6dd] bg-white p-5"><h4 className="font-semibold">{row.title || "Untitled carousel"}</h4><p className="mt-1 text-xs text-neutral-500">Saved {new Date(row.updatedAt).toLocaleString()} · Version {row.revision}</p><button type="button" disabled={!!busy} onClick={() => void openAccountDraft(row.id)} className="mt-3 text-xs font-semibold text-[#175c49] underline">{busy === "open" ? "Opening…" : "Open account draft →"}</button></article>)}</div></>}{!localDrafts.length && !filteredAccountDrafts.length && <p className="mt-5 text-sm text-neutral-500">No carousel drafts yet.</p>}</section> : <div className="grid gap-6 py-7 lg:grid-cols-[minmax(0,1fr)_minmax(320px,.82fr)]">
      <div className="space-y-6"><section className={panel}><p className="text-[10px] font-semibold uppercase tracking-[.18em] text-[#175c49]">01 / Source</p><h2 className="mt-1 font-serif text-2xl">Start from content</h2><p className="mt-2 text-sm leading-6 text-neutral-600">Choose one source and make sure the text includes the facts or story you want the slides to preserve.</p>{draft?.sources[0] && <div className="mt-4 rounded-lg bg-[#f5f4ee] p-3 text-xs leading-5"><p className="font-semibold">Imported source: {draft.sources[0].title || draft.sources[0].publisher || "Source item"}</p>{draft.sources[0].summary && <p className="mt-1 line-clamp-3 text-neutral-600">{draft.sources[0].summary}</p>}{draft.sources[0].url && <a className="mt-1 inline-block break-all text-[#175c49] underline" href={draft.sources[0].url} target="_blank" rel="noreferrer">Open original source</a>}</div>}<div className="mt-4 space-y-4"><Field label="Working title"><input maxLength={500} value={title} onChange={event => setTitle(event.target.value)} placeholder="What is this carousel about?" className={input} /></Field><Field label="Source URL (optional)"><input value={sourceUrl} onChange={event => setSourceUrl(event.target.value)} placeholder="https://…" className={input} /></Field><Field label="Source text or LinkedIn draft"><textarea rows={9} maxLength={12000} value={commentary} onChange={event => setCommentary(event.target.value)} placeholder="Paste a source-grounded draft, article summary, or your own short story…" className={input + " resize-y"} /><span className="text-[11px] text-neutral-500">{commentary.length}/12,000 characters · At least 40 characters to build slides</span></Field>{draft && (draft.evidence === "limited" || draft.evidence === "unverified") && <label className="flex items-start gap-2 text-xs leading-5"><input type="checkbox" className="mt-1 accent-[#175c49]" checked={draft.evidenceReviewed === true} onChange={event => updateDraft(row => ({ ...row, evidenceReviewed: event.target.checked }))} /> I reviewed the source limitations and checked the factual claims.</label>}<div className="flex flex-wrap gap-2"><button type="button" disabled={commentary.trim().length < 40 || !!busy} onClick={() => void buildCarousel()} className={primary}>{busy === "generate" ? "Building outline…" : currentCarousel ? "Regenerate slide outline" : "Generate slide outline"}</button>{draft?.carousel?.enabled && <button type="button" onClick={() => void saveToAccount()} disabled={!!busy} className={button}>{busy === "account" ? "Saving…" : "Save to account"}</button>}</div></div></section>
        <section className={panel}><p className="text-[10px] font-semibold uppercase tracking-[.18em] text-[#175c49]">02 / Story structure</p><h2 className="mt-1 font-serif text-2xl">Choose a format</h2><p className="mt-2 text-xs text-neutral-600">Select the storytelling structure. PostCraft recommends keeping one main idea on each slide.</p><div className="mt-4 grid gap-2">{carouselFormats.map(item => <button key={item.id} type="button" onClick={() => selectFormat(item.id)} aria-pressed={format === item.id} className={"rounded-xl border p-4 text-left transition " + (format === item.id ? "border-[#175c49] bg-[#eef5f0]" : "border-neutral-200 hover:border-neutral-400")}><div className="flex items-start justify-between gap-3"><span className="font-semibold">{item.title}</span><span className="text-xs text-neutral-500">{format === item.id ? "Selected" : "Choose"}</span></div><p className="mt-1 text-xs leading-5 text-neutral-600">{item.summary}</p><p className="mt-2 text-[11px] text-[#175c49]">{item.slideMap}</p></button>)}</div></section>
        <section className={panel}><div className="flex items-start justify-between gap-4"><div><p className="text-[10px] font-semibold uppercase tracking-[.18em] text-[#175c49]">03 / Visual system</p><h2 className="mt-1 font-serif text-2xl">Choose a template</h2><p className="mt-2 text-xs text-neutral-600">Browse Templates for previews, favorites, and brand color.</p></div><button type="button" onClick={() => setTab("templates")} className="text-xs font-semibold text-[#175c49] underline underline-offset-4">Template library →</button></div><div className="mt-4 grid gap-2 sm:grid-cols-3">{carouselTemplates.map(item => <button key={item.id} type="button" aria-pressed={template === item.id} onClick={() => selectTemplate(item.id)} className={"rounded-xl border p-3 text-left " + (template === item.id ? "border-[#175c49] ring-1 ring-[#175c49]" : "border-neutral-200")}><span className="mb-3 flex h-7 overflow-hidden rounded-md">{item.swatches.map(color => <span key={color} className="flex-1" style={{ backgroundColor: color }} />)}</span><span className="block text-xs font-semibold">{item.title}{favorites.includes(item.id) ? " ★" : ""}</span><span className="mt-1 block text-[11px] leading-4 text-neutral-500">{item.summary}</span></button>)}</div><div className="mt-4 flex flex-wrap items-center gap-2"><span className="mr-1 text-xs font-medium">Accent</span>{carouselAccentColors.map(color => <button key={color} type="button" onClick={() => setAccent(color)} aria-label={"Set accent " + color} aria-pressed={accentColor === color} className={"h-7 w-7 rounded-full border border-white " + (accentColor === color ? "ring-2 ring-neutral-900 ring-offset-1" : "ring-1 ring-neutral-300")} style={{ backgroundColor: color }} />)}</div></section>
        {currentCarousel && <section className={panel}><div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-[10px] font-semibold uppercase tracking-[.18em] text-[#175c49]">04 / Edit and review</p><h2 className="mt-1 font-serif text-2xl">Your slide outline</h2></div><span className="text-xs text-neutral-500">{currentCarousel.slides.length} pages · 4:5 portrait</span></div><Field label="LinkedIn document title"><input maxLength={200} value={currentCarousel.documentTitle} onChange={event => updateDraft(row => row.carousel ? { ...row, carousel: { ...row.carousel, documentTitle: event.target.value } } : row)} className={input + " mt-4"} /></Field><div className="mt-4 space-y-3">{currentCarousel.slides.map((slide, index) => <article key={slide.id} id={`carousel-slide-${index + 1}`} className="scroll-mt-40 rounded-xl border border-neutral-200 bg-[#fafaf7] p-4"><div className="mb-3 flex items-center justify-between"><span className="text-[10px] font-semibold uppercase tracking-wide text-[#175c49]">Slide {index + 1} · {slide.role}</span><span className="flex gap-1"><button type="button" disabled={index <= 1} onClick={() => moveSlide(index, -1)} aria-label={`Move slide ${index + 1}, ${slide.title}, up`} className="rounded-full border px-3 py-1 text-xs disabled:opacity-30">↑</button><button type="button" disabled={index >= currentCarousel.slides.length - 2} onClick={() => moveSlide(index, 1)} aria-label={`Move slide ${index + 1}, ${slide.title}, down`} className="rounded-full border px-3 py-1 text-xs disabled:opacity-30">↓</button></span></div><Field label="Slide heading"><input id={`carousel-heading-${index + 1}`} maxLength={180} value={slide.title} onChange={event => editSlide(index, { title: event.target.value })} className={input} /></Field><Field label="Slide copy"><textarea id={`carousel-copy-${index + 1}`} rows={3} maxLength={800} value={slide.body} onChange={event => editSlide(index, { body: event.target.value })} className={input + " mt-3 resize-y"} /></Field>{fitIssues.filter(issue => issue.index === index).map(issue => (
          <p key={issue.field} className="mt-2 text-xs text-amber-800">{issue.message}</p>
        ))}
        <button type="button" aria-pressed={slide.compactLayout === true} onClick={() => editSlide(index, { compactLayout: !slide.compactLayout })} className={button + " mt-2"}>
          {slide.compactLayout ? "Use standard layout" : "Use compact layout"}
        </button>
        <p className="mt-2 text-right text-[10px] text-neutral-500">{slide.body.trim().split(/\s+/).filter(Boolean).length}/45 words recommended</p>{template === "illustrated" && <div className="mt-3 rounded-lg border border-[#d6e6dd] bg-white p-3"><p className="text-xs font-semibold">Optional generated artwork</p><p className="mt-1 text-[11px] leading-5 text-neutral-600">Generated artwork is illustrative, not evidence. It will not intentionally depict real people, brands, or specific events.</p>{slide.imageUrl ? <><Field label="Alternative text"><input maxLength={300} value={slide.imageAltText || ""} onChange={event => editSlide(index, { imageAltText: event.target.value })} className={input + " mt-2"} /></Field><label className="mt-3 flex items-start gap-2 text-xs leading-5"><input type="checkbox" className="mt-1 accent-[#175c49]" checked={slide.illustrationReviewed === true} onChange={event => editSlide(index, { illustrationReviewed: event.target.checked })} /> I reviewed this artwork and confirm it is clearly illustrative and not misleading.</label></> : <button type="button" disabled={!!busy} onClick={() => void generateIllustration(index)} className={button + " mt-3"}>{busy === "art-" + index ? "Generating…" : "Generate illustration"}</button>}</div>}</article>)}</div></section>}</div>
      <aside className="space-y-5">
        <section className={panel + " lg:sticky lg:top-24"}>
          <h2 className="font-serif text-2xl">Phone preview</h2>
          {activeSlide ? <>
            <div
              className="mx-auto mt-4 max-w-[375px] touch-pan-y overflow-hidden rounded-lg border border-neutral-200 bg-white [&>svg]:block [&>svg]:h-auto [&>svg]:w-full"
              onTouchStart={event => {
                const touch = event.touches[0];
                swipeStart.current = touch ? { x: touch.clientX, y: touch.clientY } : null;
              }}
              onTouchCancel={() => { swipeStart.current = null; }}
              onTouchEnd={event => {
                const start = swipeStart.current;
                const touch = event.changedTouches[0];
                swipeStart.current = null;
                if (!start || !touch) return;
                const dx = touch.clientX - start.x;
                const dy = touch.clientY - start.y;
                if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) goToSlide(activeIndex + (dx < 0 ? 1 : -1));
              }}
              dangerouslySetInnerHTML={{ __html: activeSlide.svg }}
            />
            {fitIssues.some(issue => issue.index === activeIndex) && (
              <p className="mt-2 text-sm text-amber-800">Some text does not fit on this slide. Fix it before exporting.</p>
            )}
            <div className="mt-3 flex items-center justify-between gap-2">
              <button type="button" className={button} onClick={() => goToSlide(activeIndex - 1)} disabled={activeIndex === 0}>Previous</button>
              <span aria-live="polite" className="text-sm">Page {activeIndex + 1} of {previewSlides.length}</span>
              <button type="button" className={button} onClick={() => goToSlide(activeIndex + 1)} disabled={activeIndex === previewSlides.length - 1}>Next</button>
            </div>
            <div className="mt-3 flex flex-wrap gap-1" role="group" aria-label="Slide overview">
              {previewSlides.map(({ slide }, index) => (
                <button type="button" key={slide.id} onClick={() => goToSlide(index)} aria-pressed={index === activeIndex}
                  aria-label={`Preview slide ${index + 1}: ${slide.title}`}
                  className="rounded-md border border-neutral-300 px-3 py-1.5 text-xs aria-pressed:border-[#175c49] aria-pressed:bg-[#eef5f0]">
                  {index + 1}
                </button>
              ))}
            </div>
          </> : <p className="mt-4 text-sm text-neutral-500">Generate an outline to preview the pages.</p>}
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" className={button} onClick={() => void downloadPdf()} disabled={!currentCarousel || !!busy || !!fitIssues.length}>
              {busy === "pdf" ? "Exporting…" : "Download PDF"}
            </button>
            <button type="button" className={primary} onClick={openPublisher} disabled={!currentCarousel || !!busy || !!fitIssues.length}>
              Review &amp; publish →
            </button>
          </div>
          {!!fitIssues.length && <p className="mt-2 text-xs text-amber-800">Resolve text fit issues to export or publish.</p>}
        </section>
        <section className={panel}>
          <h3 className="font-serif text-xl">Quality checks</h3>
          {!draft || !previewSlides.length ? (
            <p className="mt-3 text-sm text-neutral-500">Generate slides before running quality checks.</p>
          ) : fitIssues.length || qualityIssues.length ? (
            <ul className="mt-3 space-y-2 text-sm text-amber-800">
              {fitIssues.map(issue => (
                <li key={`${issue.index}-${issue.field}`}>
                  <a className="underline" onClick={() => goToSlide(issue.index)}
                    href={`#carousel-${issue.field === "title" ? "heading" : "copy"}-${issue.index + 1}`}>{issue.message}</a>
                </li>
              ))}
              {qualityIssues.map(issue => <li key={issue}>{issue}</li>)}
            </ul>
          ) : <p className="mt-3 text-sm text-neutral-600">Slide order and copy checks passed. Verify factual claims before publishing.</p>}
        </section>
      </aside>
    </div>}
  </div></main>;
}

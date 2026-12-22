"use client";

import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { browserMeasure, buildCardSvg, cardFormats, type CardFormat } from "@/lib/postcard/card-layout";
import { IMAGE_LIMIT, POST_LIMIT, formatImportedText, isPreparedFactualVisual, isSavedDraft, layouts, originLabel, publicationIssues, publicationText, safeSourceUrl, sourceEvidence, visualAltText, type ComposerDraft, type Visual, type VisualLayout } from "@/lib/postcard/composer";
import { consumePostCardHandoff, readPostCardHandoff, consumeLegacyPostCardHandoff, readLegacyPostCardHandoff } from "@/lib/postcard/handoff";
import { findEquivalentDraft, readDrafts, storeDraft, removeDraft } from "@/lib/postcard/draft-store";
import { makeBrowserBackup, sameAccountDraft, validRevision, validateAccountDraft, type AccountDraftThumbnail } from "@/lib/postcard/account-drafts";
import { blobToDataUrl, downloadBlob, rasterizePostCard } from "@/lib/postcard/png";
import { carouselSlideSvg, renderCarouselPdf } from "@/lib/postcard/carousel-pdf";
import type { CarouselSlide } from "@/lib/postcard/composer";

type Profile = { name: string; handle: string; photo: string | null };
type Snapshot = { key: string; text: string; imageDataUrl: string | null; documentDataUrl: string | null; documentTitle: string; pageCount: number; altText: string; sourceUrl: string; sourceTitle: string };
const button = "rounded-full border border-neutral-300 px-4 py-2.5 text-sm font-semibold transition hover:border-neutral-900 disabled:cursor-not-allowed disabled:opacity-50";
const primary = "rounded-full bg-[#175c49] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#124737] disabled:cursor-not-allowed disabled:opacity-50";
const input = "w-full rounded-lg border border-neutral-200 bg-white px-3 py-2.5 text-sm leading-6 text-neutral-900 outline-none focus:border-[#175c49] focus:ring-2 focus:ring-[#175c49]/15 disabled:opacity-60";
const section = "rounded-2xl border border-[#e1dfd6] bg-white p-5 shadow-sm sm:p-6";
const themes = ["minimal", "gradient", "dark", "abstract", "ink", "nature", "photo"];
const themeColors: Record<string, string> = { minimal: "#f7f5ef", gradient: "#ddc9ee", dark: "#252934", abstract: "#d7deea", ink: "#e4d6c1", nature: "#d5dfc9", photo: "#c5dce1" };

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block space-y-1.5"><span className="block text-xs font-semibold text-neutral-700">{label}</span>{children}</label>;
}
function shortPreview(value: string, mobile: boolean) {
  const lines = value.split("\n");
  const limit = mobile ? 135 : 225;
  const opening = lines.slice(0, 3).join("\n");
  if (opening.length <= limit && lines.length <= 3) return value.length <= limit ? value : value.slice(0, limit).replace(/\s+\S*$/, "");
  return opening.length > limit ? opening.slice(0, limit).replace(/\s+\S*$/, "") : opening;
}
function FeedPreview({ draft, profile, text, svg, imageDataUrl, mobile, expanded, onExpand, carouselSvg, carouselPages }: {
  draft: ComposerDraft; profile: Profile; text: string; svg: string; imageDataUrl: string | null;
  mobile: boolean; expanded: boolean; onExpand: () => void; carouselSvg?: string; carouselPages?: number;
}) {
  const short = shortPreview(text, mobile);
  return <article aria-label="LinkedIn feed simulation" className={"mx-auto w-full rounded-xl border border-neutral-200 bg-white shadow-sm " + (mobile ? "max-w-[360px]" : "max-w-full")}>
    <div className="flex items-start gap-3 p-4 pb-3">
      <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#175c49] text-lg font-semibold text-white">
        {profile.photo ? <Image unoptimized src={profile.photo} alt="" width={44} height={44} className="h-full w-full object-cover" /> : (profile.name.trim()[0] || "P").toUpperCase()}
      </div>
      <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{profile.name || "Your author profile"}</p><p className="text-xs text-neutral-500">{profile.handle || "Professional profile"}</p><p className="mt-0.5 text-[11px] text-neutral-500">Just now · Public</p></div>
      <span className="rounded-full border border-[#d8e7df] bg-[#eef5f0] px-2 py-1 text-[10px] font-semibold text-[#175c49]">Simulation</span>
    </div>
    <div className="px-4 pb-4">
      <p className="whitespace-pre-wrap break-words text-[14px] leading-[1.55] text-neutral-900">{(expanded ? text : short) || "Your LinkedIn commentary will appear here."}</p>
      {text !== short && <button type="button" onClick={onExpand} className="mt-1 text-xs font-semibold text-[#175c49] underline underline-offset-2">{expanded ? "Show less" : "… see more"}</button>}
    </div>
    {draft.carousel?.enabled ? <div className="border-y border-neutral-200 bg-[#f7f6f0]"><div className="px-3 py-2 text-[11px] font-semibold text-neutral-600">PDF document · {carouselPages || draft.carousel.slides.length} pages · first page preview</div><div className="mx-auto max-w-[420px] [&>svg]:block [&>svg]:h-auto [&>svg]:w-full" role="img" aria-label="LinkedIn carousel document, first slide" dangerouslySetInnerHTML={{ __html: carouselSvg || "" }} /></div> : draft.visual.enabled && (imageDataUrl
      ? <Image unoptimized src={imageDataUrl} alt={visualAltText(draft)} width={cardFormats[draft.visual.format].width} height={cardFormats[draft.visual.format].height} className="block h-auto w-full border-y border-neutral-200" />
      : <div role="img" aria-label={visualAltText(draft) || "PostCard visual preview"} className="border-y border-neutral-200 [&>svg]:block [&>svg]:h-auto [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: svg }} />)}
    <div className="flex justify-between px-4 py-3 text-[11px] font-medium text-neutral-500"><span>Reactions</span><span>Comments</span><span>Reposts</span></div>
  </article>;
}

export default function PostCardComposer({ importId, draftId, linkedinError, legacyFields }: { importId: string; draftId: string; linkedinError: string; legacyFields:Record<string,string> }) {
  const router = useRouter();
  const [userId, setUserId] = useState("");
  const [profile, setProfile] = useState<Profile>({ name: "Your author profile", handle: "", photo: null });
  const [connected, setConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [drafts, setDrafts] = useState<ComposerDraft[]>([]);
  const [draft, setDraft] = useState<ComposerDraft | null>(null);
  const [message, setMessage] = useState(linkedinError);
  const [busy, setBusy] = useState<"" | "post" | "visual" | "preview" | "publish" | "download" | "polish" | "account" | "carousel" | "pdf">("");
  const [accountDrafts,setAccountDrafts]=useState<AccountDraftThumbnail[]>([]);
  const [accountMessage,setAccountMessage]=useState("");
  const [saved, setSaved] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [suggestion, setSuggestion] = useState<{ id: string; base: string; text: string } | null>(null);
  const previewRef = useRef<HTMLElement>(null);
  const autoPost = useRef(new Set<string>());
  const autoVisual = useRef(new Set<string>());
  const autoImported = useRef(new Set<string>());

  useEffect(() => {
    let active = true;
    async function initialize() {
      try {
        const [auth, profileRes, statusRes, accountRes] = await Promise.all([
          createClient().auth.getUser(),
          fetch("/api/postcard/profile", { cache: "no-store" }).then(res => res.json()).catch(() => null),
          fetch("/api/linkedin/status", { cache: "no-store" }).then(res => res.json()).catch(() => null),
          fetch("/api/postcard-v2/drafts", {cache:"no-store"}).then(async res=>({ok:res.ok,data:await res.json()})).catch(()=>null),
        ]);
        if (!active) return;
        const user = auth.data.user;
        if (!user) throw new Error("Sign in to open PostCard.");
        const account = user.id;
        setUserId(account);
        const identity = user.user_metadata || {};
        setProfile({ name: profileRes?.profile?.name || identity.full_name || identity.name || "Your author profile", handle: profileRes?.profile?.handle || "", photo: profileRes?.profile?.photo || null });
        setConnected(statusRes?.connected === true);
        if(accountRes?.ok){setAccountDrafts(accountRes.data.drafts||[]);setAccountMessage("");}
        else setAccountMessage(accountRes?.data?.error||"Account drafts are unavailable; browser drafts are still available.");
        let rows = readDrafts(account);
        let selected = rows.find(row => row.id === (draftId || importId)) || null;
        if (importId && !selected) {
          const incoming = readPostCardHandoff(importId);
          if (incoming && isSavedDraft(incoming)) {
            const equivalent = findEquivalentDraft(rows, incoming);
            if (equivalent) {
              selected = equivalent;
              setMessage("This item is already in your drafts. Opening the existing copy with your edits preserved.");
              router.replace("/postcard-v2?draft=" + encodeURIComponent(equivalent.id));
            } else {
              autoImported.current.add(incoming.id);
              selected = storeDraft(account, incoming);
            }
            consumePostCardHandoff(importId);
            rows = readDrafts(account);
          } else setMessage("This imported draft was not found. Return to the source application and send it again.");
        } else if (draftId && !selected) {
          const remote=await fetch("/api/postcard-v2/drafts?id="+encodeURIComponent(draftId),{cache:"no-store"}).then(async res=>res.ok?await res.json():null).catch(()=>null);
          if(!active)return;
          if(remote&&validateAccountDraft(remote.draft)&&validRevision(remote.revision)){
            selected=storeDraft(account,{...remote.draft,accountRevision:remote.revision});rows=readDrafts(account);
          } else setMessage("This saved draft is not available on this browser or in your account.");
        }
        if(!importId&&!draftId){
          const legacy=readLegacyPostCardHandoff(legacyFields);
          if(legacy){selected=storeDraft(account,legacy.draft);if(legacy.fromSession)consumeLegacyPostCardHandoff();rows=readDrafts(account);router.replace("/postcard-v2?draft="+encodeURIComponent(selected.id));}
        }
        setDrafts(rows);
        setDraft(selected);

      } catch (error) {
        if (active) setMessage(error instanceof Error ? error.message : "Could not open PostCard.");
      } finally { if (active) setLoading(false); }
    }
    void initialize();
    return () => { active = false; };
  }, [importId, draftId]);

  useEffect(() => {
    if (!draft || !userId) return;
    try {
      storeDraft(userId, draft);
      setSaved(true);
    } catch { setSaved(false); setMessage("This browser could not save the draft. Keep this page open and copy your post."); }
  }, [draft, userId]);

  const measure = useMemo(() => draft ? browserMeasure() : undefined, [draft?.id]); // browser-only after intake
  const card = useMemo(() => {
    if (!draft || !draft.visual.enabled) return { svg: "", clipped: false };
    const visual = draft.visual;
    const headlineOnly = visual.layout === "headline";
    const label = layouts[visual.layout].toUpperCase();
    return buildCardSvg({
      template: headlineOnly ? "quote" : "story", background: visual.background, format: visual.format,
      name: profile.name, handle: profile.handle, photo: profile.photo,
      headline: visual.headline, body: headlineOnly ? "" : visual.points.filter(Boolean).join("\n"),
      closing: headlineOnly ? "" : visual.takeaway,
      source: visual.sourceLabel !== undefined ? (visual.sourceLabel.trim() ? "Source: " + visual.sourceLabel.trim() : "") : draft.sources[0]?.publisher ? "Source: " + draft.sources[0].publisher + (draft.sources.length > 1 ? " +" + (draft.sources.length - 1) : "") : "",
      label, visualStyle: visual.layout,
    }, measure);
  }, [draft, profile, measure]);
  const finalText = draft ? publicationText(draft) : "";
  const carouselSvg = draft?.carousel?.enabled && draft.carousel.slides.length ? carouselSlideSvg(draft.carousel.slides[0], 0, draft.carousel.slides.length, { template: draft.carousel.template, accentColor: draft.carousel.accentColor }) : "";
  const fingerprint = draft ? JSON.stringify([finalText, draft.title, draft.sources.map(source => source.url), draft.visual, draft.carousel, card.svg]) : "";
  const previewed = snapshot !== null && snapshot.key === fingerprint;
  const issues = draft ? publicationIssues(draft, card.clipped) : [];

  function edit(update: (value: ComposerDraft) => ComposerDraft) {
    setSuggestion(null);
    setSaved(false);
    setSnapshot(null);
    setReviewOpen(false);
    setDraft(value => value && value.status !== "published" ? update(value) : value);
  }
  function editVisual(update: Partial<Visual>) {
    if (draft) autoVisual.current.add(draft.id);
    edit(value => ({ ...value, visual: { ...value.visual, ...update, reviewed: update.reviewed === true } }));
  }
  function saveNow() {
    if (!draft || !userId) return;
    try { const row = storeDraft(userId, draft); setDrafts(readDrafts(userId)); setSaved(true); setMessage("Draft saved on this browser."); return row; }
    catch { setMessage("Draft could not be saved. Copy the post before leaving this page."); }
  }
  async function accountWrite(value:ComposerDraft){
    const response=await fetch("/api/postcard-v2/drafts",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({draft:value,expectedRevision:value.accountRevision||0})});
    const data=await response.json().catch(()=>({}));if(!response.ok||!validRevision(data.revision))throw new Error(data.error||"Could not save to your account.");
    return {...value,accountRevision:data.revision,updatedAt:data.updatedAt||value.updatedAt};
  }
  async function saveAccount(){
    if(!draft||!userId||busy)return;
    setBusy("account");setMessage("");
    try{const row=await accountWrite(draft);setDraft(current=>current?.id===row.id?{...current,accountRevision:row.accountRevision}:current);setMessage("Account copy saved. Later edits remain browser-local until you save to account again.");}
    catch(error){setMessage(error instanceof Error?error.message:"Could not save to account. Browser copy remains.");}
    finally{setBusy("");}
  }
  async function openAccount(item:AccountDraftThumbnail){
    if(!userId||busy)return;setBusy("account");setAccountMessage("");
    try{const response=await fetch("/api/postcard-v2/drafts?id="+encodeURIComponent(item.id),{cache:"no-store"});const data=await response.json().catch(()=>({}));
      const remote=validateAccountDraft(data.draft);if(!response.ok||!remote||!validRevision(data.revision))throw new Error(data.error||"Could not open account draft.");
      const local=readDrafts(userId).find(row=>row.id===remote.id);
      if(local?.status==="published"&&remote.status==="draft"){setAccountMessage("The browser copy was already published. Open that version and save it to the account; do not republish.");return;}
      if(local&&!sameAccountDraft(local,remote))storeDraft(userId,makeBrowserBackup(local,crypto.randomUUID()));
      const loaded=storeDraft(userId,{...remote,accountRevision:data.revision});setDrafts(readDrafts(userId));openDraft(loaded);
    }catch(error){setAccountMessage(error instanceof Error?error.message:"Could not open account draft.");}finally{setBusy("");}
  }
  async function removeAccount(item:AccountDraftThumbnail){
    if(!userId||busy||item.status!=="draft")return;
    if(!window.confirm("Remove this account copy? Any browser copy will be retained."))return;
    setBusy("account");setAccountMessage("");
    try{const response=await fetch("/api/postcard-v2/drafts",{method:"DELETE",headers:{"Content-Type":"application/json"},body:JSON.stringify({id:item.id,revision:item.revision})});const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.error||"Could not remove account copy.");
      const local=readDrafts(userId).find(row=>row.id===item.id);if(local){const {accountRevision:_,...browserCopy}=local;storeDraft(userId,browserCopy);}
      setDrafts(readDrafts(userId));setAccountDrafts(current=>current.filter(row=>row.id!==item.id));setAccountMessage("Account copy removed. Browser copy retained if present.");
    }catch(error){setAccountMessage(error instanceof Error?error.message:"Could not remove account draft.");}finally{setBusy("");}
  }
  function openDraft(value: ComposerDraft) {
    setLoading(true);
    router.push("/postcard-v2?draft=" + encodeURIComponent(value.id));
  }
  function showDrafts() {
    if (draft && userId) { try { storeDraft(userId, draft); } catch { setMessage("Draft could not be saved."); return; } }
    setLoading(true);
    router.push("/postcard-v2");
  }
  async function prepareIdea(value: ComposerDraft) {
    if (!value.ideaId || value.commentary.trim()) return;
    setBusy("post"); setMessage("Preparing a source-grounded LinkedIn post…");
    try {
      const response = await fetch("/api/ideas", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "generate-best-post", ideaId: value.ideaId, perspective: value.angle }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.post) throw new Error(data.error || "Could not prepare the LinkedIn draft.");
      const evidence = data.sourceVerified === true ? sourceEvidence({ contentSource: data.sourceContentSource }) : { status: "unverified" as const, label: "Publisher verification incomplete" };
      setDraft(row => row?.id === value.id && !row.commentary.trim() ? {
        ...row, commentary: formatImportedText(data.post), originalCommentary: formatImportedText(data.post), angle: data.angle || row.angle,
        evidence: evidence.status, evidenceLabel: evidence.label,
        sources: [{ title: row.title, publisher: data.source || row.sources[0]?.publisher || "", url: safeSourceUrl(data.sourceUrl) || row.sources[0]?.url || "", summary: data.sourceSummary || row.sources[0]?.summary || "", provenanceLabel: evidence.label }],
      } : row);
      setMessage("LinkedIn draft prepared. Review the commentary and source.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Post preparation failed. You can retry or edit manually."); }
    finally { setBusy(""); }
  }
  async function prepareVisual(value: ComposerDraft) {
    if (!value.commentary.trim()) return;
    setBusy("visual"); setMessage("Preparing a concise visual from the available content…");
    try {
      const urls = value.sources.map(source => source.url).filter(Boolean);
      if (!urls.length && value.evidence !== "authored") throw new Error("No verified source link is available. Add visual facts manually and review them, or keep this post text-only.");
      const response = await fetch(urls.length ? "/api/postcard-v2/visual" : "/api/ai", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(urls.length ? { commentary: value.commentary, urls, title: value.title, angle: value.angle, origin: value.origin } : { action: "postcardFromLinkedIn", post: value.commentary }) });
      const data = await response.json().catch(() => ({}));
      const validPoints = Array.isArray(data.points) && data.points.every((point: unknown) => typeof point === "string" && point.trim());
      const validVisual = data.mode ? isPreparedFactualVisual(data.mode, data.points, data.takeaway) :
        validPoints && (data.fallback === true ? data.points.length >= 1 && data.points.length <= 3 : data.points.length === 3);
      if (!response.ok || typeof data.headline !== "string" || !data.headline.trim() || !validVisual) throw new Error(data.error || "Could not prepare the visual.");

      setSnapshot(null); setReviewOpen(false);
      setDraft(row => row?.id === value.id && row.commentary === value.commentary && JSON.stringify(row.visual) === JSON.stringify(value.visual) ? {
        ...row, visual: { ...row.visual, enabled: true,
          layout: data.mode === "headline" ? "headline" : row.visual.layout === "headline" ? "news" : row.visual.layout,
          headline: data.headline, points: data.points, takeaway: data.takeaway || data.closing || "", sourceLabel: typeof data.sourceLabel === "string" ? data.sourceLabel : undefined, altText: "", reviewed: false },
        evidence: data.evidence || row.evidence, evidenceReviewed: false, evidenceLabel: data.evidenceLabel || row.evidenceLabel,
      } : row);
      setMessage(data.mode === "excerpt" ? "A publisher-excerpt visual is ready. No new factual claim was added. Review the source and image before publishing." :
        data.mode === "headline" || data.fallback ? "A source-headline visual is ready. Review the original reports before publishing; no new factual synthesis was generated." :
        "Visual prepared from source-supported facts. Check the facts and confirm the image before publishing.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Visual preparation failed. Your LinkedIn text remains intact."); }
    finally { setBusy(""); }
  }
  async function prepareCarousel(value: ComposerDraft) {
    if (!value.commentary.trim() || busy) return;
    setBusy("carousel"); setMessage("Building a LinkedIn slide sequence from your post…");
    try {
      const response = await fetch("/api/postcard-v2/carousel", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: value.title, commentary: value.commentary, angle: value.angle, sources: value.sources }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !Array.isArray(data.slides)) throw new Error(data.error || "Could not build carousel slides.");
      const carousel = { enabled: true, documentTitle: String(data.documentTitle || value.title).slice(0, 200),
        slides: data.slides as CarouselSlide[] };
      if (carousel.slides.length < 5 || carousel.slides.length > 8 || carousel.slides[0]?.role !== "cover" || carousel.slides.at(-1)?.role !== "takeaway")
        throw new Error("The generated slide sequence was incomplete. Please try again.");
      edit(row => ({ ...row, carousel, visual: { ...row.visual, enabled: false } }));
      setMessage("Carousel ready. Review every slide, then preview the LinkedIn document.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not build carousel slides. Your post remains unchanged."); }
    finally { setBusy(""); }
  }
  function editSlide(index: number, patch: Partial<CarouselSlide>) {
    edit(row => row.carousel ? { ...row, carousel: { ...row.carousel, slides: row.carousel.slides.map((slide, i) => i === index ? { ...slide, ...patch } : slide) } } : row);
  }
  function addSlide() {
    edit(row => row.carousel && row.carousel.slides.length < 20 ? { ...row, carousel: { ...row.carousel, slides: [...row.carousel.slides.slice(0, -1), { id: crypto.randomUUID(), role: "insight", title: "", body: "" }, row.carousel.slides.at(-1)!] } } : row);
  }
  function removeSlide(index: number) {
    edit(row => row.carousel && row.carousel.slides.length > 3 && index > 0 && index < row.carousel.slides.length - 1 ? { ...row, carousel: { ...row.carousel, slides: row.carousel.slides.filter((_, i) => i !== index) } } : row);
  }
  function moveSlide(index: number, direction: -1 | 1) {
    edit(row => {
      if (!row.carousel || index <= 0 || index >= row.carousel.slides.length - 1) return row;
      const target = index + direction;
      if (target <= 0 || target >= row.carousel.slides.length - 1) return row;
      const slides = [...row.carousel.slides]; [slides[index], slides[target]] = [slides[target], slides[index]];
      return { ...row, carousel: { ...row.carousel, slides } };
    });
  }

  useEffect(() => {
    if (!draft || busy || draft.status === "published" || !autoImported.current.has(draft.id)) return;
    if (!draft.commentary.trim() && draft.ideaId && !autoPost.current.has(draft.id)) {
      autoPost.current.add(draft.id); void prepareIdea(draft);
    } else if (draft.commentary.trim() && !draft.visual.enabled && !draft.visual.points.length &&
      ((draft.evidence === "verified" || draft.origin === "idea-radar-trend") && draft.sources.some(source => source.url) || draft.evidence === "authored") && !autoVisual.current.has(draft.id)) {
      autoVisual.current.add(draft.id); void prepareVisual(draft);
    }
  // Automatically prepare only during intake, never repeatedly on saved draft reopen.

  }, [draft, busy, importId]);

  async function suggestPolish(value: ComposerDraft) {
    if (!value.commentary.trim() || busy) return;
    setBusy("polish"); setSuggestion(null); setMessage("Preparing an optional LinkedIn edit…");
    try {
      const response = await fetch("/api/postcard-v2/polish", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ commentary: value.commentary }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.suggestion) throw new Error(data.error || "Could not suggest a polish.");
      setSuggestion({ id: value.id, base: value.commentary, text: data.suggestion });
      setMessage("Suggestion ready. Compare it with your draft and apply only if it preserves your intended meaning.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not prepare an edit."); }
    finally { setBusy(""); }
  }
  async function preparePreview() {
    if (!draft || busy) return;
    setBusy("preview"); setSnapshot(null); setReviewOpen(false); setMessage("");
    try {
      const sourceUrl = draft.sources.find(source => source.url)?.url || "";
      if (draft.status !== "published") {
        const duplicateResponse = await fetch("/api/linkedin/check-duplicate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ commentary: finalText, sourceUrl }), signal: AbortSignal.timeout(15000) });
        const duplicate = await duplicateResponse.json().catch(() => ({}));
        if (!duplicateResponse.ok || typeof duplicate.duplicate !== "boolean") throw new Error("Could not confirm the originality of this post. Retry the preview before publishing.");
        if (duplicate.duplicate) throw new Error(duplicate.message || "This article or a nearly identical post is already published.");
      }
      let imageDataUrl: string | null = null;
      let documentDataUrl: string | null = null;
      let documentTitle = "";
      let pageCount = 0;
      if (draft.carousel?.enabled) {
        const pdf = await renderCarouselPdf(draft.carousel);
        if (pdf.size > 20 * 1024 * 1024) throw new Error("Carousel PDF exceeds 20 MB. Simplify the slide content.");
        documentDataUrl = await blobToDataUrl(pdf);
        documentTitle = draft.carousel.documentTitle;
        pageCount = draft.carousel.slides.length;
      } else if (draft.visual.enabled) {
        const blob = await rasterizePostCard(card.svg, draft.visual.format);
        if (blob.size > IMAGE_LIMIT) throw new Error("Image exceeds 5 MB. Choose a simpler visual.");
        imageDataUrl = await blobToDataUrl(blob);
      }
      setSnapshot({ key: fingerprint, text: finalText, imageDataUrl, documentDataUrl, documentTitle, pageCount, altText: draft.visual.enabled ? visualAltText(draft) : "",
        sourceUrl, sourceTitle: draft.title });
      setExpanded(true);
      previewRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      setMessage(draft.carousel?.enabled ? "Preview ready. The reviewed text and this exact carousel PDF are prepared; LinkedIn may display them differently." : "Preview ready. This reviewed text and selected image are prepared; LinkedIn may display them differently.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not create the final preview."); }
    finally { setBusy(""); }
  }
  async function downloadCarouselPdf() {
    if (!draft?.carousel?.enabled || busy) return;
    setBusy("pdf");
    try {
      const blob = await renderCarouselPdf(draft.carousel);
      if (blob.size > 20 * 1024 * 1024) throw new Error("Carousel PDF exceeds 20 MB. Simplify the slide content.");
      const safeName = draft.carousel.documentTitle.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 70) || "linkedin-carousel";
      downloadBlob(blob, safeName + ".pdf");
      setMessage("LinkedIn carousel PDF downloaded.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not create the carousel PDF."); }
    finally { setBusy(""); }
  }
  async function downloadPng() {
    if (!draft || !draft.visual.enabled || busy) return;
    setBusy("download");
    try {
      const blob = await rasterizePostCard(card.svg, draft.visual.format);
      if (blob.size > IMAGE_LIMIT) throw new Error("Image exceeds 5 MB.");
      downloadBlob(blob, "postcard-" + draft.visual.format + ".png");
      setMessage("PNG prepared for download.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not download the image."); }
    finally { setBusy(""); }
  }
  async function copyPost() {
    try { await navigator.clipboard.writeText(finalText); setMessage("Final LinkedIn text copied."); }
    catch { setMessage("Could not copy automatically. Select and copy the LinkedIn text."); }
  }
  function connectLinkedIn() {
    if (!draft || !saveNow()) return;
    // OAuth starts a full browser navigation, not a client page transition.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.href = "/api/linkedin/connect?returnTo=postcard-v2&draft=" + encodeURIComponent(draft.id);
  }
  async function publish() {
    if (!draft || !snapshot || !previewed || issues.length || !connected || busy || !reviewOpen) return;
    setBusy("publish"); setMessage(""); setReviewOpen(false);
    const id = draft.id;
    try {
      let response: Response;
      try {
        response = await fetch("/api/linkedin/publish", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
          composerVersion: 2, postId: draft.workspacePostId, commentary: snapshot.text, sourceUrl: snapshot.sourceUrl || null, sourceTitle: snapshot.sourceTitle,
          imageDataUrl: snapshot.imageDataUrl, imageAltText: snapshot.altText, documentDataUrl: snapshot.documentDataUrl, documentTitle: snapshot.documentTitle, includeSourceImage: false,
          ideaId: draft.origin === "idea-radar" ? draft.ideaId : null,
        }) });
      } catch {
        throw new Error("PostCraft lost the publishing response. Check your LinkedIn profile before retrying.");
      }
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.ok) throw new Error(data.error || "Publishing could not be confirmed. Check LinkedIn before retrying.");
      const published:ComposerDraft={...draft,status:"published",publicationId:data.id||undefined};
      let savedPublished=published;
      let accountWarning="";
      if(draft.accountRevision){try{savedPublished=await accountWrite(published);}catch{accountWarning=" Account copy could not be updated; do not republish. Check LinkedIn before retrying account sync.";}}
      setDraft(value => value?.id === id ? {...value,status:"published",publicationId:published.publicationId,accountRevision:savedPublished.accountRevision}:value);
      setMessage((data.warning || "Published to LinkedIn.")+accountWarning);
      if (draft.origin === "idea-radar" && draft.ideaId && data.ideaMarkedUsed === true) router.push("/ideas");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Publishing could not be confirmed. Check LinkedIn before retrying."); }
    finally { setBusy(""); }
  }

  return <main className="min-h-screen bg-[#f5f4ee] text-neutral-900">
    <div className="mx-auto max-w-[1500px] px-4 pb-12 sm:px-8 lg:px-10">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[#dad8ce] py-6">
        <div><p className="text-[10px] font-semibold uppercase tracking-[.23em] text-[#175c49]">PostCraft / Publishing</p><h1 className="mt-1 font-serif text-3xl tracking-tight sm:text-4xl">PostCard <span className="ml-1 align-middle font-sans text-xs font-semibold tracking-normal text-[#175c49]">V2 · LinkedIn composer</span></h1></div>
        <div className="flex flex-wrap items-center gap-3">{draft && <button type="button" onClick={showDrafts} disabled={!!busy} className={button}>My drafts</button>}<Link href="/postcard/saved" className="text-xs font-medium text-neutral-600 underline underline-offset-4">Saved visuals</Link></div>
      </header>
      {!loading&&!draft&&message&&<p role="status" className="mt-4 rounded-xl border border-neutral-200 bg-white p-3 text-sm">{message}</p>}
      {loading ? <p className="py-16 text-sm text-neutral-500" role="status">Loading PostCard…</p> : !draft ? <>
        <section className="py-12 sm:py-16"><p className="text-[11px] font-semibold uppercase tracking-[.18em] text-[#175c49]">Your publishing workspace</p>
          <h2 className="mt-4 max-w-3xl font-serif text-4xl leading-tight sm:text-5xl">One place to prepare every LinkedIn post.</h2>
          <p className="mt-3 max-w-xl text-sm leading-7 text-neutral-600">Send content from a PostCraft application, edit the commentary, prepare the visual, and review the complete publication. PostCard no longer generates random content.</p>
          <div className="mt-8 grid gap-3 sm:grid-cols-3">{[{ title: "Discover", href: "/", detail: "Research news and develop an editorial perspective." }, { title: "Idea Radar V2", href: "/ideas-v2", detail: "Browse fresh stories and emerging professional ideas." }, { title: "Write", href: "/create", detail: "Develop a post from your own instructions or source." }].map(item => <Link key={item.href} href={item.href} className="rounded-xl border border-[#dddcd3] bg-white p-5 transition hover:border-[#175c49]"><p className="font-semibold">{item.title} →</p><p className="mt-2 text-xs leading-5 text-neutral-600">{item.detail}</p></Link>)}</div>
        </section>
        <section className="border-t border-[#dad8ce] py-7"><h2 className="font-serif text-2xl">Your PostCard drafts</h2><p className="mt-1 text-xs text-neutral-500">Browser drafts are saved locally for your signed-in account. Open a draft and use Save to account to make it available on other devices.</p>
          <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{drafts.map(item => <article key={item.id} className="rounded-xl border border-neutral-200 bg-white p-4"><p className="text-[10px] font-semibold uppercase tracking-wide text-[#175c49]">{originLabel(item.origin)} · {item.status}</p><h3 className="mt-1 line-clamp-2 font-semibold">{item.title}</h3><p className="mt-1 line-clamp-2 text-xs leading-5 text-neutral-500">{item.commentary || "Awaiting post preparation"}</p><div className="mt-3 flex items-center justify-between gap-3"><button type="button" onClick={() => openDraft(item)} className="text-xs font-semibold text-[#175c49]">Open draft →</button><button type="button" onClick={() => { if (window.confirm("Remove this local draft from this browser?")) { try { removeDraft(userId, item.id); setDrafts(readDrafts(userId)); } catch { setMessage("Could not remove the local draft."); } } }} className="text-xs text-neutral-500 hover:text-red-700">Remove local draft</button></div></article>)}</div>
          {!drafts.length && <p className="mt-5 text-sm text-neutral-500">No browser drafts yet.</p>}
        </section>
        <section className="border-t border-[#dad8ce] py-7"><h2 className="font-serif text-2xl">Account drafts</h2><p className="mt-1 text-xs text-neutral-500">Available across devices when signed in. Opening the account copy preserves any differing browser version as a separate local backup.</p>{accountMessage&&<p role="status" className="mt-3 text-sm text-neutral-600">{accountMessage}</p>}
          <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{accountDrafts.map(item=><article key={item.id} className="rounded-xl border border-[#d6e6dd] bg-white p-4"><p className="text-[10px] font-semibold uppercase tracking-wide text-[#175c49]">{originLabel(item.origin)} · {item.status} · Version {item.revision}</p><h3 className="mt-1 line-clamp-2 font-semibold">{item.title||"Untitled"}</h3><p className="mt-1 text-xs text-neutral-500">Saved {new Date(item.updatedAt).toLocaleString()}</p><div className="mt-3 flex gap-3"><button type="button" disabled={!!busy} onClick={()=>void openAccount(item)} className="text-xs font-semibold text-[#175c49]">Open account copy</button>{item.status==="draft"&&<button type="button" disabled={!!busy} onClick={()=>void removeAccount(item)} className="text-xs text-neutral-500 hover:text-red-700">Remove account copy</button>}</div></article>)}</div>{!accountDrafts.length&&!accountMessage&&<p className="mt-3 text-sm text-neutral-500">No account drafts yet.</p>}
        </section>
      </> : <>
        <div className="flex flex-wrap items-center justify-between gap-3 py-5">
          <div><span className="inline-flex rounded-full border border-[#d6e6dd] bg-[#e8f1eb] px-3 py-1 text-xs font-semibold text-[#175c49]">{originLabel(draft.origin)} · {draft.status === "published" ? "Published" : "Draft"}</span><h2 className="mt-2 max-w-3xl font-serif text-2xl leading-tight sm:text-3xl">{draft.title}</h2></div>
          <div className="text-xs text-neutral-500">{saved ? "✓ Saved on this browser" : "Unsaved changes"} · {connected ? "LinkedIn connected" : "LinkedIn not connected"}</div>
        </div>
        {message && <div role="status" className="mb-4 rounded-xl border border-[#d6e6dd] bg-white px-4 py-3 text-sm text-neutral-700">{message}</div>}
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,.85fr)]">
          <div className="min-w-0 space-y-5">
            <section className={section}>
              <p className="text-[10px] font-semibold uppercase tracking-[.18em] text-[#175c49]">01 / Commentary</p>
              <h2 className="mt-1 font-serif text-2xl">LinkedIn post</h2>
              <p className="mt-1 mb-4 text-xs leading-5 text-neutral-500">The full commentary stays separate from the visual. Imported editorial work is preserved; you can refine it here.</p>
              <fieldset disabled={draft.status === "published" || busy === "publish"} className="space-y-4">
                <Field label="Draft title (internal)"><input value={draft.title} onChange={e => edit(value => ({ ...value, title: e.target.value }))} className={input} /></Field>
                {draft.angle && <div className="rounded-lg border border-[#e4e1d6] bg-[#f8f7f2] px-3 py-2 text-xs leading-5"><strong>Editorial perspective:</strong> {draft.angle}</div>}
                <Field label="Post text"><textarea rows={14} value={draft.commentary} onChange={e => edit(value => ({ ...value, commentary: e.target.value, evidenceReviewed: false, visual: { ...value.visual, reviewed: false } }))} placeholder={busy === "post" ? "Preparing your source-grounded post…" : "Write or import your LinkedIn commentary."} className={input + " resize-y min-h-[260px]"} /></Field>
                <div className="flex flex-wrap items-center justify-between gap-2"><p className={"text-xs font-semibold " + (finalText.length > POST_LIMIT ? "text-red-700" : "text-neutral-500")}>{finalText.length.toLocaleString()} / {POST_LIMIT.toLocaleString()} characters · {finalText.trim().split(/\s+/).filter(Boolean).length} words</p>
                  <div className="flex flex-wrap gap-2">
                    {draft.ideaId && !draft.commentary && <button disabled={!!busy} type="button" onClick={() => void prepareIdea(draft)} className={button}>{busy === "post" ? "Preparing…" : "Prepare LinkedIn post"}</button>}
                    <button type="button" onClick={() => { if (draft.originalCommentary && window.confirm("Restore the imported commentary? Your edits to the text will be replaced.")) edit(value => ({ ...value, commentary: value.originalCommentary, evidenceReviewed: false, visual: { ...value.visual, reviewed: false } })); }} disabled={!draft.originalCommentary || draft.commentary === draft.originalCommentary} className={button}>Restore original</button>
                    <button type="button" onClick={() => void suggestPolish(draft)} disabled={!!busy || !draft.commentary.trim()} className={button}>{busy === "polish" ? "Polishing…" : "Suggest LinkedIn polish"}</button><button type="button" onClick={copyPost} disabled={!finalText} className={button}>Copy text</button>
                  </div>
                </div>
              </fieldset>
              {suggestion && suggestion.id === draft.id && suggestion.base === draft.commentary && <div className="mt-4 rounded-xl border border-[#d6e6dd] bg-[#eef5f0] p-4"><h3 className="font-semibold text-sm text-[#175c49]">Suggested LinkedIn polish</h3><p className="mt-1 text-xs text-neutral-600">This is an optional edit, not a new source fact-check. Your current draft stays unchanged until you apply it.</p><p className="mt-3 max-h-80 overflow-auto whitespace-pre-wrap rounded-lg bg-white p-3 text-sm leading-6">{suggestion.text}</p><div className="mt-3 flex gap-2"><button className={primary} type="button" onClick={() => edit(value => ({ ...value, commentary: suggestion.text, evidenceReviewed: false, visual: { ...value.visual, reviewed: false } }))}>Apply suggestion</button><button className={button} type="button" onClick={() => setSuggestion(null)}>Dismiss</button></div></div>}
            </section>
            <section className={section}>
              <p className="text-[10px] font-semibold uppercase tracking-[.18em] text-[#175c49]">02 / Evidence</p><h2 className="mt-1 font-serif text-2xl">Source context</h2>
              <div className={"mt-3 rounded-lg border px-3 py-2 text-xs leading-5 " + (draft.evidence === "verified" || draft.evidence === "authored" ? "border-[#d6e6dd] bg-[#eef5f0] text-[#175c49]" : "border-amber-200 bg-amber-50 text-amber-900")}>{draft.evidenceLabel}. Review any factual claims before sharing.</div>
              <div className="mt-3 space-y-2">{draft.sources.map((source, index) => <details key={source.url + index} className="rounded-lg border border-neutral-200 p-3"><summary className="cursor-pointer text-sm font-medium">{source.title || source.publisher || "Source " + (index + 1)}</summary><div className="mt-2 text-xs leading-5 text-neutral-600">{source.publisher && <p className="font-semibold">{source.publisher}</p>}{source.provenanceLabel && <p className="mt-1 text-[#175c49]">{source.provenanceLabel}</p>}{source.summary && <p className="mt-1 whitespace-pre-wrap">{source.summary}</p>}{source.url && <a href={source.url} target="_blank" rel="noreferrer" className="mt-2 block break-all text-[#175c49] underline">{source.url}</a>}</div></details>)}</div>
              {!draft.sources.length && <p className="mt-3 text-sm text-neutral-500">No external source was supplied.</p>}
              {(draft.evidence === "limited" || draft.evidence === "unverified") && <label className="mt-3 flex items-start gap-2 text-xs leading-5"><input type="checkbox" checked={draft.evidenceReviewed === true} disabled={draft.status === "published" || busy === "publish"} onChange={e => edit(value => ({ ...value, evidenceReviewed: e.target.checked }))} className="mt-1 accent-[#175c49]" /> I understand the source limitations and have reviewed factual claims.</label>}
              {draft.sources.some(source => source.url) && <label className="mt-4 flex items-center gap-2 text-xs font-medium"><input type="checkbox" checked={draft.appendSource} disabled={draft.status === "published" || busy === "publish"} onChange={e => edit(value => ({ ...value, appendSource: e.target.checked }))} className="accent-[#175c49]" /> Include source URLs in the published commentary</label>}
            </section>
            <section className={section}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div><p className="text-[10px] font-semibold uppercase tracking-[.18em] text-[#175c49]">03 / Carousel document</p><h2 className="mt-1 font-serif text-2xl">LinkedIn carousel</h2><p className="mt-1 max-w-xl text-xs leading-5 text-neutral-500">Create a swipeable PDF document from this post. Review and edit each slide before previewing or publishing.</p></div>
                <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={draft.carousel?.enabled === true} disabled={draft.status === "published" || busy === "publish"} onChange={e => { if (e.target.checked && !(draft.carousel && draft.carousel.slides.length)) void prepareCarousel(draft); else edit(row => ({ ...row, carousel: row.carousel ? { ...row.carousel, enabled: e.target.checked } : row.carousel, visual: e.target.checked ? { ...row.visual, enabled: false } : row.visual })); }} className="accent-[#175c49]" /> Use carousel</label>
              </div>
              <fieldset disabled={draft.status === "published" || busy === "publish"} className="mt-4 space-y-4">
                {!(draft.carousel && draft.carousel.slides.length > 0) ? <button type="button" className={primary} onClick={() => void prepareCarousel(draft)} disabled={!!busy || !draft.commentary.trim()}>{busy === "carousel" ? "Building slides…" : "Build carousel from post"}</button> : <>
                  <Field label="PDF document title"><input maxLength={200} value={draft.carousel.documentTitle} onChange={e => edit(row => row.carousel ? { ...row, carousel: { ...row.carousel, documentTitle: e.target.value } } : row)} className={input} /></Field>
                  <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs text-neutral-500">{draft.carousel.slides.length} pages · portrait 4:5 · cover and takeaway stay in place</p><div className="flex gap-2"><button type="button" className={button} onClick={() => void prepareCarousel(draft)} disabled={!!busy || !draft.commentary.trim()}>{busy === "carousel" ? "Rebuilding…" : "Regenerate slides"}</button><button type="button" className={button} onClick={() => edit(row => { const { carousel: _carousel, ...rest } = row; return rest; })}>Remove carousel</button></div></div>
                  <div className="space-y-3">{draft.carousel.slides.map((slide, index) => <article key={slide.id} className="rounded-xl border border-neutral-200 bg-[#fbfaf6] p-3 sm:p-4">
                    <div className="mb-3 flex items-center justify-between gap-2"><p className="text-xs font-semibold uppercase tracking-wide text-[#175c49]">Page {index + 1} · {slide.role}</p><div className="flex gap-1"><button type="button" className={button + " px-3 py-1.5"} onClick={() => moveSlide(index, -1)} disabled={index <= 1}>↑</button><button type="button" className={button + " px-3 py-1.5"} onClick={() => moveSlide(index, 1)} disabled={index >= draft.carousel!.slides.length - 2}>↓</button>{index > 0 && index < draft.carousel!.slides.length - 1 && <button type="button" className={button + " px-3 py-1.5 text-red-700"} onClick={() => removeSlide(index)} disabled={draft.carousel!.slides.length <= 3}>Remove</button>}</div></div>
                    <Field label="Slide title"><input maxLength={180} value={slide.title} onChange={e => editSlide(index, { title: e.target.value })} className={input} /></Field>
                    <Field label="Slide body"><textarea maxLength={800} rows={3} value={slide.body} onChange={e => editSlide(index, { body: e.target.value })} className={input + " mt-3 resize-y"} /></Field>
                  </article>)}</div>
                  <div className="flex flex-wrap gap-2"><button type="button" className={button} onClick={addSlide} disabled={draft.carousel.slides.length >= 20}>Add insight slide</button><button type="button" className={primary} onClick={() => void downloadCarouselPdf()} disabled={!!busy}>{busy === "pdf" ? "Preparing PDF…" : "Download carousel PDF"}</button></div>
                </>}
              </fieldset>
            </section>
            <section className={section}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div><p className="text-[10px] font-semibold uppercase tracking-[.18em] text-[#175c49]">04 / Visual</p><h2 className="mt-1 font-serif text-2xl">PostCard image</h2><p className="mt-1 text-xs text-neutral-500">Optional, concise visual that complements the commentary.</p></div>
                <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={draft.visual.enabled} disabled={draft.status === "published" || busy === "publish" || draft.carousel?.enabled === true} onChange={e => editVisual({ enabled: e.target.checked })} className="accent-[#175c49]" /> Attach image</label>
              </div>
              <fieldset disabled={draft.status === "published" || busy === "publish"} className="mt-4 space-y-4">
                <button type="button" disabled={!!busy || !draft.commentary.trim()} onClick={() => void prepareVisual(draft)} className={button}>{busy === "visual" ? "Preparing visual…" : "Prepare visual from content"}</button>
                {draft.visual.enabled ? <>
                  <Field label="Visual layout"><select value={draft.visual.layout} onChange={e => editVisual({ layout: e.target.value as VisualLayout })} className={input}>{Object.entries(layouts).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></Field>
                  <div><span className="text-xs font-semibold text-neutral-700">Image format</span><div className="mt-2 grid grid-cols-3 gap-2">{(Object.keys(cardFormats) as CardFormat[]).map(format => <button key={format} type="button" onClick={() => editVisual({ format })} aria-pressed={draft.visual.format === format} className={"rounded-lg border px-2 py-2 text-xs " + (draft.visual.format === format ? "border-[#175c49] bg-[#175c49] text-white" : "border-neutral-200 bg-white")}><strong className="block">{cardFormats[format].label}</strong><span>{cardFormats[format].ratio}</span><span className="block opacity-80">{cardFormats[format].width} × {cardFormats[format].height}</span></button>)}</div></div>
                  <div><span className="text-xs font-semibold text-neutral-700">Background</span><div className="mt-2 flex flex-wrap gap-2">{themes.map(theme => <button key={theme} type="button" title={theme} aria-label={theme + " background"} aria-pressed={draft.visual.background === theme} onClick={() => editVisual({ background: theme })} className={"h-9 w-9 rounded-md border " + (draft.visual.background === theme ? "ring-2 ring-[#175c49] ring-offset-2" : "border-neutral-300")} style={{ backgroundColor: themeColors[theme] }} />)}</div></div>
                  <Field label="Visual headline"><input value={draft.visual.headline} onChange={e => editVisual({ headline: e.target.value })} className={input} /></Field>
                  {draft.visual.layout !== "headline" && <><Field label="Key points (one per line)"><textarea rows={4} value={draft.visual.points.join("\n")} onChange={e => editVisual({ points: e.target.value.split("\n") })} className={input} /></Field><Field label="Takeaway"><textarea rows={2} value={draft.visual.takeaway} onChange={e => editVisual({ takeaway: e.target.value })} className={input} /></Field></>}
                  <Field label="Visual source credit"><input value={draft.visual.sourceLabel ?? (draft.sources[0]?.publisher || "")} onChange={e => editVisual({ sourceLabel: e.target.value })} placeholder="Publisher or source credit, if applicable" className={input} /></Field>
                  <Field label="Image alternative text (optional override)"><textarea rows={2} value={draft.visual.altText} onChange={e => editVisual({ altText: e.target.value })} placeholder={visualAltText(draft)} maxLength={1000} className={input} /></Field>
                  <label className="flex items-start gap-2 text-xs leading-5"><input type="checkbox" checked={draft.visual.reviewed} onChange={e => editVisual({ reviewed: e.target.checked })} className="mt-1 accent-[#175c49]" /> I have checked that the visual accurately represents the source or my own perspective.</label>
                  {card.clipped && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">Visual content is shortened to fit. Reduce the copy or choose a larger format before publishing.</p>}
                  <button type="button" onClick={() => void downloadPng()} disabled={!!busy || card.clipped} className={button}>{busy === "download" ? "Preparing PNG…" : "Download PNG"}</button>
                </> : <p className="text-xs text-neutral-500">Text-only post. Enable an image when the visual adds something useful.</p>}
              </fieldset>
            </section>
          </div>
          <aside ref={previewRef} className="min-w-0 scroll-mt-20 space-y-4 xl:sticky xl:top-20" aria-label="Complete LinkedIn post preview">
            <section className="rounded-2xl border border-[#dedcd3] bg-[#eeece5] p-4 sm:p-5">
              <div className="flex flex-wrap justify-between gap-3"><div><p className="text-[10px] font-semibold uppercase tracking-[.18em] text-[#175c49]">04 / Review</p><h2 className="mt-1 font-serif text-2xl">Post preview</h2></div><div className="flex items-center gap-1 rounded-full border border-neutral-300 bg-white p-1">{[false, true].map(mode => <button key={String(mode)} type="button" aria-pressed={mobile === mode} onClick={() => setMobile(mode)} className={"rounded-full px-3 py-1.5 text-xs font-semibold " + (mobile === mode ? "bg-[#175c49] text-white" : "text-neutral-600")}>{mode ? "Mobile" : "Desktop"}</button>)}</div></div>
              <p className="mt-2 mb-4 text-xs leading-5 text-neutral-600">Feed approximation, not a pixel-perfect LinkedIn interface. Text, formatting and the attached image reflect your publication.</p>
              <div className="mb-4 flex flex-wrap items-center gap-2"><button type="button" className={primary} onClick={() => void preparePreview()} disabled={!!busy || !finalText}>{busy === "preview" ? "Rendering…" : "Preview final post"}</button><span className={"text-xs font-semibold " + (previewed ? "text-[#175c49]" : "text-neutral-500")}>{previewed ? "✓ Final snapshot ready" : "Live draft · review before publish"}</span></div>
              <FeedPreview draft={draft} profile={profile} text={previewed ? snapshot.text : finalText} svg={card.svg} imageDataUrl={previewed ? snapshot.imageDataUrl : null} carouselSvg={carouselSvg} carouselPages={snapshot?.pageCount} mobile={mobile} expanded={expanded} onExpand={() => setExpanded(value => !value)} />

            </section>
            <section className={section}>
              <h2 className="font-serif text-xl">Before publishing</h2>
              <ul className="mt-3 space-y-2 text-xs leading-5">{issues.length ? issues.map(issue => <li key={issue} className="text-amber-800">• {issue}</li>) : <li className="text-[#175c49]">✓ Content and visual checks passed.</li>}<li className={previewed ? "text-[#175c49]" : "text-neutral-500"}>{previewed ? (draft.carousel?.enabled ? "✓ Reviewed text and exact carousel PDF snapshot prepared; feed layout is an approximation." : "✓ Reviewed text and exact image snapshot prepared; feed layout is an approximation.") : "• Generate the final preview to review the publication."}</li><li className="text-neutral-500">Duplicate and account checks run when publishing.</li></ul>
              <div className="mt-4 flex flex-wrap gap-2"><button type="button" onClick={saveNow} className={button} disabled={!!busy}>Save browser draft</button><button type="button" onClick={()=>void saveAccount()} className={button+" text-[#175c49]"} disabled={!!busy}>{busy==="account"?"Saving to account…":"Save to account"}</button>{draft.accountRevision&&<span className="self-center text-xs text-neutral-500">Account copy v{draft.accountRevision} · save again after local edits</span>}{!connected ? <button type="button" onClick={connectLinkedIn} disabled={!!busy || draft.status === "published"} className={primary}>Connect LinkedIn</button> : <button type="button" onClick={() => setReviewOpen(true)} disabled={!!busy || !previewed || issues.length > 0} className={primary}>Review & publish</button>}</div>
              {reviewOpen && previewed && <div role="alert" className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm"><strong>Confirm LinkedIn publication</strong><p className="mt-1 text-xs leading-5">This will publish the reviewed text{draft.carousel?.enabled ? " and carousel PDF document" : draft.visual.enabled ? " and image" : ""} publicly to your connected LinkedIn profile. No additional AI rewriting will occur.</p><div className="mt-3 flex flex-wrap gap-2"><button type="button" className={primary} onClick={() => void publish()} disabled={!!busy || issues.length > 0}>Publish to LinkedIn</button><button type="button" className={button} onClick={() => setReviewOpen(false)}>Cancel</button></div></div>}
              {draft.publicationId && <p className="mt-3 break-all text-xs text-neutral-500">Publication ID: {draft.publicationId}</p>}
            </section>
          </aside>
        </div>
      </>}
      {!draft && message && <p role="status" className="mt-4 text-sm text-neutral-600">{message}</p>}
    </div>
  </main>;
}

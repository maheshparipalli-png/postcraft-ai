import type { CardFormat } from "./card-layout";
import { hasEditorialPlaceholder, isCopiedSourceText, publicationTextQualityIssues, repeatedSlideContent } from "./publication-quality.ts";

export const COMPOSER_VERSION = 2 as const;
export const POST_LIMIT = 3000;
export const IMAGE_LIMIT = 5 * 1024 * 1024;
export const layouts = {
  news: "News brief", insights: "Key insights", data: "Data spotlight",
  trend: "Trend snapshot", perspective: "Professional perspective", headline: "Minimal headline",
} as const;
export type VisualLayout = keyof typeof layouts;
export type EvidenceStatus = "verified" | "limited" | "unverified" | "authored";
export type Source = { title: string; publisher: string; url: string; summary: string; provenanceLabel?: string };
export type Visual = { enabled: boolean; layout: VisualLayout; format: CardFormat; background: string; headline: string; points: string[]; takeaway: string; altText: string; reviewed: boolean; sourceLabel?: string };
export type CarouselSlide = { id: string; role: "cover" | "story" | "insight" | "takeaway"; title: string; body: string; imageUrl?: string; imageAltText?: string; illustrationReviewed?: boolean };
export type CarouselFormat = "explainer" | "news-insight" | "short-story";
export type CarouselTemplate = "editorial" | "infographic" | "illustrated";
export type CarouselDocument = { enabled: boolean; documentTitle: string; slides: CarouselSlide[]; format?: CarouselFormat; template?: CarouselTemplate; accentColor?: string };
export type ComposerDraft = {
  version: 2; id: string; origin: string; title: string; commentary: string; originalCommentary: string;
  sources: Source[]; evidence: EvidenceStatus; evidenceLabel: string; angle: string; ideaId: string; workspacePostId?: string;
  visual: Visual; carousel?: CarouselDocument; appendSource: boolean; evidenceReviewed?: boolean; status: "draft" | "published"; publicationId?: string; updatedAt: string; accountRevision?: number;
};
type UnknownRecord = Record<string, unknown>;
const record = (value: unknown): UnknownRecord => value && typeof value === "object" && !Array.isArray(value) ? value as UnknownRecord : {};
const string = (value: unknown, max = 12000) => typeof value === "string" ? value.trim().slice(0, max) : "";
export function safeSourceUrl(value: unknown) {
  try {
    const url = new URL(string(value, 4000));
    return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password ? url.href : "";
  } catch { return ""; }
}
export function normalizePublicationText(value: string) {
  return value.replace(/\r\n?/g, "\n").trim();
}
export function formatImportedText(value: string) {
  return normalizePublicationText(value)
    .replace(/^\s*(?:LinkedIn post|Post):\s*/i, "")
    .replace(/^\s*```(?:text|markdown)?\s*\n|\n```\s*$/g, "")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/\*\*(.*?)\*\*/g, "$1")
    .replace(/__(.*?)__/g, "$1")
    .replace(/\n{3,}/g, "\n\n").trim();
}
export function sourceEvidence(value: unknown, authored = false): { status: EvidenceStatus; label: string } {
  const v = record(value);
  if (authored) return { status: "authored", label: "Author-provided content" };
  if (v.sourceVerified === false) return { status: "unverified", label: "Publisher verification incomplete" };
  if (v.contentSource === "youtube_description" || v.contentSource === "youtube_metadata") return { status: "limited", label: "Video description or metadata only; transcript not verified" };
  if (v.contentSource === "youtube_transcript") return v.transcriptConfidence === "low" || (v.transcriptStatus && v.transcriptStatus !== "available")
    ? { status: "limited", label: "Limited-confidence or incomplete YouTube transcript; review the evidence" }
    : { status: "verified", label: "Source-grounded YouTube transcript" };
  if (v.contentSource === "article") return { status: "verified", label: "Publisher article verified" };
  return { status: "unverified", label: "Source verification not established" };
}
/** Recognize explicitly prepared factual visuals, including sparse source briefs. */
export function isPreparedFactualVisual(mode: unknown, points: unknown, takeaway: unknown): boolean {
  if (!Array.isArray(points) || points.some(point => typeof point !== "string" || !point.trim()) || typeof takeaway !== "string") return false;
  if (mode === "headline") return points.length === 0 && !takeaway.trim();
  if (mode === "excerpt") return points.length === 1 && !takeaway.trim();
  if (mode === "facts") return points.length >= 1 && points.length <= 3;
  return false;
}
export function normalizeHandoff(value: unknown, id: string, now = new Date().toISOString()): ComposerDraft | null {
  const raw = record(value);
  const origin = string(raw.origin, 100) || "import";
  const title = string(raw.sourceTitle || raw.ideaTitle || raw.headline, 500);
  const commentary = formatImportedText(string(raw.linkedinPost || raw.commentary));
  const ideaId = string(raw.ideaId, 150);
  if (!title && !commentary && !ideaId) return null;
  const sourceList = Array.isArray(raw.sources) ? raw.sources : [];
  const sources: Source[] = sourceList.slice(0, 20).map(item => {
    const itemRecord = record(item);
    return { title: string(itemRecord.title, 500), publisher: string(itemRecord.publisher || itemRecord.source, 250), url: safeSourceUrl(itemRecord.url), summary: string(itemRecord.summary, 12000), provenanceLabel: itemRecord.contentSource ? sourceEvidence(itemRecord).label : undefined };
  }).filter(item => item.url || item.title);
  const primaryUrl = safeSourceUrl(raw.sourceUrl);
  if (!sources.length && (primaryUrl || raw.sourceSummary || raw.sourceTitle)) sources.push({
    title: title || string(raw.headline, 500), publisher: string(raw.source, 250),
    url: primaryUrl, summary: string(raw.sourceSummary || raw.body, 12000), provenanceLabel: raw.sourceProvenance ? sourceEvidence(raw.sourceProvenance).label : undefined,
  });
  const authored = origin === "create" && !primaryUrl && !raw.factual;
  const evidence = sourceEvidence(raw.sourceProvenance, authored);
  if (raw.sourceVerified === false) { evidence.status = "unverified"; evidence.label = "Publisher verification incomplete"; }
  if (origin === "idea-radar-trend") { evidence.status = "unverified"; evidence.label = "Multiple supporting sources; verify before publication"; }
  const points = string(raw.body).split(/\n+/).map(s => s.trim()).filter(Boolean);
  const preparedMode = raw.cardMode;
  const validFactualInput = (origin === "discover" || (origin === "create" && raw.factual === true)) &&
    (origin !== "discover" || (raw.sourceVerified !== false && evidence.status !== "unverified")) &&
    (isPreparedFactualVisual(preparedMode, points, string(raw.closing)) || (!preparedMode && points.length === 3 && !!string(raw.closing)));
  const authorVisual = authored && points.length === 3 && !!string(raw.closing);
  const fallbackLabel = validFactualInput && preparedMode === "excerpt" ? "Publisher excerpt" : validFactualInput && preparedMode === "headline" ? "Publisher headline" : "";
  const sourceLabel = fallbackLabel ? [string(raw.source, 250) || sources[0]?.publisher, fallbackLabel].filter(Boolean).join(" · ") : undefined;
  const layout: VisualLayout = validFactualInput && preparedMode === "headline" ? "headline" : origin === "discover" ? "news" : origin === "idea-radar-trend" ? "trend" : authored ? "perspective" : "insights";
  return {
    version: COMPOSER_VERSION, id, origin, title: title || "Untitled LinkedIn post", commentary,
    originalCommentary: commentary, sources, evidence: evidence.status, evidenceLabel: evidence.label,
    angle: string(raw.angle, 1200), ideaId, workspacePostId: string(raw.postId, 150) || undefined,
    visual: { enabled: validFactualInput || authorVisual, layout, format: "portrait", background: "minimal",
      headline: string(raw.headline, 500) || title, points: validFactualInput || authorVisual ? points : [],
      takeaway: validFactualInput || authorVisual ? string(raw.closing, 500) : "",
      altText: "", reviewed: false, sourceLabel },
    ...((raw.carouselFormat === "explainer" || raw.carouselFormat === "news-insight" || raw.carouselFormat === "short-story") ? {
      carousel: {
        enabled: false,
        documentTitle: title || "LinkedIn carousel",
        slides: [],
        format: raw.carouselFormat,
        ...((raw.carouselTemplate === "editorial" || raw.carouselTemplate === "infographic" || raw.carouselTemplate === "illustrated") ? { template: raw.carouselTemplate } : {}),
      },
    } : {}),
    appendSource: false, evidenceReviewed: false, status: "draft", updatedAt: now,
  };
}
export function publicationText(draft: ComposerDraft) {
  const text = normalizePublicationText(draft.commentary);
  const urls = [...new Set(draft.sources.map(source => source.url).filter(Boolean))].filter(url => !text.includes(url));
  if (!draft.appendSource || !text || !urls.length) return text;
  return text + (urls.length === 1 ? "\n\nSource: " : "\n\nSources:\n") + urls.join("\n");
}
export function visualAltText(draft: ComposerDraft) {
  return draft.visual.altText.trim() || (draft.visual.layout === "headline" ? [draft.visual.headline] : [draft.visual.headline, ...draft.visual.points, draft.visual.takeaway]).map(value => value.trim().replace(/[.!?]+$/, "")).filter(Boolean).join(". ").slice(0, 1000);
}
function slideLinesFit(value: string, maxChars: number, maxLines: number) {
  const words = value.trim().split(/\s+/).filter(Boolean);
  if (words.some(word => word.length > maxChars)) return false;
  let line = "", lines = 0;
  for (const word of words) {
    const next = line ? line.length + 1 + word.length : word.length;
    if (next > maxChars) { lines++; line = word; } else line += (line ? " " : "") + word;
  }
  if (line) lines++;
  return lines <= maxLines;
}

export function publicationIssues(draft: ComposerDraft, clipped: boolean) {
  const text = publicationText(draft);
  const sourceBacked = draft.sources.some(source => Boolean(source.url));
  const issues = publicationTextQualityIssues(draft.commentary, sourceBacked);
  if (sourceBacked && draft.sources.some(source => isCopiedSourceText(draft.commentary, source.summary))) issues.push("The commentary is copied from the source. Write a distinct LinkedIn post that adds context or a practical insight.");
  if (text.length > POST_LIMIT) issues.push("Shorten the LinkedIn post to 3,000 characters or fewer.");
  if ((draft.evidence === "limited" || draft.evidence === "unverified") && !draft.evidenceReviewed) issues.push("Review and acknowledge the source limitations.");
  if (draft.carousel?.enabled) {
    const slides = draft.carousel.slides;
    if (slides.length < 3 || slides.length > 20) issues.push("A LinkedIn carousel must contain 3 to 20 slides.");
    if (slides[0]?.role !== "cover" || slides.at(-1)?.role !== "takeaway" || slides.slice(1, -1).some(slide => slide.role === "cover" || slide.role === "takeaway")) issues.push("Keep one cover first and one takeaway last.");
    if (!draft.carousel.documentTitle.trim()) issues.push("Add a document title.");
    if (slides.some(slide => !slide.title.trim() || !slide.body.trim())) issues.push("Every carousel slide needs a title and body.");
    if (slides.some(slide => hasEditorialPlaceholder(`${slide.title}\n${slide.body}`))) issues.push("Replace generic placeholders with useful, source-specific slide text.");
    if (repeatedSlideContent(slides)) issues.push("Give each carousel slide distinct content; remove repeated slide text.");
    if (slides.some(slide => !slideLinesFit(slide.title, slide.role === "cover" ? 22 : 29, slide.role === "cover" ? 4 : 3) || !slideLinesFit(slide.body, 42, 7))) issues.push("Shorten slide copy so it fits the page without truncation.");
    if (slides.some(slide => slide.body.trim().split(/\s+/).filter(Boolean).length > 45)) issues.push("Keep each slide body to 45 words or fewer for mobile readability.");
    if (slides.some(slide => slide.imageUrl && slide.illustrationReviewed !== true)) issues.push("Review each generated illustration and confirm it is clearly illustrative and not misleading.");
  }
  if (draft.visual.enabled) {
    if (!draft.visual.headline.trim()) issues.push("Add a visual headline.");
    if (hasEditorialPlaceholder([draft.visual.headline, ...draft.visual.points, draft.visual.takeaway].join("\n"))) issues.push("Replace generic placeholder text in the visual.");
    if (draft.visual.layout !== "headline" && !draft.visual.points.some(point => point.trim()) && !draft.visual.takeaway.trim()) issues.push("Add supporting visual content or select Minimal headline.");
    if (clipped) issues.push("Shorten the visual text until nothing is clipped.");
    if (!visualAltText(draft)) issues.push("Provide image alternative text.");
    if (!draft.visual.reviewed) issues.push("Review and confirm the visual content.");
  }
  if (draft.status === "published") issues.push("This draft has already been published.");
  return issues;
}
export function originLabel(origin: string) {
  return ({ discover: "Discover", "idea-radar": "Idea Radar", "idea-radar-trend": "Trend Intelligence", create: "Write", workspace: "Workspace", legacy: "Classic import" } as Record<string, string>)[origin] || origin;
}
export function isSavedDraft(value: unknown): value is ComposerDraft {
  const v = record(value), visual = record(v.visual);
  return v.version === COMPOSER_VERSION && typeof v.id === "string" && typeof v.origin === "string" &&
    typeof v.title === "string" && typeof v.commentary === "string" && typeof v.originalCommentary === "string" && typeof v.updatedAt === "string" && Array.isArray(v.sources) && v.sources.every(item => { const s = record(item); return typeof s.title === "string" && typeof s.publisher === "string" && typeof s.url === "string" && (!s.url || safeSourceUrl(s.url) !== "") && typeof s.summary === "string"; }) &&
    typeof visual.headline === "string" && Array.isArray(visual.points) && visual.points.every(item => typeof item === "string") && typeof visual.takeaway === "string" && typeof visual.background === "string" && typeof visual.reviewed === "boolean" &&
    typeof visual.altText === "string" && typeof v.appendSource === "boolean" && typeof v.evidenceLabel === "string" && typeof v.angle === "string" && typeof v.ideaId === "string" && ["portrait","square","landscape"].includes(String(visual.format)) &&
    Object.keys(layouts).includes(String(visual.layout)) && typeof visual.enabled === "boolean" &&
    (v.carousel === undefined || (() => { const carousel = record(v.carousel); return typeof carousel.enabled === "boolean" && typeof carousel.documentTitle === "string" && Array.isArray(carousel.slides) && carousel.slides.length <= 20 && (carousel.format === undefined || ["explainer", "news-insight", "short-story"].includes(String(carousel.format))) && (carousel.template === undefined || ["editorial", "infographic", "illustrated"].includes(String(carousel.template))) && (carousel.accentColor === undefined || /^#[0-9a-f]{6}$/i.test(String(carousel.accentColor))) && carousel.slides.every(item => { const slide = record(item); return typeof slide.id === "string" && ["cover", "story", "insight", "takeaway"].includes(String(slide.role)) && typeof slide.title === "string" && typeof slide.body === "string" && (slide.imageUrl === undefined || (typeof slide.imageUrl === "string" && safeSourceUrl(slide.imageUrl) !== "")) && (slide.imageAltText === undefined || typeof slide.imageAltText === "string") && (slide.illustrationReviewed === undefined || typeof slide.illustrationReviewed === "boolean"); }); })()) &&
    (v.status === "draft" || v.status === "published");
}

export function trendSourceFallback(title: string, sources: { title: string; source: string }[]) {
  const reports = sources.filter(source => source.title.trim() && source.source.trim()).slice(0, 3);
  if (!reports.length) return null;
  return {
    headline: reports.length === 1 ? "One verified report" : title || "Trend: supporting reports",
    points: reports.map(source => source.source + ": " + source.title),
    takeaway: reports.length === 1 ? "Other trend references still require verification." : "",
  };
}
export function preservesPublicationAnchors(before: string, after: string) {
  const anchors = (value: string) => {
    const urls = value.match(/https?:\/\/[^\s<]+/gi) || [];
    const numbers = value.replace(/https?:\/\/[^\s<]+/gi, "").match(/\b\d[\d,.]*(?:\s?%)?/g) || [];
    return new Set([...urls.map(url => url.replace(/[.,;)]$/, "")), ...numbers.map(n => n.replace(/[.,]$/, "").replace(/\s/g, ""))]);
  };
  const original = anchors(before), candidate = anchors(after);
  return [...original].every(anchor => candidate.has(anchor)) && [...candidate].every(anchor => original.has(anchor));
}

import type { CarouselSlide } from "./composer.ts";
import { hasEditorialPlaceholder, isCopiedSourceText, normalizedPublicationWords, publicationTextQualityIssues, repeatedSlideContent } from "./publication-quality.ts";

export type CarouselGeneration = { documentTitle: string; slides: CarouselSlide[]; caption?: string };

const normalize = (value: string) => value.toLowerCase().replace(/(?<=\d),(?=\d)/g, "").replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();

/** Returns source-grounding problems that can be checked without another model call. */
export function findCarouselGroundingIssues(generated: CarouselGeneration, source: string): string[] {
  const text = normalize([generated.caption || "", ...generated.slides.map(slide => `${slide.title}. ${slide.body}`)].join(" "));
  const sourceText = normalize(source);
  const issues: string[] = [];

  // Legal status words change the strength of an item even when the rest of
  // the sentence sounds tentative. Require the source to use the same phrase.
  const legalStrengtheners = [
    /\bbinding precedent\b/g,
    /\blegally binding\b/g,
    /\bproves? liability\b/g,
    /\bestablishes? liability\b/g,
    /\bmandated by law\b/g,
  ];
  for (const phrase of legalStrengtheners) {
    const generatedPhrase = phrase.exec(text);
    phrase.lastIndex = 0;
    if (generatedPhrase && !phrase.test(sourceText)) {
      issues.push(`The draft adds the legal characterization “${generatedPhrase[0]}” without source support. Preserve the source's exact legal claim.`);
    }
    phrase.lastIndex = 0;
  }

  // Don't strengthen an approximate or bounded source amount into a higher claim.
  const amountPattern = /\b(almost|nearly|about|around|approximately|up to|at least|more than|over|under|less than)\s+([\d,]+(?:\.\d+)?)\s*(m|million|b|billion|k|thousand)?\b/g;
  for (const match of sourceText.matchAll(amountPattern)) {
    const qualifier = match[1];
    const amount = match[2].replaceAll(",", "");
    const unit = match[3] ?? "";
    const sourceQualifier = [qualifier, amount, unit].filter(Boolean).join(" ");
    const strongerQualifiers = qualifier === "almost" || qualifier === "nearly" || qualifier === "about" || qualifier === "around" || qualifier === "approximately"
      ? ["over", "more than", "exceeded", "at least"]
      : qualifier === "up to" ? ["more than", "over", "exceeded"]
      : qualifier === "under" || qualifier === "less than" ? ["over", "more than", "at least"]
      : [];
    for (const stronger of strongerQualifiers) {
      const pattern = new RegExp(`\\b${stronger.replaceAll(" ", "\\s+")}\\s+${amount.replace(/[.*+?^${}()|[\\]\\\\]/g, "\\$&")}(?:\\s+${unit})?\\b`);
      if (pattern.test(text)) {
        issues.push(`The source says “${sourceQualifier}”; the draft strengthens it to “${stronger} ${amount}”. Preserve the source qualifier.`);
        break;
      }
    }
  }

  const sourceIsPrecautionary = /\b(routine precautionary|precautionary measure|not a warning of power cuts|no risk of power cuts|not an emergency)\b/.test(sourceText);
  if (sourceIsPrecautionary && /\b(emergency|crisis|blackout|power cuts?)\b/.test(text)) {
    // Allow a clearly negated phrase such as “not a blackout warning”.
    const claims = text.match(/\b(?:emergency|crisis|blackout|power cuts?)\b/g) ?? [];
    const hasAffirmativeEscalation = claims.some(term => {
      const index = text.indexOf(term);
      const prefix = text.slice(Math.max(0, index - 32), index);
      return !/\b(not|no|without|avoid|doesn t|isn t|is not)\s+(?:a\s+)?(?:\w+\s+){0,2}$/.test(prefix);
    });
    if (hasAffirmativeEscalation) issues.push("The source describes a routine precaution, not an emergency. Remove crisis or emergency framing and state the operational context neutrally.");
  }
  return issues;
}

export function carouselCaptionIssues(caption: string, source: string) {
  const issues = publicationTextQualityIssues(caption, true);
  const count = normalizedPublicationWords(caption).length;
  if (count < 30 || count > 180 || caption.length > 1500) issues.push("Write a concise caption of 30–180 words, no more than 1,500 characters.");
  if (isCopiedSourceText(caption, source)) issues.push("The caption copies the source rather than offering a distinct LinkedIn insight.");
  if (/\b(?:i've been there|in my experience|in my own experience|i experienced this|i remember when)\b/i.test(caption) && !/\b(?:i've been there|in my experience|in my own experience|i experienced this|i remember when)\b/i.test(source)) issues.push("Remove unsupported first-person experience.");
  const stop = new Set(["about", "their", "these", "those", "should", "could", "would", "there", "which", "while", "where", "source", "professional", "professionals", "business", "article", "important", "insight"]);
  const sourceTerms = new Set(normalizedPublicationWords(source).filter(word => word.length >= 5 && !stop.has(word)));
  const captionTerms = new Set(normalizedPublicationWords(caption));
  if ([...sourceTerms].filter(word => captionTerms.has(word)).length < Math.min(3, sourceTerms.size)) issues.push("Use concrete, distinctive details from the supplied source.");
  return issues;
}

export function validateCarouselGeneration(value: unknown, createId: () => string, requireCaption = false): CarouselGeneration | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const generated = value as Record<string, unknown>;
  if (typeof generated.documentTitle !== "string" || !generated.documentTitle.trim() || !Array.isArray(generated.slides) || generated.slides.length !== 6) return null;
  if (hasEditorialPlaceholder(generated.documentTitle)) return null;
  const caption = typeof generated.caption === "string" ? generated.caption.trim() : "";
  if (requireCaption && !caption) return null;
  const slides = generated.slides.map((entry): CarouselSlide | null => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) return null;
    const slide = entry as Record<string, unknown>;
    if (!(slide.role === "cover" || slide.role === "story" || slide.role === "insight" || slide.role === "takeaway")) return null;
    if (typeof slide.title !== "string" || !slide.title.trim() || typeof slide.body !== "string" || !slide.body.trim()) return null;
    if (hasEditorialPlaceholder(`${slide.title}\n${slide.body}`) || slide.title.length > 180 || slide.body.length > 800 || slide.body.trim().split(/\s+/).length > 45) return null;
    return { id: createId(), role: slide.role, title: slide.title.trim().slice(0, 180), body: slide.body.trim().slice(0, 800) };
  });
  if (slides.some(slide => slide === null)) return null;
  const completeSlides = slides as CarouselSlide[];
  if (completeSlides[0].role !== "cover" || completeSlides.at(-1)?.role !== "takeaway" || completeSlides.slice(1, -1).some(slide => slide.role === "cover" || slide.role === "takeaway") || repeatedSlideContent(completeSlides)) return null;
  return { documentTitle: generated.documentTitle.trim().slice(0, 160), slides: completeSlides, ...(requireCaption ? { caption } : {}) };
}

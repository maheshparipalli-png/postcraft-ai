export type EditorialEvidenceStory = {
  headline: string;
  summary: string;
  content?: string;
};

export type EditorialEvidenceAngle = {
  angle: string;
  evidence?: string;
  why?: string;
};

const STOP_WORDS = new Set([
  "about", "after", "again", "also", "among", "been", "being", "could",
  "does", "from", "have", "into", "just", "more", "most", "only", "over",
  "said", "same", "some", "than", "that", "their", "them", "then", "there",
  "these", "they", "this", "those", "through", "under", "very", "what",
  "when", "where", "which", "while", "with", "would", "your", "story",
  "report", "reports", "according", "because", "should", "technology",
  "business", "people", "future", "question", "need", "important",
  "specific", "change", "changing", "thing", "things",
]);

function normalizeTerms(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, " ").split(/\s+/)
    .filter((word) => word.length >= 5 && !STOP_WORDS.has(word));
}

export function getAngleSpecificTerms(angle: EditorialEvidenceAngle, story: EditorialEvidenceStory) {
  const sourceText = [story.headline, story.summary, story.content || ""].join(" ");
  const storyTerms = new Set(normalizeTerms(sourceText));
  const angleTerms = new Set(normalizeTerms(`${angle.angle} ${angle.evidence || ""}`));
  return Array.from(angleTerms).filter((term) => storyTerms.has(term));
}

export function angleHasConcreteGrounding(angle: EditorialEvidenceAngle, story: EditorialEvidenceStory) {
  return getAngleSpecificTerms({ ...angle, evidence: "" }, story).length >= 2;
}

export function editorialEvidenceExcerpt(story: EditorialEvidenceStory, maxLength = 2400) {
  const source = (story.content || story.summary || "").trim();
  if (source.length <= maxLength) return source;
  const excerpt = source.slice(0, maxLength);
  const sentenceBoundary = Math.max(excerpt.lastIndexOf(". "), excerpt.lastIndexOf("? "), excerpt.lastIndexOf("! "));
  return (sentenceBoundary >= maxLength * 0.6 ? excerpt.slice(0, sentenceBoundary + 1) : excerpt).trim();
}

export function hasSufficientSourceEvidence(story: EditorialEvidenceStory, minimumLength = 40) {
  const source = (story.content || story.summary || "").trim();
  return source.length >= minimumLength;
}

/**
 * Detect when the post's opening or closing simply restates the selected thesis.
 * Match distinctive terms only, and require at least four anchors to avoid
 * flagging a natural mention of a short angle.
 */
export function hasAngleEcho(post: string, angle: string) {
  const angleTerms = new Set(normalizeTerms(angle));
  if (angleTerms.size < 4) return false;

  const sentences = splitEditorialSentences(post);
  const boundarySentences = [sentences[0], sentences.at(-1)].filter(
    (sentence): sentence is string => Boolean(sentence),
  );
  return boundarySentences.some((sentence) => {
    const sentenceTerms = new Set(normalizeTerms(sentence));
    let shared = 0;
    for (const term of angleTerms) if (sentenceTerms.has(term)) shared += 1;
    return shared >= 4 && shared / angleTerms.size >= 0.78;
  });
}

/** Split ordinary prose while retaining terminal punctuation and closing quotes/brackets. */
export function splitEditorialSentences(text: string): string[] {
  return (text.match(/[^.!?]+[.!?]+["')\]]*|[^.!?]+$/g) || [])
    .map((sentence) => sentence.trim())
    .filter(Boolean);
}

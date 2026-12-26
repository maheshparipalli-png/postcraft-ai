// Shared by the composer, generation and server publication checks. Leave
// existing drafts editable; block only the transition into publication.
const placeholderPatterns = [
  /\ba recent source[ -]backed development\b/i,
  /\ba recent, source-backed development with enough detail to assess its professional implications\b/i,
  /\breview the linked reporting and identify the practical consequence\b/i,
  /\bseparate what the source confirms from interpretation\b/i,
  /\bbuild the post around the decision,\s*trade[ -]off,\s*or implication supported by the reporting\b/i,
  /\beditorial analysis is pending\b/i,
  /\bunderlying insight not analyzed yet\b/i,
  /\ba useful idea worth thinking about\b/i,
  /\[(?:insert|add|placeholder|your|write)\s+[^\]\n]{2,80}\]/i,
];

export function hasEditorialPlaceholder(value: string) {
  return placeholderPatterns.some(pattern => pattern.test(value));
}

function withoutSourceTrailer(value: string) {
  return value.replace(/\n\s*Sources?:\s*(?:https?:\/\/\S+\s*)+$/i, "").trim();
}

export function normalizedPublicationWords(value: string) {
  return withoutSourceTrailer(value).normalize("NFKC").toLowerCase().replace(/https?:\/\/\S+/gi, " ")
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim().split(/\s+/).filter(Boolean);
}

function shingles(words: string[], size = 5) {
  const result = new Set<string>();
  for (let index = 0; index + size <= words.length; index++) result.add(words.slice(index, index + size).join(" "));
  return result;
}

function overlap(left: Set<string>, right: Set<string>) {
  let count = 0;
  for (const entry of left) if (right.has(entry)) count++;
  return count;
}

/** Detect essentially the same publication despite punctuation, formatting,
 * source-credit changes, or a short appended paragraph. */
export function isNearDuplicatePublication(left: string, right: string) {
  const a = normalizedPublicationWords(left), b = normalizedPublicationWords(right);
  if (!a.length || !b.length) return false;
  if (a.join(" ") === b.join(" ")) return true;
  const aShingles = shingles(a), bShingles = shingles(b);
  if (Math.min(aShingles.size, bShingles.size) < 20) return false;
  const shared = overlap(aShingles, bShingles);
  return shared / Math.max(aShingles.size, bShingles.size) >= 0.72;
}

/** A source copied into the commentary field is not a finished editorial post. */
export function isCopiedSourceText(commentary: string, source: string) {
  const a = normalizedPublicationWords(commentary), b = normalizedPublicationWords(source);
  if (a.length < 12 || b.length < 12) return false;
  if (a.join(" ") === b.join(" ")) return true;
  if (a.length < 30) return false;
  const aShingles = shingles(a), bShingles = shingles(b);
  return aShingles.size > 0 && overlap(aShingles, bShingles) / aShingles.size >= 0.85;
}

function repeatedSubstantialText(value: string) {
  const parts = withoutSourceTrailer(value).split(/(?<=[.!?])\s+|\n+/)
    .map(part => normalizedPublicationWords(part)).filter(words => words.length >= 6);
  const seen = new Set<string>();
  for (const words of parts) {
    const key = words.join(" ");
    if (seen.has(key)) return true;
    seen.add(key);
  }
  return false;
}

export function publicationTextQualityIssues(value: string, sourceBacked = false) {
  const issues: string[] = [];
  const text = withoutSourceTrailer(value);
  if (!normalizedPublicationWords(text).length) return ["Write or generate the LinkedIn post."];
  if (sourceBacked && (normalizedPublicationWords(text).length < 12 || text.length < 65)) issues.push("Add a substantive, source-grounded LinkedIn commentary before publishing.");
  if (hasEditorialPlaceholder(text)) issues.push("Replace the generic editorial placeholder with a source-specific insight.");
  if (/^\s*(?:here(?:'s| is) (?:a|the|your) (?:draft|linkedin post)|as an ai language model|return only (?:json|text))\b/i.test(text) || /(?:^|\n)\s*(?:prompt|analysis|quality repair|failed checks|writing instructions)\s*:/i.test(text) || /```|\*\*[^*\n]+\*\*/.test(text)) issues.push("Remove drafting instructions or Markdown from the commentary.");
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\uFFFD]|&(?:#\d+|#x[\da-f]+|quot|apos|amp|lt|gt|nbsp);|(?:Ã[\u0080-\u00BF]|â[€€™]|â€)/iu.test(text)) issues.push("Correct broken text encoding or unresolved HTML entities before publishing.");
  if (repeatedSubstantialText(text)) issues.push("Remove repeated sentences or paragraphs before publishing.");
  if (sourceBacked && /(?:[,;:]|\.{3}|\u2026)\s*$/.test(text)) issues.push("Finish the last sentence of the source-grounded commentary.");
  return issues;
}

export function repeatedSlideContent(slides: { title: string; body: string }[]) {
  const seen = new Set<string>();
  for (const slide of slides) {
    const body = normalizedPublicationWords(slide.body).join(" ");
    if (!body) continue;
    if (seen.has(body)) return true;
    seen.add(body);
  }
  return false;
}

export function publicationSourceIdentity(value: string | null | undefined) {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (!["http:", "https:"].includes(url.protocol)) return null;
    url.hash = "";
    for (const key of [...url.searchParams.keys()]) if (/^(?:utm_|gclid$|fbclid$|mc_cid$|mc_eid$)/i.test(key)) url.searchParams.delete(key);
    url.searchParams.sort();
    return `${url.hostname.toLowerCase().replace(/^www\./, "")}${url.port ? `:${url.port}` : ""}${url.pathname.replace(/\/+$/, "")}${url.search}`;
  } catch { return null; }
}

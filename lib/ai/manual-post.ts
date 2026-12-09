import { publicationTextQualityIssues } from "../postcard/publication-quality.ts";

const illustrative = /\b(?:illustrative\s+(?:example|scenario|story)|hypothetical|fictional|imagined\s+(?:example|scenario)|made[- ]up\s+(?:example|scenario)|example\s+scenario)\b/i;
const illustrativeOutput = /\b(?:illustrative|hypothetical|fictional|imagine|suppose|for example|consider (?:a|an|this|the following)|in this example|picture this)\b/i;
const personalClaim = /\b(?:when\s+(?:I|we)\b|(?:I|we)\s+(?:started|found|noticed|learned|saw|experienced|worked|tried|used|built|managed|led|decided|faced|realized|realised|met|remember|have|had|were|was)\b|(?:I|we)[’']ve\b|(?:my|our)\s+(?:team|company|business|client|clients|experience|career|project|workplace|employees|organization|organisation|colleagues)\b)/i;

export const isIllustrativeManualSource = (source: string) => illustrative.test(source);

/** Explicitly identify an otherwise third-person example without adding any facts. */
export function preserveIllustrativeFraming(source: string, post: string) {
  if (!post.trim() || !illustrative.test(source) || illustrativeOutput.test(post) || personalClaim.test(post)) return post;
  return `Consider this illustrative example:\n\n${post.trim()}`;
}

/** A narrowly scoped, source-preserving recovery for an explicitly labelled,
 * complete example. Never substitute generic content for a topic or request. */
export function sourcePreservedIllustrativePost(source: string) {
  const labelled = source.trim().match(/^(?:illustrative (?:scenario|example|story)|hypothetical (?:scenario|example|story)|fictional (?:scenario|example|story))\s*:\s*([\s\S]+)$/i);
  if (!labelled) return "";
  const narrative = labelled[1].trim().split(/(?<=[.!?])\s+/);
  // Strip only trailing directions to the writing tool; keep the source story.
  while (narrative.length && /^(?:please\s+)?(?:discuss|write|draft|format|make|avoid|do not|don't|include|keep|create)\b.*\b(?:linkedin|post|draft|without inventing|tone|word count|personal claims|unsupported facts)\b/i.test(narrative.at(-1) || "")) narrative.pop();
  const text = narrative.join(" ").trim();
  if (narrative.length < 2 || text.length < 120 || personalClaim.test(text)) return "";
  const paragraphs = narrative.flatMap((sentence, index) => index % 2 === 0 ? [narrative.slice(index, index + 2).join(" ").replace(/^\p{Ll}/u, value => value.toUpperCase())] : []);
  const clean = preserveIllustrativeFraming(source, paragraphs.join("\n\n"));
  return manualPostQualityIssues(source, clean).length ? "" : clean;
}

export function manualPostQualityIssues(source: string, post: string) {
  const issues = publicationTextQualityIssues(post);
  if (post.length > 3000) issues.push("Keep the final LinkedIn text within 3,000 characters.");
  if (illustrative.test(source)) {
    if (!illustrativeOutput.test(post)) issues.push("Keep the example explicitly illustrative or hypothetical.");
    if (personalClaim.test(post)) issues.push("Do not present the illustrative scenario as something the author personally experienced.");
  } else if (!personalClaim.test(source) && personalClaim.test(post)) {
    issues.push("Do not invent a first-person experience, employer, team, or client for the author.");
  }
  return issues;
}

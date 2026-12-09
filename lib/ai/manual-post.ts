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

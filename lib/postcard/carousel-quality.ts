export const DAILY_CAROUSEL_LIMIT = 2;
export const DAILY_CAROUSEL_MIN_SCORE = 78;
export const DAILY_CAROUSEL_REVIEW_SCORE = 58;
export const DAILY_CAROUSEL_REPEAT_DAYS = 14;
export const CAROUSEL_CURATION_VERSION = 2;

export type CarouselIdeaType = "how-to" | "business-lesson" | "data" | "short-story" | "motivational-story";
export type CarouselQualityReview = {
  id: string;
  eligible: boolean;
  type: CarouselIdeaType;
  scores: {
    sourceQuality: number;
    evidenceDepth: number;
    professionalRelevance: number;
    carouselPotential: number;
    distinctiveness: number;
    timeliness: number;
  };
  summary: string;
  angle: string;
  reason: string;
  eventKey: string;
  evidenceQuotes: string[];
  totalScore: number;
};

export type VerifiedCarouselCandidate = {
  id: string;
  title: string;
  publisher: string;
  url: string;
  publishedAt: string | null;
  sourceText: string;
  review: CarouselQualityReview;
};

/** Keep independent, valid editorial reviews when a separate provider batch fails. */
export async function reviewCarouselBatches<T>(batches: T[][], review: (batch: T[], attempt: number) => Promise<{ reviews: CarouselQualityReview[]; reviewedCount: number }>) {
  const outcomes = await Promise.allSettled(batches.map(async batch => {
    try { return await review(batch, 0); }
    catch { return await review(batch, 1); }
  }));
  const completed = outcomes.flatMap(outcome => outcome.status === "fulfilled" ? [outcome.value] : []);
  return {
    reviews: completed.flatMap(batch => batch.reviews),
    reviewedCount: completed.reduce((count, batch) => count + batch.reviewedCount, 0),
    failedBatches: outcomes.length - completed.length,
  };
}

const typeSet = new Set<CarouselIdeaType>(["how-to", "business-lesson", "data", "short-story", "motivational-story"]);
const scoreRanges = {
  sourceQuality: [0, 20], evidenceDepth: [0, 25], professionalRelevance: [0, 20],
  carouselPotential: [0, 15], distinctiveness: [0, 10], timeliness: [0, 10],
} as const;

function normalizedText(value: string) {
  return value.normalize("NFKC").toLocaleLowerCase().replace(/&/g, " and ").replace(/[’‘]/g, "'")
    .replace(/[^\p{L}\p{N}]+/gu, " ").replace(/\s+/g, " ").trim();
}

export function canonicalCarouselUrl(value: string) {
  try {
    const url = new URL(value);
    url.hostname = url.hostname.toLowerCase().replace(/^www\./, "");
    url.hash = "";
    for (const key of [...url.searchParams.keys()]) if (/^(utm_|fbclid|gclid|ref$|source$)/i.test(key)) url.searchParams.delete(key);
    url.pathname = url.pathname.replace(/\/+$/, "") || "/";
    return url.toString().replace(/\/$/, "");
  } catch { return ""; }
}

function isVerbatimEvidence(quote: string, sourceText: string) {
  const normalizedQuote = normalizedText(quote);
  if (normalizedQuote.split(" ").length < 7) return false;
  return normalizedText(sourceText).includes(normalizedQuote);
}

export function parseCarouselQualityReviews(value: unknown, candidates: Array<{ id: string; sourceText: string }>): CarouselQualityReview[] {
  const rows = value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>).assessments : null;
  if (!Array.isArray(rows)) return [];
  const sources = new Map(candidates.map((candidate) => [candidate.id, candidate.sourceText]));
  const seen = new Set<string>();
  const parsed: CarouselQualityReview[] = [];
  for (const row of rows) {
    if (!row || typeof row !== "object" || Array.isArray(row)) continue;
    const item = row as Record<string, unknown>;
    if (typeof item.id !== "string" || !sources.has(item.id) || seen.has(item.id)) continue;
    seen.add(item.id);
    if (item.eligible !== true || typeof item.type !== "string" || !typeSet.has(item.type as CarouselIdeaType)) continue;
    const rawScores = item.scores && typeof item.scores === "object" && !Array.isArray(item.scores)
      ? item.scores as Record<string, unknown> : {};
    const scores = {} as CarouselQualityReview["scores"];
    let validScores = true;
    for (const [key, [min, max]] of Object.entries(scoreRanges)) {
      const score = rawScores[key];
      if (typeof score !== "number" || !Number.isInteger(score) || score < min || score > max) {
        validScores = false;
        break;
      }
      scores[key as keyof typeof scores] = score;
    }
    if (!validScores) continue;
    const summary = typeof item.summary === "string" ? item.summary.trim().slice(0, 700) : "";
    const angle = typeof item.angle === "string" ? item.angle.trim().slice(0, 300) : "";
    const reason = typeof item.reason === "string" ? item.reason.trim().slice(0, 360) : "";
    const eventKey = typeof item.eventKey === "string" ? normalizedText(item.eventKey).slice(0, 100) : "";
    const quotes = Array.isArray(item.evidenceQuotes)
      ? item.evidenceQuotes.filter((quote): quote is string => typeof quote === "string").map((quote) => quote.trim()).filter(Boolean).slice(0, 3)
      : [];
    if (summary.length < 90 || angle.length < 20 || reason.length < 20 || eventKey.length < 4 || quotes.length < 2) continue;
    const sourceText = sources.get(item.id)!;
    if (!quotes.every((quote) => isVerbatimEvidence(quote, sourceText))) continue;
    const totalScore = Object.values(scores).reduce((sum, score) => sum + score, 0);
    parsed.push({ id: item.id, eligible: true, type: item.type as CarouselIdeaType, scores, summary, angle, reason, eventKey, evidenceQuotes: quotes, totalScore });
  }
  return parsed;
}

function shingles(text: string) {
  const words = normalizedText(text).split(" ").filter((word) => word.length > 2);
  const result = new Set<string>();
  for (let index = 0; index < words.length - 3; index += 1) result.add(words.slice(index, index + 4).join(" "));
  return result;
}

function nearDuplicate(a: VerifiedCarouselCandidate, b: VerifiedCarouselCandidate) {
  if (canonicalCarouselUrl(a.url) === canonicalCarouselUrl(b.url)) return true;
  if (a.review.eventKey && a.review.eventKey === b.review.eventKey) return true;
  const left = shingles(a.sourceText);
  const right = shingles(b.sourceText);
  if (left.size < 6 || right.size < 6) return false;
  let shared = 0;
  for (const shingle of left) if (right.has(shingle)) shared += 1;
  return shared / Math.min(left.size, right.size) >= 0.22;
}

export function chooseDailyCarouselIdeas(candidates: VerifiedCarouselCandidate[], recentlyShown: Set<string>) {
  const ordered = [...candidates].sort((a, b) => b.review.totalScore - a.review.totalScore || (Date.parse(b.publishedAt || "") || 0) - (Date.parse(a.publishedAt || "") || 0));
  const selected: Array<VerifiedCarouselCandidate & { qualityBand: "strong" | "review" }> = [];
  const oldIds = recentlyShown;
  const alreadySelected = (candidate: VerifiedCarouselCandidate) => {
    const canonicalUrl = canonicalCarouselUrl(candidate.url);
    return oldIds.has(candidate.id) || (canonicalUrl && oldIds.has(canonicalUrl)) || oldIds.has(`event:${candidate.review.eventKey}`)
      || selected.some((item) => nearDuplicate(item, candidate));
  };
  const strongEnough = (candidate: VerifiedCarouselCandidate) => candidate.review.eligible
    && candidate.review.totalScore >= DAILY_CAROUSEL_MIN_SCORE
    && candidate.review.scores.sourceQuality >= 14
    && candidate.review.scores.evidenceDepth >= 17
    && candidate.review.scores.professionalRelevance >= 15
    && candidate.review.scores.carouselPotential >= 10
    && candidate.review.scores.distinctiveness >= 6;
  const reviewWorthy = (candidate: VerifiedCarouselCandidate) => candidate.review.eligible
    && candidate.review.totalScore >= DAILY_CAROUSEL_REVIEW_SCORE
    && candidate.review.scores.sourceQuality >= 12
    && candidate.review.scores.evidenceDepth >= 12
    && candidate.review.scores.professionalRelevance >= 12
    && candidate.review.scores.carouselPotential >= 7
    && candidate.review.scores.distinctiveness >= 4;

  // Fill the shortlist with candidates that clear the full editorial bar first.
  for (const candidate of ordered) {
    if (selected.length >= DAILY_CAROUSEL_LIMIT) break;
    if (!strongEnough(candidate) || alreadySelected(candidate)) continue;
    selected.push({ ...candidate, qualityBand: "strong" });
  }

  // When fewer than two candidates clear the full bar, show the strongest
  // source-verified alternatives that meet a lower minimum. The score stays
  // visible so the user can decide whether to continue to Carousel Studio.
  for (const candidate of ordered) {
    if (selected.length >= DAILY_CAROUSEL_LIMIT) break;
    if (!reviewWorthy(candidate) || alreadySelected(candidate)) continue;
    selected.push({ ...candidate, qualityBand: "review" });
  }
  return selected;
}

type ShortlistRefreshState = {
  status: "missing" | "building" | "ready" | "empty" | "failed";
  recommendations?: Array<{ qualityBand?: "strong" | "review" }>;
  errorCode?: string;
  updatedAt?: string;
};

export function shouldRefreshCarouselShortlist(shortlist: ShortlistRefreshState, now = Date.now(), staleAfterMs = 8 * 60 * 1000) {
  if (shortlist.status === "missing") return true;
  if (shortlist.status === "building") {
    const updatedAt = Date.parse(shortlist.updatedAt || "");
    return Number.isFinite(updatedAt) && now - updatedAt >= staleAfterMs;
  }
  if (shortlist.status === "empty") return !shortlist.errorCode?.startsWith(`carousel_v${CAROUSEL_CURATION_VERSION}_`);
  if (shortlist.status === "ready") return (shortlist.recommendations || []).some(item => !item.qualityBand);
  return false;
}

export function shouldReuseCarouselShortlist(status: ShortlistRefreshState["status"], recommendationCount: number, action: string) {
  return status === "ready" && recommendationCount > 0 && action !== "retry";
}

export function safeCarouselText(value: unknown) {
  if (typeof value !== "string") return "";
  const text = value.trim();
  if (/^a recent source-backed development\. review the linked reporting and identify the practical consequence before publishing\.?$/i.test(text)) return "";
  if (/^separate what the source confirms from interpretation; build the post around the decision, trade-off, or implication supported by the reporting\.?$/i.test(text)) return "";
  return text;
}

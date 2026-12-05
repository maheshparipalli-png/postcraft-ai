function normalizeAngle(value) {
  return value.toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim();
}

export function selectRecommendedAngle(angles, proposed) {
  if (!Array.isArray(angles) || !proposed || typeof proposed.angle !== "string") return null;
  const normalized = normalizeAngle(proposed.angle);
  if (!normalized) return null;
  const match = angles.find((item) => item?.angle && normalizeAngle(item.angle) === normalized);
  if (!match) return null;
  return {
    ...match,
    why: typeof proposed.why === "string" && proposed.why.trim() ? proposed.why.trim() : match.why,
  };
}

const STOP_WORDS = new Set([
  "about", "after", "again", "also", "among", "because", "being", "could",
  "does", "from", "have", "into", "just", "more", "most", "only", "over",
  "said", "same", "some", "than", "that", "their", "them", "then", "there",
  "these", "they", "this", "those", "through", "under", "very", "what",
  "when", "where", "which", "while", "with", "would", "your", "story",
  "report", "reports", "according", "should", "specific", "change", "changing",
  "thing", "things", "next", "less", "obvious", "implication", "practical",
  "consequence", "development", "developments", "angle", "perspective",
]);

function contentTerms(value) {
  return new Set(
    value.toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ")
      .split(/\s+/).filter((word) => word.length >= 4 && !STOP_WORDS.has(word) && !/^\d+$/.test(word)),
  );
}

function jaccardSimilarity(left, right) {
  const intersection = [...left].filter((word) => right.has(word)).length;
  const union = new Set([...left, ...right]).size;
  return union ? intersection / union : 1;
}

export function hasDistinctEditorialAngles(angles, sourceText) {
  if (!Array.isArray(angles) || angles.length < 3) return false;
  const sourceTerms = contentTerms(sourceText || "");
  const angleTerms = [];

  for (const item of angles.slice(0, 3)) {
    if (!item || typeof item.angle !== "string" || typeof item.why !== "string" || typeof item.evidence !== "string") return false;
    const angleStart = item.angle.trim().toLowerCase();
    if (angleStart.startsWith("what changed in") || angleStart.startsWith("the less obvious implication of") || angleStart.startsWith("what this could change next")) return false;
    const thesisTerms = contentTerms(item.angle + " " + item.why);
    const evidenceTerms = contentTerms(item.evidence);
    const groundedTerms = [...evidenceTerms].filter((term) => sourceTerms.has(term)).length;
    if (thesisTerms.size < 5 || evidenceTerms.size < 3 || groundedTerms < 2) return false;
    angleTerms.push(thesisTerms);
  }

  for (let i = 0; i < angleTerms.length; i += 1) {
    for (let j = i + 1; j < angleTerms.length; j += 1) {
      if (jaccardSimilarity(angleTerms[i], angleTerms[j]) > 0.68) return false;
    }
  }

  return true;
}

function termsOverlapSource(candidateTerms, sourceTerms) {
  return [...candidateTerms].filter((candidate) => [...sourceTerms].some((source) =>
    candidate === source || (Math.min(candidate.length, source.length) >= 6
      && (candidate.startsWith(source) || source.startsWith(candidate))),
  ));
}

export function selectSourceGroundedAngle(angles, proposed, sourceText) {
  if (!Array.isArray(angles) || !angles.length) return null;
  const sourceTerms = contentTerms(sourceText || "");
  const scored = angles.map((item) => {
    if (!item || typeof item.angle !== "string" || typeof item.why !== "string" || typeof item.evidence !== "string") {
      return { item, angleMatches: [], evidenceMatches: [], score: 0 };
    }
    const angleMatches = termsOverlapSource(contentTerms(item.angle), sourceTerms);
    const evidenceMatches = termsOverlapSource(contentTerms(item.evidence), sourceTerms);
    return { item, angleMatches, evidenceMatches, score: angleMatches.length * 2 + evidenceMatches.length };
  }).filter((entry) => entry.angleMatches.length >= 2 && entry.evidenceMatches.length >= 2);

  if (!scored.length) return null;
  const recommended = selectRecommendedAngle(angles, proposed);
  const recommendedMatch = recommended && scored.find((entry) => entry.item.angle === recommended.angle);
  if (recommendedMatch) return { ...recommendedMatch.item, why: recommended.why };
  scored.sort((a, b) => b.score - a.score);
  return scored[0].item;
}

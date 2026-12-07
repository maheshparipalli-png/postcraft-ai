// These functions are independent of the provider and network.
export function classifyCommentSource(post, sourceUrl, imageDataUrl) {
  const pasted = String(post || "").replace(/https?:\/\/[^\s]+/gi, "").trim();
  if (pasted && pasted !== "Image source") return { kind: "text", text: pasted };
  if (imageDataUrl) return { kind: "image" };
  if (sourceUrl) return { kind: "link" };
  return { kind: "missing" };
}
export function hasUnsupportedEvidenceClaim(comment, source) {
  const pattern = /\b(?:data|research|studies|evidence|statistics|surveys)\s+(?:has\s+|have\s+)?(?:shows?|proves?|finds?|found|demonstrates?|suggests?|indicates?|confirms?)\b/gi;
  return [...comment.matchAll(pattern)].some(match => !source.toLowerCase().includes(match[0].toLowerCase()));
}
export function rankReviewedComments(candidates, assessments) {
  if (!Array.isArray(assessments)) throw new Error("Quality reviewer returned no assessments");
  const result = new Map();
  for (const row of assessments) {
    if (!row || typeof row !== "object") continue;
    const id = Number(row.id), score = Number(row.score);
    if (!Number.isInteger(id) || !candidates[id - 1] || row.keep !== true || !Number.isFinite(score) || score < 7 || score > 10) continue;
    const candidate = candidates[id - 1];
    const reason = typeof row.reason === "string" ? row.reason.trim().slice(0,400) : "";
    const ranked = {...candidate, why_it_works: reason || candidate.why_it_works, rank_score: score};
    if (!result.has(id) || result.get(id).rank_score < score) result.set(id, ranked);
  }
  return [...result.values()].sort((a,b)=>b.rank_score-a.rank_score);
}

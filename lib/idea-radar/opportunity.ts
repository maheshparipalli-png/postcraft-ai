export type Candidate = { id: string; title: string; description?: string | null; sourceName?: string; sourceUrl?: string; publishedAt?: string | null };
export type Opportunity = { score: number; reason: string; method: "heuristic" | "ai" };
const clamp = (value: number) => Math.min(100, Math.max(0, Math.round(value)));
export function assessOpportunity(story: Candidate, now = Date.now()): Opportunity {
  const text = (story.title + " " + (story.description || "")).toLowerCase();
  const age = story.publishedAt ? Math.max(0, (now - Date.parse(story.publishedAt))/86400000) : NaN;
  const freshness = Number.isFinite(age) ? Math.max(0, 20 - age * 2) : 5;
  const relevance = /\b(ai|business|work|career|leadership|research|technology|market|customer|strategy|industry|skills|innovation|economy|team|management|productivity|policy|healthcare)\b/i.test(text) ? 25 : 12;
  const discussion = /\b(why|how|change|impact|risk|trade.off|challenge|debate|versus|decision|shift|future|cost|concern)\b/i.test(text) ? 22 : 10;
  const context = (story.description || "").trim().length >= 100 ? 18 : (story.description || "").trim().length >= 35 ? 12 : 2;
  const source = story.sourceUrl && /^https?:\/\//i.test(story.sourceUrl) ? 15 : 0;
  const score = clamp(relevance + discussion + freshness + context + source);
  const reason = [relevance === 25 ? "Professional relevance" : "Broader audience relevance", discussion === 22 ? "Discussion-worthy implications" : "Limited visible debate angle", context < 12 ? "Needs more source detail" : "Source context available"].join(" · ");
  return { score, reason, method: "heuristic" };
}
export function rankStories<T extends Candidate>(stories: T[], now = Date.now()) {
  return stories.map(story => ({ ...story, opportunity: assessOpportunity(story, now) })).sort((a,b) => b.opportunity.score - a.opportunity.score || (Date.parse(b.publishedAt || "") || 0) - (Date.parse(a.publishedAt || "") || 0));
}
export function missingAiAssessmentIds(ids: string[], assessments: Record<string, Opportunity>) {
  return ids.filter(id => !assessments[id]);
}
export function parseAiAssessments(value: unknown, ids: string[]): Record<string, Opportunity> {
  if (!Array.isArray(value)) return {};
  const allowed = new Set(ids);
  const result: Record<string, Opportunity> = {};
  for (const row of value) {
    if (!row || typeof row.id !== "string" || !allowed.has(row.id) || typeof row.score !== "number" || !Number.isFinite(row.score) || row.score < 0 || row.score > 100 || typeof row.reason !== "string" || !row.reason.trim()) continue;
    result[row.id] = { score: clamp(row.score), reason: row.reason.trim().slice(0, 260), method: "ai" };
  }
  return result;
}

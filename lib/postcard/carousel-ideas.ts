export type CarouselIdeaFormat = "process" | "event" | "story" | "data";
export type CarouselIdeaCandidate = { title: string; summary: string; source: string; url?: string };

const patterns: Record<CarouselIdeaFormat, RegExp> = {
  process: /\b(how to|step-by-step|steps?|framework|process|checklist|guide|playbook|method|workflow|principles?)\b/i,
  event: /\b(acquisition|launch|layoff|partnership|expansion|restructur|investment|funding|market entry|announced|business decision|company decision)\b/i,
  story: /\b(personal story|story of|journey|turning point|overcame|overcoming|survived|setback|struggle|struggled|challenge|challenged|failure|failed|breakthrough|milestone|decided to|chose to|from .{1,50} to .{1,50})\b/i,
  data: /\b(data|percent|%|study|survey|report|benchmark|compared|comparison|versus|\bvs\b|growth|revenue|users|million|billion|\d+(?:\.\d+)?\s?(?:%|percent|x|million|billion))\b/i,
};

export function carouselFormatScore(candidate: CarouselIdeaCandidate, format: CarouselIdeaFormat) {
  const text = `${candidate.title} ${candidate.summary}`;
  let score = patterns[format].test(text) ? 2 : 0;
  if (format === "event" && candidate.source === "Discover") score += 1;
  if (candidate.url) score += 1;
  if (candidate.summary.trim().length >= 180) score += 1;
  return score;
}

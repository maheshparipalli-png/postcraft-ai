export type CarouselIdeaFormat = "process" | "event" | "story" | "data";
export type CarouselIdeaCandidate = { title: string; summary: string; source: string; url?: string };

const editorialPlaceholders = [
  /^a recent source-backed development\. review the linked reporting and identify the practical consequence before publishing\.?$/i,
  /^separate what the source confirms from interpretation; build the post around the decision, trade-off, or implication supported by the reporting\.?$/i,
];

export function cleanCarouselIdeaText(value: unknown) {
  if (typeof value !== "string") return "";
  const text = value.trim();
  return editorialPlaceholders.some((pattern) => pattern.test(text)) ? "" : text;
}

const patterns: Record<CarouselIdeaFormat, RegExp> = {
  process: /\b(how to|step-by-step|steps?|framework|process|checklist|guide|playbook|method|workflow|principles?)\b/i,
  event: /\b(acquisition|launch|layoff|partnership|expansion|restructur|investment|funding|market entry|announced|business decision|company decision)\b/i,
  story: /\b(personal story|story of|journey|turning point|overcame|overcoming|survived|setback|struggle|struggled|failure|failed|decided to|chose to)\b/i,
  data: /\b(data|percent|%|study|survey|report|benchmark|compared|comparison|versus|\bvs\b|growth|revenue|users|million|billion|\d+(?:\.\d+)?\s?(?:%|percent|x|million|billion))\b/i,
};

export function carouselFormatScore(candidate: CarouselIdeaCandidate, format: CarouselIdeaFormat) {
  const text = `${candidate.title} ${candidate.summary}`;
  let score = patterns[format].test(text) ? 2 : 0;
  if (format === "story") {
    const subject = /\b(founder|employee|customer|engineer|athlete|worker|person|team|family|community|company)\b/i.test(text);
    const transition = patterns.story.test(text);
    const outcome = /\b(eventually|ultimately|result(?:ed)? in|led to|milestone|breakthrough|became|went on to|outcome|afterward)\b/i.test(text);
    score = transition && (subject || outcome) ? 2 : 0;
  }
  if (format === "event" && candidate.source === "Discover") score += 1;
  if (candidate.url) score += 1;
  if (candidate.summary.trim().length >= 180) score += 1;
  return score;
}

import { rankCategoryCandidates } from "@/lib/idea-radar/categories";

export type TrendMetadata = {
  score: number;
  label: "Trending" | "Rising" | "Fresh";
  sourceCount: number;
  relatedStoryCount: number;
  reason: string;
  topic: string;
};

const STOP_WORDS = new Set([
  "about","after","again","against","among","because","before","being","could","from","have","into",
  "more","most","over","should","that","their","there","these","they","this","through","under","what",
  "when","where","which","while","with","would","your","will","than","them","then","only","also","just",
  "how","why","the","and","for","are","was","were","has","had","its","not","you","but","can","new","now",
  "all","out","our","too","who","his","her","she","him","does","did","get","says","said","news","report","platform","enterprise","market","company","business","people","system","technology","research","product","work","world","future","change","changes",
  "study","finds","found","shows","could","may","might","one","two","three","first","latest","today","year","years",
]);

function terms(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .split(/\s+/)
    .filter((word) => word.length >= 4 && !STOP_WORDS.has(word));
}

function termSet(value: string) {
  return new Set(terms(value));
}

function similarity(a: Set<string>, b: Set<string>) {
  const intersection = [...a].filter((term) => b.has(term)).length;
  const union = new Set([...a, ...b]).size;
  return union ? intersection / union : 0;
}

function topicTerms(items: Array<{ title: string }>) {
  const frequency = new Map<string, number>();
  for (const item of items) {
    for (const term of new Set(terms(item.title))) frequency.set(term, (frequency.get(term) ?? 0) + 1);
  }
  return [...frequency.entries()]
    .filter(([, count]) => count >= Math.min(2, items.length))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([term]) => term);
}

function clusterFor(index: number, prepared: Array<{ title: string; sourceName: string; publishedAt: string | null; terms: Set<string> }>) {
  const item = prepared[index];
  return prepared.filter((other, otherIndex) => {
    if (otherIndex === index) return false;
    return similarity(item.terms, other.terms) >= 0.34;
  });
}

export function rankTrendSignals(items: Array<{
  title: string;
  summary?: string;
  sourceName: string;
  publishedAt: string | null;
}>, now = Date.now()) {
  const prepared = items.map((item) => ({
    ...item,
    terms: termSet(`${item.title} ${item.summary ?? ""}`),
  }));

  return prepared.map((item, index) => {
    const related = clusterFor(index, prepared);
    const cluster = [item, ...related];
    const sources = new Set(cluster.map((story) => story.sourceName));
    const recent24 = cluster.filter((story) => {
      const published = story.publishedAt ? new Date(story.publishedAt).getTime() : 0;
      return published > 0 && now - published <= 24 * 3_600_000;
    }).length;
    const recent72 = cluster.filter((story) => {
      const published = story.publishedAt ? new Date(story.publishedAt).getTime() : 0;
      return published > 0 && now - published <= 72 * 3_600_000;
    }).length;
    const published = item.publishedAt ? new Date(item.publishedAt).getTime() : 0;
    const ageHours = published ? Math.max(0, (now - published) / 3_600_000) : 999;

    const freshness = ageHours <= 6 ? 30 : ageHours <= 24 ? 25 : ageHours <= 48 ? 18 : ageHours <= 72 ? 10 : 4;
    const crossSource = Math.min(30, Math.max(0, sources.size - 1) * 15);
    const velocity = Math.min(25, recent24 * 6 + Math.max(0, recent72 - recent24) * 2);
    const volume = Math.min(15, Math.max(0, cluster.length - 1) * 5);
    const score = Math.round(Math.min(100, freshness + crossSource + velocity + volume));
    const label = score >= 60 ? "Trending" : score >= 40 ? "Rising" : "Fresh";
    const commonTerms = topicTerms(cluster);
    const topic = commonTerms.length ? commonTerms.join(" Ã‚Â· ") : item.title;

    let reason = "Fresh coverage from a monitored publisher.";
    if (sources.size >= 2 && recent24 >= 2) {
      reason = `${sources.size} publishers are covering a related topic, with ${recent24} stories in the last 24 hours.`;
    } else if (sources.size >= 2) {
      reason = `${sources.size} publishers are covering a related topic.`;
    } else if (recent24 >= 2) {
      reason = `${recent24} related stories appeared in the last 24 hours.`;
    } else if (recent72 >= 2) {
      reason = `${recent72} related stories appeared in the last 72 hours.`;
    }

    return {
      ...item,
      trend: {
        score,
        label,
        sourceCount: sources.size,
        relatedStoryCount: cluster.length,
        reason,
        topic,
      } satisfies TrendMetadata,
    };
  });
}

export function trendCategoryBoost(title: string, summary: string) {
  const candidates = rankCategoryCandidates({ title, summary });
  return candidates[0]?.category ?? "Interesting Stories";
}

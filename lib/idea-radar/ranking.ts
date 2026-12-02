export type TrendMetadata = {
  score: number;
  label: "Trending" | "Rising" | "Fresh";
  sourceCount: number;
  relatedStoryCount: number;
  reason: string;
};

const STOP_WORDS = new Set([
  "about","after","again","against","among","because","before","being","could","from","have","into",
  "more","most","over","should","that","their","there","these","they","this","through","under","what",
  "when","where","which","while","with","would","your","will","than","them","then","only","also","just",
  "how","why","what","the","and","for","are","was","were","has","had","its","not","you","but","can",
  "new","now","all","out","our","too","who","his","her","she","him","its","how","does","did","get",
]);

function terms(value: string) {
  return new Set(
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .split(/\s+/)
      .filter((word) => word.length >= 4 && !STOP_WORDS.has(word)),
  );
}

function similarity(a: Set<string>, b: Set<string>) {
  const intersection = [...a].filter((term) => b.has(term)).length;
  const union = new Set([...a, ...b]).size;
  return union ? intersection / union : 0;
}

export function rankTrendSignals(items: Array<{
  title: string;
  sourceName: string;
  publishedAt: string | null;
}>, now = Date.now()) {
  const prepared = items.map((item) => ({ ...item, terms: terms(item.title) }));

  return prepared.map((item) => {
    const related = prepared.filter((other) => {
      if (other.title === item.title) return false;
      return similarity(item.terms, other.terms) >= 0.42;
    });
    const sources = new Set([item.sourceName, ...related.map((other) => other.sourceName)]);
    const published = item.publishedAt ? new Date(item.publishedAt).getTime() : 0;
    const ageHours = published ? Math.max(0, (now - published) / 3_600_000) : 999;
    const freshness = ageHours <= 6 ? 40 : ageHours <= 24 ? 34 : ageHours <= 48 ? 27 : ageHours <= 72 ? 18 : 8;
    const sourceSignal = Math.min(40, sources.size * 20);
    const volumeSignal = Math.min(20, related.length * 5);
    const score = Math.round(Math.min(100, freshness + sourceSignal + volumeSignal));
    const label = score >= 70 ? "Trending" : score >= 50 ? "Rising" : "Fresh";

    return {
      ...item,
      trend: {
        score,
        label,
        sourceCount: sources.size,
        relatedStoryCount: related.length + 1,
        reason:
          sources.size >= 2
            ? `${sources.size} publishers are covering a related story cluster.`
            : "Fresh coverage from a monitored publisher; more cross-source confirmation is needed.",
      } satisfies TrendMetadata,
    };
  });
}

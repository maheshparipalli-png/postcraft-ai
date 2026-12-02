import { decodeXml, firstTag } from "@/lib/idea-radar/feed";
import { rankCategoryCandidates } from "@/lib/idea-radar/categories";

export type ExternalTrend = {
  query: string;
  newsTitle: string;
  newsUrl: string;
  newsSnippet: string;
  sourceName: string;
  publishedAt: string | null;
  approxTraffic: number;
  geo: string;
  rank: number;
};

function rawTag(xml: string, tag: string) {
  const match = new RegExp("<" + tag + "(?:\\s[^>]*)?>([\\s\\S]*?)</" + tag + ">", "i").exec(xml);
  return match ? match[1] : "";
}

function parseTraffic(value: string) {
  const digits = value.replace(/[^0-9]/g, "");
  return digits ? Number(digits) : 0;
}

export async function fetchGoogleTrends(geo = "IN") {
  const url = `https://trends.google.com/trending/rss?geo=${encodeURIComponent(geo)}`;
  const response = await fetch(url, {
    cache: "no-store",
    headers: { Accept: "application/rss+xml, application/xml, text/xml", "User-Agent": "Mozilla/5.0 (compatible; PostCraft-Idea-Radar/1.0)" },
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) throw new Error(`Google Trends returned HTTP ${response.status}`);

  const xml = await response.text();
  const blocks = Array.from(xml.matchAll(/<item(?:\s[^>]*)?>[\s\S]*?<\/item>/gi)).map((match) => match[0]);
  const trends: ExternalTrend[] = [];

  for (const [index, block] of blocks.entries()) {
    const query = firstTag(block, "title");
    const newsBlock = rawTag(block, "ht:news_item");
    const newsTitle = rawTag(newsBlock, "ht:news_item_title");
    const newsUrl = rawTag(newsBlock, "ht:news_item_url");
    const newsSnippet = rawTag(newsBlock, "ht:news_item_snippet");
    const sourceName = rawTag(newsBlock, "ht:news_item_source") || firstTag(block, "ht:picture_source") || "";
    const published = firstTag(block, "pubDate");
    const date = published ? new Date(published) : null;
    if (!query || !newsUrl || !/^https?:\/\//i.test(newsUrl)) continue;
    trends.push({
      query: decodeXml(query),
      newsTitle: decodeXml(newsTitle || query),
      newsUrl: decodeXml(newsUrl),
      newsSnippet: decodeXml(newsSnippet),
      sourceName: decodeXml(sourceName),
      publishedAt: date && !Number.isNaN(date.getTime()) ? date.toISOString() : null,
      approxTraffic: parseTraffic(firstTag(block, "ht:approx_traffic")),
      geo,
      rank: index + 1,
    });
  }

  const seen = new Set<string>();
  return trends.filter((trend) => {
    const key = trend.newsUrl || trend.query.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, 40);
}

export function scoreExternalTrend(trend: ExternalTrend) {
  const rankScore = Math.max(0, 30 - Math.min(29, trend.rank - 1));
  const trafficScore = trend.approxTraffic >= 500000 ? 40 : trend.approxTraffic >= 100000 ? 35 : trend.approxTraffic >= 50000 ? 30 : trend.approxTraffic >= 20000 ? 25 : trend.approxTraffic >= 10000 ? 20 : 15;
  const ageHours = trend.publishedAt ? Math.max(0, (Date.now() - new Date(trend.publishedAt).getTime()) / 3_600_000) : 24;
  const freshness = ageHours <= 6 ? 25 : ageHours <= 12 ? 20 : ageHours <= 24 ? 15 : 8;
  return Math.min(100, rankScore + trafficScore + freshness);
}

export function isProfessionalTrend(trend: ExternalTrend) {
  const candidates = rankCategoryCandidates({ title: trend.newsTitle || trend.query, summary: trend.newsSnippet });
  const top = candidates[0];
  if (!top || top.category === "Interesting Stories") return false;
  if (top.contentScore < 4) return false;
  const text = `${trend.query} ${trend.newsTitle} ${trend.newsSnippet}`.toLowerCase();
  const obviousNonProfessional = /\b(cricket|football|soccer|ipl|movie|movies|actor|actress|celebrity|gta|gaming|game|match|t20|test match|series|trailer)\b/i.test(text);
  return !obviousNonProfessional;
}

export function externalTrendMetadata(trend: ExternalTrend) {
  const score = scoreExternalTrend(trend);
  const label = score >= 70 ? "Trending" : score >= 50 ? "Rising" : "Fresh";
  return {
    score,
    label,
    topic: trend.query,
    reason: `${trend.query} is spiking in Google searches in ${trend.geo}. ${trend.approxTraffic ? `${trend.approxTraffic.toLocaleString()}+ approximate searches.` : ""}`.trim(),
  };
}

function tokenSet(value: string) {
  return new Set(value.toLowerCase().replace(/[^a-z0-9]+/g, " ").split(/\s+/).filter((word) => word.length >= 4));
}

export function matchExternalTrend(title: string, summary: string, trends: ExternalTrend[]) {
  const itemTerms = tokenSet(`${title} ${summary}`);
  let best: ExternalTrend | null = null;
  let bestScore = 0;
  for (const trend of trends) {
    const trendTerms = tokenSet(`${trend.query} ${trend.newsTitle}`);
    const intersection = [...trendTerms].filter((term) => itemTerms.has(term)).length;
    const score = intersection / Math.max(1, Math.min(6, trendTerms.size));
    if (score > bestScore && (intersection >= 2 || trendTerms.has(title.toLowerCase()))) {
      best = trend;
      bestScore = score;
    }
  }
  return best;
}

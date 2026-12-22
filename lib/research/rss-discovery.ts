import { publicFetch } from "@/lib/research/public-fetch";
import { parseFeed } from "@/lib/idea-radar/feed";
import type { ResearchItem } from "@/lib/research/news";
import type { ContentInterest } from "@/lib/content-interests";
import { decodeHtmlEntities } from "@/lib/text/decode-html";

type RssSource = {
  name: string;
  url: string;
  interests: ContentInterest[];
  baseUrl?: string;
};

// Curated publisher feeds are used only by Discover. Evergreen idea seeding
// remains independent and never imports these current stories.
const RSS_SOURCES: RssSource[] = [
  { name: "MIT Technology Review", url: "https://www.technologyreview.com/feed/", interests: ["AI & Technology", "Science", "Business"] },
  { name: "TechCrunch", url: "https://techcrunch.com/feed/", interests: ["AI & Technology", "Business", "Entrepreneurship", "Finance & Economy", "Marketing & Sales"] },
  { name: "Ars Technica", url: "https://feeds.arstechnica.com/arstechnica/index", interests: ["AI & Technology", "Science", "Business", "Healthcare", "Geopolitics"] },
  { name: "Harvard Business Review", url: "https://feeds.feedburner.com/harvardbusiness", baseUrl: "https://hbr.org/", interests: ["Business", "Leadership", "Entrepreneurship", "Career & Work", "Marketing & Sales", "Productivity"] },
  { name: "McKinsey Insights", url: "https://www.mckinsey.com/insights/rss", interests: ["Business", "Leadership", "Finance & Economy", "Career & Work", "Marketing & Sales", "Productivity"] },
  { name: "Google AI Blog", url: "https://blog.google/technology/ai/rss/", interests: ["AI & Technology", "Science", "Education"] },
  { name: "Google Research", url: "https://research.google/blog/rss/", interests: ["AI & Technology", "Science", "Healthcare", "Sustainability", "Education"] },
  { name: "Google DeepMind", url: "https://deepmind.google/blog/feed/basic/", interests: ["AI & Technology", "Science", "Education"] },
  { name: "Hugging Face Blog", url: "https://huggingface.co/blog/feed.xml", interests: ["AI & Technology", "Science", "Education", "Business"] },
  { name: "Google Research", url: "https://research.google/blog/rss/", interests: ["AI & Technology", "Science", "Healthcare", "Sustainability", "Education"] },
  { name: "Google DeepMind", url: "https://deepmind.google/blog/feed/basic/", interests: ["AI & Technology", "Science", "Education"] },
  { name: "Hugging Face Blog", url: "https://huggingface.co/blog/feed.xml", interests: ["AI & Technology", "Science", "Education", "Business"] },
  { name: "Microsoft Research", url: "https://www.microsoft.com/en-us/research/feed/", interests: ["AI & Technology", "Science", "Education", "Healthcare"] },
  { name: "OpenAI News", url: "https://openai.com/news/rss.xml", interests: ["AI & Technology", "Science", "Business", "Education"] },
  { name: "BBC World News", url: "https://feeds.bbci.co.uk/news/world/rss.xml", interests: ["Geopolitics"] },
  { name: "HubSpot Marketing", url: "https://blog.hubspot.com/marketing/rss.xml", interests: ["Marketing & Sales", "Business", "Entrepreneurship"] },
  { name: "WIRED AI", url: "https://www.wired.com/feed/tag/ai/latest/rss", interests: ["AI & Technology", "Science", "Business"] },
  { name: "BBC Technology", url: "https://feeds.bbci.co.uk/news/technology/rss.xml", interests: ["AI & Technology", "Science", "Business"] },
  { name: "The Verge", url: "https://www.theverge.com/rss/index.xml", interests: ["AI & Technology", "Science", "Business", "Marketing & Sales"] },
  { name: "NPR Technology", url: "https://feeds.npr.org/1019/rss.xml", interests: ["AI & Technology", "Science", "Business", "Healthcare"] },
  { name: "ScienceDaily AI", url: "https://www.sciencedaily.com/rss/computers_math/artificial_intelligence.xml", interests: ["AI & Technology", "Science", "Healthcare", "Education"] },
  { name: "BBC India", url: "https://feeds.bbci.co.uk/news/world/asia/india/rss.xml", interests: ["India", "Geopolitics"] },
  { name: "The Hindu National", url: "https://www.thehindu.com/news/national/feeder/default.rss", interests: ["India", "Business", "Healthcare", "Education"] },
  { name: "Carbon Brief", url: "https://www.carbonbrief.org/feed/", interests: ["Sustainability", "Science", "Finance & Economy", "Geopolitics"] },
  { name: "The Guardian Environment", url: "https://www.theguardian.com/environment/rss", interests: ["Sustainability", "Science", "Business", "Geopolitics"] },
];

const MAX_FEED_ITEMS = 15;
const MAX_AGE_DAYS = 14;

function canonicalUrl(value: string): string {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") return "";
    url.hash = "";
    for (const key of ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "gclid", "fbclid"]) {
      url.searchParams.delete(key);
    }
    return url.toString().replace(/\/$/, "");
  } catch {
    return "";
  }
}

function sourceHost(value: string): string {
  try {
    return new URL(value).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
}

function normalizedTitle(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function cleanSummary(value: string, title: string): string {
  let cleaned = decodeHtmlEntities(value.replace(/<[^>]*>/g, " "))
    .replace(/\s+/g, " ")
    .replace(/\uFFFD/g, "")
    .trim();
  if (cleaned.toLowerCase().startsWith(title.toLowerCase())) {
    cleaned = cleaned.slice(title.length).trim();
  }
  return cleaned.slice(0, 1200);
}

async function readSource(source: RssSource): Promise<{ items: ResearchItem[]; error?: string; available: boolean }> {
  try {
    const response = await publicFetch(source.url, {
      maxBytes: 2_000_000,
      headers: {
        Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml",
        "User-Agent": "PostCraft-Discover/1.0 (+https://www.ninety6ai.online/)",
      },
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error(`${source.name} returned HTTP ${response.status}`);
    const xml = await response.text();
    if (xml.length > 2_000_000) throw new Error(`${source.name} feed exceeded the size limit`);

    const parsed = parseFeed(xml, source.baseUrl || source.url);
    if (!parsed.length) throw new Error("Feed returned no readable stories (unsupported XML or empty feed).");
    const cutoff = Date.now() - MAX_AGE_DAYS * 24 * 60 * 60 * 1000;
    const items = parsed
      .slice(0, MAX_FEED_ITEMS)
      .map((item) => {
        const url = canonicalUrl(item.link);
        const publishedAt = item.publishedAt || "";
        const summary = cleanSummary(item.summary, item.title);
        const date = Date.parse(publishedAt);
        return {
          title: item.title.trim(),
          source: source.name || sourceHost(url),
          url,
          publishedAt,
          snippet: summary,
          score: Number.isFinite(date) ? Math.max(0, 336 - (Date.now() - date) / 3_600_000) : 0,
        };
      })
      .filter((item) => {
        const date = Date.parse(item.publishedAt);
        return Boolean(
          item.title.length >= 20 &&
          item.url &&
          item.snippet.length >= 40 &&
          Number.isFinite(date) &&
          date >= cutoff &&
          !/\b(sponsored|advertorial|press release|webinar|conference|summit)\b/i.test(`${item.title} ${item.snippet}`)
        );
      });
    return items.length
      ? { items, available: true }
      : { items, available: true, error: `Feed responded, but no stories passed the ${MAX_AGE_DAYS}-day freshness and quality filters.` };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.warn("Discover RSS source unavailable:", source.name, message);
    return { items: [], error: message, available: false };
  }
}

export async function discoverFromRss(interests: ContentInterest[]) {
  const selectedSources = RSS_SOURCES.filter((source) =>
    source.interests.some((interest) => interests.includes(interest)),
  );
  const settled = await Promise.all(selectedSources.map(async (source) => ({
    source,
    ...(await readSource(source)),
  })));

  const byUrl = new Map<string, ResearchItem & { interest: ContentInterest }>();
  const byTitle = new Map<string, string>();

  for (const { source, items } of settled) {
    for (const item of items) {
      const interest = source.interests.find((candidate) => interests.includes(candidate));
      if (!interest) continue;
      const urlKey = canonicalUrl(item.url).toLowerCase();
      const titleKey = normalizedTitle(item.title);
      if (!urlKey || !titleKey) continue;
      const existingUrl = byTitle.get(titleKey);
      const key = existingUrl || urlKey;
      const existing = byUrl.get(key);
      const tagged = { ...item, source: item.source || source.name, interest };
      if (!existing || tagged.snippet.length > existing.snippet.length) {
        byUrl.set(key, tagged);
        byTitle.set(titleKey, key);
      }
    }
  }

  const candidates = Array.from(byUrl.values())
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
    .slice(0, 40);
  const failedInterests = interests
    .filter((interest) => !settled.some(({ source, items }) => source.interests.includes(interest) && items.length > 0))
    .map((interest) => ({ interest, error: "No recent usable stories were available from the configured RSS publishers for this interest." }));

  const failedSources = settled
    .filter(({ available }) => !available)
    .map(({ source, error }) => ({ source: source.name, error: error || "Feed unavailable." }));
  const sourceHealth = settled.map(({ source, items, error, available }) => ({
    source: source.name,
    storiesFound: items.length,
    status: (!available ? "UNAVAILABLE" : error ? "NO_RECENT" : "OK") as "OK" | "NO_RECENT" | "UNAVAILABLE",
    error: error || null,
  }));

  return { candidates, failedInterests, failedSources, sourceHealth };
}

import { publicFetch } from "@/lib/research/public-fetch";
import type { ResearchItem } from "@/lib/research/news";
import type { ContentInterest } from "@/lib/content-interests";

export type YouTubeResearchItem = ResearchItem & { interest: ContentInterest };

const SEARCH_TERMS: Partial<Record<ContentInterest, string>> = {
  "AI & Technology": "artificial intelligence AI technology",
  Business: "business strategy innovation",
  Leadership: "leadership management workplace",
  Entrepreneurship: "entrepreneurship startup founders",
  "Career & Work": "future of work careers workplace",
  "Marketing & Sales": "marketing sales customer growth",
  Productivity: "productivity workflows automation",
  Education: "education learning skills",
  Science: "science research innovation",
  Healthcare: "healthcare medical innovation",
  Sustainability: "sustainability climate energy",
  "Finance & Economy": "economy finance business",
  Geopolitics: "geopolitics global affairs",
  India: "India technology business current affairs",
};

function decode(value: string) {
  return value.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
}

function xmlValue(xml: string, name: string) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const raw = xml.match(new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}\\s*>`, "i"))?.[1] ?? "";
  return decode(raw.replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, "$1").replace(/<[^>]*>/g, " ").trim());
}

function parseSearchFeed(xml: string, interest: ContentInterest): YouTubeResearchItem[] {
  return [...xml.matchAll(/<entry(?:\s[^>]*)?>([\s\S]*?)<\/entry\s*>/gi)].flatMap(([, entry]) => {
    const id = xmlValue(entry, "yt:videoId");
    const title = xmlValue(entry, "title");
    if (!/^[A-Za-z0-9_-]{6,20}$/.test(id) || !title) return [];
    const channel = xmlValue(entry, "name") || "YouTube creator";
    const publishedRaw = xmlValue(entry, "published");
    const publishedAt = publishedRaw && !Number.isNaN(Date.parse(publishedRaw)) ? new Date(publishedRaw).toISOString() : "";
    const ageHours = publishedAt ? (Date.now() - Date.parse(publishedAt)) / 3_600_000 : Number.POSITIVE_INFINITY;
    return [{
      title,
      source: "YouTube - " + channel,
      url: "https://www.youtube.com/watch?v=" + id,
      publishedAt,
      snippet: `${channel}${publishedAt ? ` | Published ${new Date(publishedAt).toLocaleDateString("en-IN")}` : ""}. Video discovered from YouTube search. Transcript verification is required before drafting.`,
      score: publishedAt ? Math.max(0, 336 - ageHours) + 20 : 20,
      interest,
    }];
  }).filter((item) => !item.publishedAt || Date.now() - Date.parse(item.publishedAt) <= 30 * 86_400_000);
}

function extractInitialData(html: string) {
  const marker = html.indexOf("ytInitialData");
  const start = marker >= 0 ? html.indexOf("{", marker) : -1;
  if (start < 0) return null;
  let depth = 0, inString = false, escaped = false;
  for (let i = start; i < html.length; i += 1) {
    const char = html[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') inString = false;
    } else if (char === '"') inString = true;
    else if (char === "{") depth += 1;
    else if (char === "}" && --depth === 0) {
      try { return JSON.parse(html.slice(start, i + 1)); } catch { return null; }
    }
  }
  return null;
}

function publishedDate(label: string): string {
  const match = label.toLowerCase().match(/(\d+)\s+(minutes?|mins?|hours?|hrs?|days?|weeks?|wks?|months?|mos?|years?|yrs?)\s+ago/);
  if (!match) return "";
  const amount = Number(match[1]);
  const rawUnit = match[2];
  const unit = rawUnit.startsWith("min") ? "minute" : rawUnit.startsWith("hr") || rawUnit.startsWith("hour") ? "hour" : rawUnit.startsWith("day") ? "day" : rawUnit.startsWith("wk") || rawUnit.startsWith("week") ? "week" : rawUnit.startsWith("mo") || rawUnit.startsWith("month") ? "month" : "year";
  const ms = amount * ({ minute: 60_000, hour: 3_600_000, day: 86_400_000, week: 604_800_000, month: 2_592_000_000, year: 31_536_000_000 } as const)[unit];
  return new Date(Date.now() - ms).toISOString();
}

type VideoResult = { id: string; title: string; channel: string; published: string; views: string; duration: string };

function collectVideos(value: unknown, output: VideoResult[]) {
  if (!value || typeof value !== "object") return;
  const record = value as Record<string, unknown>;
  const video = record.videoRenderer as Record<string, unknown> | undefined;
  if (video && typeof video.videoId === "string") {
    const title = (video.title as { runs?: Array<{ text?: string }> } | undefined)?.runs?.map((part) => part.text || "").join("") || "";
    const channel = (video.ownerText as { runs?: Array<{ text?: string }> } | undefined)?.runs?.map((part) => part.text || "").join("") || "YouTube creator";
    const published = (video.publishedTimeText as { simpleText?: string } | undefined)?.simpleText || "";
    const views = (video.viewCountText as { simpleText?: string } | undefined)?.simpleText || "";
    const duration = (video.lengthText as { simpleText?: string } | undefined)?.simpleText || "";
    if (title) output.push({ id: video.videoId, title: decode(title), channel: decode(channel), published, views, duration });
  }
  for (const child of Object.values(record)) {
    if (Array.isArray(child)) child.forEach((item) => collectVideos(item, output));
    else if (child && typeof child === "object") collectVideos(child, output);
  }
}

export async function discoverYouTubeVideos(interests: ContentInterest[], limit = 12): Promise<YouTubeResearchItem[]> {
  const selected = interests.map((interest) => ({ interest, terms: SEARCH_TERMS[interest] })).filter((item): item is { interest: ContentInterest; terms: string } => Boolean(item.terms)).slice(0, 6);
  const batches = await Promise.all(selected.map(async ({ interest, terms }) => {
    const url = "https://www.youtube.com/results?search_query=" + encodeURIComponent(terms);
    try {
      const response = await publicFetch(url, {
        headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36", Accept: "text/html" },
        maxBytes: 5_000_000, allowedHosts: ["www.youtube.com"], signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) throw new Error("YouTube search returned HTTP " + response.status);
      const html = await response.text();
      if (html.length > 5_000_000) throw new Error("YouTube search response exceeded the size limit");
      const data = extractInitialData(html);
      const videos: VideoResult[] = [];
      collectVideos(data, videos);
      if (!videos.length) {
        const feedUrl = "https://www.youtube.com/feeds/videos.xml?search_query=" + encodeURIComponent(terms);
        const feedResponse = await publicFetch(feedUrl, {
          headers: { "User-Agent": "PostCraft-Trends/1.0 (+https://www.ninety6ai.online/)", Accept: "application/atom+xml, application/xml, text/xml" },
          maxBytes: 2_000_000, allowedHosts: ["www.youtube.com"], signal: AbortSignal.timeout(10_000),
        });
        if (feedResponse.ok) return parseSearchFeed(await feedResponse.text(), interest).slice(0, 8);
      }
      return videos.map((video): YouTubeResearchItem => {
        const publishedAt = publishedDate(video.published);
        const ageHours = publishedAt ? (Date.now() - Date.parse(publishedAt)) / 3_600_000 : Number.POSITIVE_INFINITY;
        return {
          title: video.title,
          source: "YouTube - " + video.channel,
          url: "https://www.youtube.com/watch?v=" + video.id,
          publishedAt,
          snippet: [video.channel, video.published, video.duration ? "Duration: " + video.duration : "", video.views].filter(Boolean).join(" | ") + ". Video discovered from YouTube search. Transcript verification is required before drafting.",
          score: Math.max(0, 336 - ageHours) + 20,
          interest,
        };
      // YouTube search sometimes omits the relative publish label. Keep those
      // relevant results and let the UI label their date as unavailable instead
      // of making the whole provider appear empty.
      }).filter((item) => !item.publishedAt || Date.now() - Date.parse(item.publishedAt) <= 30 * 86_400_000).slice(0, 8);
    } catch (error) {
      console.warn("Discover YouTube search unavailable:", interest, error instanceof Error ? error.message : String(error));
      return [];
    }
  }));
  const seen = new Set<string>();
  return batches.flat().filter((item) => {
    if (seen.has(item.url)) return false;
    seen.add(item.url);
    return true;
  }).sort((a, b) => (b.score ?? 0) - (a.score ?? 0)).slice(0, limit);
}


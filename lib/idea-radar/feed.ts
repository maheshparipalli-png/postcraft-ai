export type FeedItem = {
  title: string;
  link: string;
  summary: string;
  publishedAt: string | null;
  sourceName?: string;
};

export function decodeXml(value: string) {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript\b[\s\S]*?<\/noscript>/gi, " ")
    .replace(/&nbsp;|&#160;|&#xA0;/gi, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#39;|&#x27;/gi, "'")
    .replace(/&ndash;|&#8211;/gi, "-")
    .replace(/&mdash;|&#8212;/gi, "-")
    .replace(/&hellip;|&#8230;/gi, "...")
    .replace(/&ldquo;|&#8220;|&rdquo;|&#8221;/gi, '"')
    .replace(/&lsquo;|&#8216;|&rsquo;|&#8217;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#([0-9]+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/<[^>]+>/g, " ")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}
function truncateSummary(value: string, maxLength = 1400) {
  const clean = decodeXml(value);
  if (clean.length <= maxLength) return clean;
  const boundary = clean.lastIndexOf(". ", maxLength);
  return (boundary > Math.floor(maxLength * 0.65) ? clean.slice(0, boundary + 1) : clean.slice(0, maxLength)).trim();
}
export function firstTag(xml: string, tag: string) {
  const match = new RegExp("<" + tag + "(?:\\s[^>]*)?>([\\s\\S]*?)</" + tag + ">", "i").exec(xml);
  return match ? decodeXml(match[1]) : "";
}

export function parseFeed(xml: string): FeedItem[] {
  const blocks = [
    ...Array.from(xml.matchAll(/<item(?:\s[^>]*)?>[\s\S]*?<\/item>/gi)).map((m) => m[0]),
    ...Array.from(xml.matchAll(/<entry(?:\s[^>]*)?>[\s\S]*?<\/entry>/gi)).map((m) => m[0]),
  ];

  return blocks.map((block) => {
    const title = firstTag(block, "title");
    const linkTag = /<link(?:\s[^>]*)?>([\s\S]*?)<\/link>/i.exec(block);
    const linkElements = Array.from(block.matchAll(/<link\b([^>]*)\/?\s*>/gi));
    const alternateLink = linkElements.find((match) => {
      const attributes = match[1];
      const rel = /\brel=["']([^"']+)["']/i.exec(attributes)?.[1]?.toLowerCase();
      return !rel || rel === "alternate";
    });
    const href = alternateLink
      ? /\bhref=["']([^"']+)["']/i.exec(alternateLink[1])?.[1]
      : undefined;
    const link = decodeXml(href || linkTag?.[1] || "");
    const summary = firstTag(block, "description") || firstTag(block, "summary") || firstTag(block, "content:encoded") || "";
    const published = firstTag(block, "pubDate") || firstTag(block, "published") || firstTag(block, "updated");
    const date = published ? new Date(published) : null;
    return {
      title: title.slice(0, 240),
      link,
      summary: truncateSummary(summary),
      publishedAt: date && !Number.isNaN(date.getTime()) ? date.toISOString() : null,
    };
  }).filter((item) => item.title && /^https?:\/\//i.test(item.link));
}

export async function fetchFeed(url: string) {
  let lastError: unknown;

  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      const response = await fetch(url, {
        cache: "no-store",
        headers: {
          Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml",
          "User-Agent": "Mozilla/5.0 (compatible; PostCraft-Idea-Radar/1.0; +https://www.ninety6ai.online/)",
        },
        signal: AbortSignal.timeout(12000),
      });
      if (!response.ok) throw new Error("Feed returned HTTP " + response.status);
      const items = parseFeed(await response.text());
      if (!items.length) throw new Error("Feed returned no readable stories.");
      return items;
    } catch (error) {
      lastError = error;
      if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }

  throw lastError instanceof Error ? lastError : new Error("Unable to fetch feed.");
}

export function normalizeTitle(title: string) {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim();
}

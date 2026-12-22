export type FeedItem = {
  title: string;
  link: string;
  summary: string;
  publishedAt: string | null;
};

function decodeXml(value: string) {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#39;|&#x27;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#([0-9]+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function firstTag(xml: string, tag: string) {
  const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = new RegExp("<(?:[\\w.-]+:)?" + escaped + "(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[\\w.-]+:)?" + escaped + "\\s*>", "i").exec(xml);
  return match ? decodeXml(match[1]) : "";
}

export function parseFeed(xml: string, baseUrl?: string): FeedItem[] {
  const blocks = [
    ...Array.from(xml.matchAll(/<(?:[\w.-]+:)?item(?:\s[^>]*)?>[\s\S]*?<\/(?:[\w.-]+:)?item\s*>/gi)).map((m) => m[0]),
    ...Array.from(xml.matchAll(/<(?:[\w.-]+:)?entry(?:\s[^>]*)?>[\s\S]*?<\/(?:[\w.-]+:)?entry\s*>/gi)).map((m) => m[0]),
  ];

  return blocks.map((block) => {
    const title = firstTag(block, "title");
    const linkTag = /<(?:[\w.-]+:)?link(?:\s[^>]*)?>([\s\S]*?)<\/(?:[\w.-]+:)?link>/i.exec(block);
    const linkElements = Array.from(block.matchAll(/<(?:[\w.-]+:)?link\b([^>]*)\/?\s*>/gi));
    const alternateLink = linkElements.find((match) => {
      const attributes = match[1];
      const rel = /\brel=["']([^"']+)["']/i.exec(attributes)?.[1]?.toLowerCase();
      return !rel || rel === "alternate";
    });
    const href = alternateLink
      ? /\bhref=["']([^"']+)["']/i.exec(alternateLink[1])?.[1]
      : undefined;
    let link = decodeXml(href || linkTag?.[1] || "");
    if (link && baseUrl) {
      try { link = new URL(link, baseUrl).toString(); } catch { link = ""; }
    }
    const summary = firstTag(block, "description") || firstTag(block, "summary") || firstTag(block, "encoded") || "";
    const published = firstTag(block, "pubDate") || firstTag(block, "published") || firstTag(block, "updated") || firstTag(block, "date");
    const date = published ? new Date(published) : null;
    return {
      title: title.slice(0, 240),
      link,
      summary: summary.slice(0, 3500),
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

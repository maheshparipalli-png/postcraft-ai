import { NextResponse } from "next/server";
import { discoverYouTubeVideos } from "@/lib/research/youtube-discovery";
import { publicFetch } from "@/lib/research/public-fetch";
import { decodeHtmlEntities } from "@/lib/text/decode-html";
import { isRegionalContent } from "@/lib/research/regional-content";
import { filterProfessionalProviderItems } from "@/lib/research/provider-quality";
import type { ContentInterest } from "@/lib/content-interests";

export const dynamic = "force-dynamic";
export const maxDuration = 45;

const mastodonTags = ["leadership", "startups", "research", "technology", "business"] as const;
const interests: ContentInterest[] = ["Leadership", "Entrepreneurship", "Science", "AI & Technology", "Business"];

function xmlText(value: string | undefined) {
  return decodeHtmlEntities(value ?? "")
    .replace(/<\s*br\s*\/?\s*>/gi, " ")
    .replace(/<\s*\/\s*p\s*>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tag(xml: string, name: string) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return xml.match(new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}\\s*>`, "i"))?.[1] ?? "";
}

async function mastodonItems(hashtag: string) {
  const source = `Mastodon · #${hashtag} (mastodon.social)`;
  try {
    const response = await publicFetch(`https://mastodon.social/tags/${hashtag}.rss`, {
      headers: { "User-Agent": "PostCraft-Trends/1.0 (+https://www.ninety6ai.online/)", Accept: "application/rss+xml, application/xml, text/xml" },
      maxBytes: 1_500_000, allowedHosts: ["mastodon.social"], signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const xml = await response.text();
    return [...xml.matchAll(/<(item|entry)(?:\s[^>]*)?>([\s\S]*?)<\/\1\s*>/gi)].flatMap(([, kind, body]) => {
      const snippet = xmlText(tag(body, "description") || tag(body, "summary") || tag(body, "content"));
      const title = xmlText(tag(body, "title")) || snippet.slice(0, 150);
      const atomLink = kind.toLowerCase() === "entry" ? body.match(/<link\b[^>]*href=["']([^"']+)["'][^>]*\/?\s*>/i)?.[1] : "";
      const url = decodeHtmlEntities(atomLink || xmlText(tag(body, "link")) || xmlText(tag(body, "guid"))).trim();
      const dateText = tag(body, "pubDate") || tag(body, "published") || tag(body, "updated");
      const date = dateText && !Number.isNaN(Date.parse(xmlText(dateText))) ? new Date(xmlText(dateText)).toISOString() : "";
      if (!title || !/^https:\/\//i.test(url)) return [];
      return [{ title, source, url, publishedAt: date, snippet: snippet.slice(0, 420), category: hashtag[0].toUpperCase() + hashtag.slice(1), provider: "Mastodon" as const }];
    }).slice(0, 12);
  } catch (error) {
    console.warn("Mastodon public hashtag feed unavailable:", hashtag, error instanceof Error ? error.message : String(error));
    return [];
  }
}

export async function GET() {
  const [youtubeResult, ...mastodonResults] = await Promise.allSettled([
    discoverYouTubeVideos(interests, 30),
    ...mastodonTags.map(mastodonItems),
  ]);
  const youtube = youtubeResult.status === "fulfilled" ? youtubeResult.value.map((item) => ({
    title: item.title, source: item.source, url: item.url, publishedAt: item.publishedAt,
    snippet: item.snippet, category: item.interest, provider: "YouTube" as const,
  })) : [];
  const mastodon = mastodonResults.flatMap((result) => result.status === "fulfilled" ? result.value : []);
  const regionalExcluded = [...youtube, ...mastodon].filter((item) => isRegionalContent(`${item.title} ${item.snippet}`)).length;
  const professionalItems = [...youtube, ...mastodon].filter((item) => !isRegionalContent(`${item.title} ${item.snippet}`));
  const items = filterProfessionalProviderItems(professionalItems)
    .sort((a, b) => (Date.parse(b.publishedAt) || 0) - (Date.parse(a.publishedAt) || 0));
  return NextResponse.json({ items, fetchedAt: new Date().toISOString(), providers: {
    youtube: { available: items.some((item) => item.provider === "YouTube"), count: items.filter((item) => item.provider === "YouTube").length, note: items.some((item) => item.provider === "YouTube") ? "Public YouTube search results; no API key required." : "No parseable professional English results were found in public YouTube search." },
    mastodon: { available: items.some((item) => item.provider === "Mastodon"), count: items.filter((item) => item.provider === "Mastodon").length, note: items.some((item) => item.provider === "Mastodon") ? "Public hashtag RSS feeds from mastodon.social." : "No usable professional English posts were parsed from public hashtag feeds." },
  }, regionalExcluded });
}

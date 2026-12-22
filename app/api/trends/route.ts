import { NextResponse } from "next/server";
import { decodeHtmlEntities } from "@/lib/text/decode-html";
import { isRegionalContent } from "@/lib/research/regional-content";

export const dynamic = "force-dynamic";

const RSS_URL = "https://trends.google.com/trending/rss?geo=IN";
const FEED_CATEGORIES = [
  "Autos and vehicles",
  "Business and finance",
  "Climate",
  "Entertainment",
  "Food and drink",
  "Games",
  "Health",
  "Hobbies and leisure",
  "Jobs and education",
  "Law and government",
  "Other",
  "Politics",
] as const;

type FeedCategory = (typeof FEED_CATEGORIES)[number];
type TrendNews = { title: string; url: string; source: string; picture: string };
type Trend = {
  title: string;
  traffic: string;
  startedAt: string | null;
  picture: string | null;
  pictureSource: string | null;
  category: FeedCategory;
  news: TrendNews[];
};

function cleanXmlText(value: string | undefined) {
  if (!value) return "";
  return decodeHtmlEntities(value.replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, "$1").trim()).trim();
}

function tag(xml: string, name: string) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return cleanXmlText(xml.match(new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}\\s*>`, "i"))?.[1]);
}

function categoryFor(text: string): FeedCategory {
  const value = text.toLocaleLowerCase("en-IN");
  const rules: Array<[FeedCategory, RegExp]> = [
    ["Autos and vehicles", /\b(car|cars|auto|automobile|vehicle|bike|motorcycle|suv|ev|electric vehicle|railway|train|flight|airport|airline)\b/],
    ["Business and finance", /\b(stock|stocks|market|sensex|nifty|finance|bank|banking|invest|investor|shares|company|business|economy|rupee|ipo|profit|revenue|crypto|bitcoin|trade|tax)\b/],
    ["Climate", /\b(climate|global warming|carbon|emissions|greenhouse|renewable|heatwave|drought|flood|cyclone|monsoon|pollution|weather)\b/],
    ["Entertainment", /\b(movie|film|cinema|actor|actress|celebrity|box office|music|song|singer|album|television|series|streaming|showbiz|award|trailer)\b/],
    ["Food and drink", /\b(food|drink|recipe|restaurant|chef|cuisine|coffee|tea|snack|meal|beverage|chocolate|nutrition)\b/],
    ["Games", /\b(game|gaming|gamer|playstation|xbox|nintendo|esports|video game|steam)\b/],
    ["Health", /\b(health|hospital|doctor|disease|medicine|medical|vaccine|treatment|patient|fitness|wellness|mental health)\b/],
    ["Jobs and education", /\b(job|jobs|career|employment|education|school|college|university|exam|student|teacher|recruitment|admission)\b/],
    ["Law and government", /\b(court|supreme court|high court|law|legal|government|minister|ministry|policy|bill|parliament|police|election commission|regulation)\b/],
    ["Politics", /\b(politic|election|vote|voting|party|campaign|prime minister|president|chief minister|mla|mp|parliament|opposition)\b/],
    ["Hobbies and leisure", /\b(hobby|hobbies|travel|tourism|holiday|vacation|festival|craft|photography|garden|gardening|leisure|event)\b/],
  ];
  return rules.find(([, pattern]) => pattern.test(value))?.[0] ?? "Other";
}

function parseItems(xml: string): Trend[] {
  return [...xml.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item\s*>/gi)].flatMap(([, itemXml]) => {
    const title = tag(itemXml, "title");
    if (!title) return [];
    const news = [...itemXml.matchAll(/<ht:news_item(?:\s[^>]*)?>([\s\S]*?)<\/ht:news_item\s*>/gi)]
      .map(([, newsXml]) => ({
        title: tag(newsXml, "ht:news_item_title"),
        url: tag(newsXml, "ht:news_item_url"),
        source: tag(newsXml, "ht:news_item_source"),
        picture: tag(newsXml, "ht:news_item_picture"),
      }))
      .filter((item) => item.title && /^https:\/\//i.test(item.url))
      .slice(0, 3);
    const startedAt = tag(itemXml, "pubDate");
    const date = startedAt && !Number.isNaN(Date.parse(startedAt)) ? new Date(startedAt).toISOString() : null;
    return [{
      title,
      traffic: tag(itemXml, "ht:approx_traffic") || "Not reported",
      startedAt: date,
      picture: /^https:\/\//i.test(tag(itemXml, "ht:picture")) ? tag(itemXml, "ht:picture") : null,
      pictureSource: tag(itemXml, "ht:picture_source") || null,
      category: categoryFor([title, ...news.map((item) => item.title)].join(" ")),
      news,
    }];
  });
}

export async function GET() {
  try {
    const response = await fetch(RSS_URL, {
      headers: { "User-Agent": "PostCraft-Trends/1.0 (+https://www.ninety6ai.online/)" },
      signal: AbortSignal.timeout(12_000),
      cache: "no-store",
    });
    if (!response.ok) throw new Error(`Google Trends RSS returned HTTP ${response.status}.`);
    const allTrends = parseItems(await response.text());
    if (!allTrends.length) throw new Error("Google Trends returned an empty or changed RSS feed.");
    const trends = allTrends.filter((trend) => !isRegionalContent([trend.title, ...trend.news.map((item) => item.title)].join(" ")));
    const counts = Object.fromEntries(FEED_CATEGORIES.map((category) => [category, trends.filter((trend) => trend.category === category).length]));
    return NextResponse.json({ trends, counts, total: trends.length, regionalExcluded: allTrends.length - trends.length, fetchedAt: new Date().toISOString(), sourceUrl: RSS_URL, categoryMode: "inferred" });
  } catch (error) {
    console.error("Google Trends RSS failed:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Google Trends RSS is temporarily unavailable. Please refresh in a moment." }, { status: 502 });
  }
}

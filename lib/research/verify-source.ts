import { publicFetch } from "@/lib/research/public-fetch";
export { assertPublicUrl } from "@/lib/research/public-fetch";
import { getYouTubeTranscript, isYouTubeUrl } from "@/lib/research/youtube-transcript";
import { extractJsonLdArticleBody } from "@/lib/research/article-content.mjs";

export type VerifiedSource = {
  verified: true;
  url: string;
  title: string;
  source: string;
  publishedAt: string;
  summary: string;
  content: string;
  contentSource: "article" | "youtube_transcript" | "youtube_description" | "youtube_metadata";
  transcriptStatus?: "available" | "processing" | "unavailable" | "failed";
  transcriptMethod?: "captions" | "asr" | "provider" | "none";
  transcriptConfidence?: "high" | "medium" | "low";
  transcriptLanguage?: string;
  transcriptJobId?: string;
};

function decodeHtml(value: string) {
  return value
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#x2F;/gi, "/")
    .replace(/&#x27;/gi, "'");
}

function cleanText(value: string) {
  return decodeHtml(value)
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractMeta(html: string, property: string) {
  const escaped = property.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const patterns = [
    new RegExp(
      `<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']+)["'][^>]*>`,
      "i",
    ),
    new RegExp(
      `<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${escaped}["'][^>]*>`,
      "i",
    ),
  ];

  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (match?.[1]) return cleanText(match[1]);
  }

  return "";
}

function extractTitle(html: string) {
  const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  return title?.[1] ? cleanText(title[1]) : "";
}

function extractDate(html: string) {
  const candidates = [
    extractMeta(html, "article:published_time"),
    extractMeta(html, "datePublished"),
    extractMeta(html, "publish-date"),
    extractMeta(html, "date"),
  ];

  for (const value of candidates) {
    if (/^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0, 10);
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString().slice(0, 10);
  }

  return "";
}

function extractPublication(html: string, url: string) {
  const candidates = [
    extractMeta(html, "og:site_name"),
    extractMeta(html, "application-name"),
    extractMeta(html, "publisher"),
  ];
  const publication = candidates.find(Boolean);
  if (publication) return publication;

  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

function extractJsonLdDescription(html: string) {
  const scripts = html.match(
    /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi,
  );

  if (!scripts) return "";

  for (const script of scripts) {
    const content = script
      .replace(/<script[^>]+type=["']application\/ld\+json["'][^>]*>/i, "")
      .replace(/<\/script>$/i, "")
      .trim();

    try {
      const parsed = JSON.parse(content);
      const items = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.["@graph"])
          ? parsed["@graph"]
          : [parsed];

      for (const item of items) {
        if (typeof item?.description === "string") {
          return cleanText(item.description);
        }
      }
    } catch {
      // Ignore malformed JSON-LD blocks.
    }
  }

  return "";
}

const genericGoogleNewsText =
  /comprehensive\s+up[-–—]to[-–—]date\s+news\s+coverage,\s+aggregated\s+from\s+sources\s+all\s+over\s+the\s+world\s+by\s+google\s+news/i;

const aggregatorHosts = new Set([
  "news.google.com",
  "google.com",
  "www.google.com",
  "bing.com",
  "www.bing.com",
  "news.yahoo.com",
  "yahoo.com",
  "www.yahoo.com",
]);

function hostnameOf(url: string) {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
}

function isAggregatorUrl(url: string) {
  const hostname = hostnameOf(url);
  return Boolean(hostname && aggregatorHosts.has(hostname));
}

function isAggregatorSource(source: string) {
  return /^(google news|bing news|yahoo news)$/i.test(source.trim());
}

function extractArticleContent(html: string) {
  const jsonLdArticleBody = extractJsonLdArticleBody(html);
  if (jsonLdArticleBody) return jsonLdArticleBody;
  const articleMatch = html.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i);
  const container = articleMatch?.[1] || html;
  const cleaned = container
    .replace(/<(script|style|nav|footer|aside|noscript|svg)[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<(?:br|p|div|li|h[1-6])\b[^>]*>/gi, " ") 
    .replace(/<\/[^>]+>/g, " ");

  const paragraphs = cleaned
    .split(/\s{2,}|\n+/)
    .map((value) => cleanText(value))
    .filter((value) => value.length >= 40)
    .filter((value, index, all) => all.findIndex((item) => item.toLowerCase() === value.toLowerCase()) === index);

  const content = paragraphs.join("\n\n").trim();
  if (content.length >= 200) return content.slice(0, 12000);

  return cleanText(cleaned).slice(0, 12000);
}

function extractSummary(html: string) {
  const candidates = [
    extractMeta(html, "og:description"),
    extractMeta(html, "description"),
    extractMeta(html, "twitter:description"),
    extractJsonLdDescription(html),
  ];

  return candidates.find(
    (value) => value.length >= 40 && !genericGoogleNewsText.test(value),
  ) ?? "";
}

export async function verifySourceUrl(url: string, options: { includeTranscript?: boolean; allowTranscriptProvider?: boolean } = {}): Promise<VerifiedSource> {
  const trimmedUrl = url.trim();
  if (!trimmedUrl) throw new Error("The original source URL is missing.");

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(trimmedUrl);
  } catch {
    throw new Error("The original source URL is invalid.");
  }

  if (isAggregatorUrl(parsedUrl.toString())) {
    throw new Error(
      "PostCraft received an aggregator URL instead of the original publisher article.",
    );
  }

  const response = await publicFetch(parsedUrl.href, {
    headers: {
      "User-Agent": "Mozilla/5.0 (compatible; PostCraftSourceVerifier/1.0)",
      Accept: "text/html,application/xhtml+xml",
    },
    maxBytes: 5_000_000,
    signal: AbortSignal.timeout(20_000),
  });

  if (!response.ok) {
    throw new Error(`The original source could not be opened. The site returned HTTP ${response.status}.`);
  }

  const finalUrl = response.url || parsedUrl.href;
  const html = await response.text();
  if (!html || html.length < 200) {
    throw new Error("The original source returned insufficient content.");
  }

  const title =
    extractMeta(html, "og:title") ||
    extractMeta(html, "twitter:title") ||
    extractTitle(html);

  const source = extractPublication(html, finalUrl);
  const summary = extractSummary(html);
  if (isYouTubeUrl(trimmedUrl) || isYouTubeUrl(finalUrl)) {
    if (options.includeTranscript === false) {
      return { verified: true, url: isYouTubeUrl(trimmedUrl) ? trimmedUrl : finalUrl,
        title, source: "YouTube", publishedAt: extractDate(html), summary,
        content: summary || title, contentSource: summary ? "youtube_description" : "youtube_metadata" };
    }
    const transcript = await getYouTubeTranscript(isYouTubeUrl(finalUrl) ? finalUrl : trimmedUrl, html, publicFetch, { allowProviderFallback: options.allowTranscriptProvider !== false });
    const usableTranscript = transcript.status === "available" && Boolean(transcript.text);

    return {
      verified: true,
      url: isYouTubeUrl(trimmedUrl) ? trimmedUrl : finalUrl,
      title,
      source: "YouTube",
      publishedAt: extractDate(html),
      summary,
      content: usableTranscript ? transcript.text! : summary || title,
      contentSource: usableTranscript
        ? "youtube_transcript"
        : summary
          ? "youtube_description"
          : "youtube_metadata",
      transcriptStatus: transcript.status,
      transcriptMethod: transcript.method,
      transcriptConfidence: transcript.confidence,
      transcriptLanguage: transcript.language,
      transcriptJobId: transcript.jobId,
    };
  }

  const content = extractArticleContent(html);

  const isAggregator =
    isAggregatorUrl(finalUrl) ||
    isAggregatorSource(source);

  if (!title || isAggregator || genericGoogleNewsText.test(summary)) {
    throw new Error(
      "PostCraft reached an aggregator page instead of the original article. The publisher source could not be verified.",
    );
  }

  return {
    verified: true,
    url: finalUrl,
    title,
    source,
    publishedAt: extractDate(html),
    summary,
    content: content || summary,
    contentSource: "article",
  };
}

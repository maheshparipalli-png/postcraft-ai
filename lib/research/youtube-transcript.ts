import { Buffer } from "node:buffer";

export type YouTubeTranscriptResult = {
  status: "available" | "processing" | "unavailable" | "failed";
  method: "captions" | "asr" | "provider" | "none";
  confidence: "high" | "medium" | "low";
  language?: string;
  text?: string;
  jobId?: string;
  error?: string;
};

const YOUTUBE_HOSTS = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be", "www.youtube-nocookie.com"]);

function decodeHtml(value: string) {
  return value
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&#x27;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#x2F;/gi, "/")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#([0-9]+);/g, (_, dec) => String.fromCodePoint(Number(dec)));
}

function cleanText(value: string) {
  return decodeHtml(value).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}

export function isYouTubeUrl(value: string) {
  try {
    const url = new URL(value);
    return YOUTUBE_HOSTS.has(url.hostname.toLowerCase());
  } catch {
    return false;
  }
}

export function extractYouTubeVideoId(value: string) {
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    if (host === "youtu.be") return url.pathname.slice(1).split("/")[0] || "";
    if (host === "youtube.com" || host === "www.youtube.com" || host === "m.youtube.com") {
      if (url.pathname === "/watch") return url.searchParams.get("v") || "";
      const parts = url.pathname.split("/").filter(Boolean);
      if (parts[0] === "shorts" || parts[0] === "embed" || parts[0] === "live") return parts[1] || "";
    }
  } catch {
    // Invalid URLs are handled by the caller.
  }
  return "";
}

function extractJsonObjectAfterMarker(html: string, marker: string) {
  const markerIndex = html.indexOf(marker);
  if (markerIndex < 0) return null;
  const start = html.indexOf("{", markerIndex + marker.length);
  if (start < 0) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let index = start; index < html.length; index += 1) {
    const char = html[index];

    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === '"') {
        inString = false;
      }
      continue;
    }

    if (char === '"') {
      inString = true;
    } else if (char === "{") {
      depth += 1;
    } else if (char === "}") {
      depth -= 1;
      if (depth === 0) {
        try {
          return JSON.parse(html.slice(start, index + 1));
        } catch {
          return null;
        }
      }
    }
  }

  return null;
}

function parsePlayerResponse(html: string) {
  return (
    extractJsonObjectAfterMarker(html, "ytInitialPlayerResponse =") ||
    extractJsonObjectAfterMarker(html, "ytInitialPlayerResponse")
  );
}

function normalizeTranscriptXml(xml: string) {
  const pieces: string[] = [];
  for (const match of xml.matchAll(/<text(?:\s[^>]*)?>([\s\S]*?)<\/text>/gi)) {
    const text = cleanText(match[1]);
    if (text) pieces.push(text);
  }

  const result = pieces
    .filter((value, index) => index === 0 || value.toLowerCase() !== pieces[index - 1].toLowerCase())
    .join(" ")
    .replace(/\s+([,.!?;:])/g, "$1")
    .trim();

  return result.length >= 200 ? result.slice(0, 50000) : "";
}

async function fetchCaptionTranscript(baseUrl: string) {
  const url = new URL(baseUrl);
  url.searchParams.set("fmt", "srv3");

  const response = await fetch(url.toString(), {
    headers: { "User-Agent": "Mozilla/5.0 (compatible; PostCraftYouTubeTranscript/1.0)" },
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
  });

  if (!response.ok) throw new Error("YouTube caption track returned HTTP " + response.status);
  const text = normalizeTranscriptXml(await response.text());
  if (!text) throw new Error("YouTube caption track contained no readable transcript.");
  return text;
}

async function fetchProviderTranscript(videoUrl: string): Promise<YouTubeTranscriptResult | null> {
  const apiKey = process.env.YOUTUBE_TRANSCRIPT_API_KEY?.trim();
  if (!apiKey) return null;

  const response = await fetch("https://www.youtubetranscript.dev/api/v2/transcribe", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + apiKey,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      video: videoUrl,
      mode: "auto",
      language: "en",
      format: { timestamp: true, paragraphs: true },
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail =
      typeof payload?.error === "string"
        ? payload.error
        : typeof payload?.message === "string"
          ? payload.message
          : "Transcript provider returned HTTP " + response.status;
    return { status: "failed", method: "provider", confidence: "low", error: detail };
  }

  const transcript = payload?.data?.transcript;
  const text = typeof transcript?.text === "string" ? transcript.text.trim() : "";
  const source = typeof transcript?.source === "string" ? transcript.source.toLowerCase() : "";

  if (text.length >= 200) {
    return {
      status: "available",
      method: source === "asr" ? "asr" : "provider",
      confidence: source === "asr" ? "medium" : "high",
      language: typeof transcript?.language === "string" ? transcript.language : undefined,
      text: text.slice(0, 50000),
    };
  }

  if (payload?.status === "processing" && typeof payload?.job_id === "string") {
    return {
      status: "processing",
      method: "asr",
      confidence: "medium",
      jobId: payload.job_id,
    };
  }

  return { status: "failed", method: "provider", confidence: "low", error: "Transcript provider returned no usable transcript." };
}

export async function getYouTubeTranscript(
  videoUrl: string,
  html: string,
): Promise<YouTubeTranscriptResult> {
  const videoId = extractYouTubeVideoId(videoUrl);
  if (!videoId) {
    return { status: "failed", method: "none", confidence: "low", error: "Unable to identify the YouTube video." };
  }

  try {
    const playerResponse = parsePlayerResponse(html);
    const tracks = playerResponse?.captions?.playerCaptionsTracklistRenderer?.captionTracks;
    if (Array.isArray(tracks) && tracks.length) {
      const preferred =
        tracks.find((track: any) => String(track?.languageCode || "").toLowerCase() === "en") ||
        tracks[0];
      if (typeof preferred?.baseUrl === "string") {
        try {
          const text = await fetchCaptionTranscript(preferred.baseUrl);
          return {
            status: "available",
            method: "captions",
            confidence: "high",
            language: preferred.languageCode || undefined,
            text,
          };
        } catch {
          // Continue to the configured provider before falling back to metadata.
        }
      }
    }
  } catch {
    // Continue to provider fallback.
  }

  const providerResult = await fetchProviderTranscript(videoUrl);
  if (providerResult) return providerResult;

  return {
    status: "unavailable",
    method: "none",
    confidence: "low",
    error: "No readable YouTube transcript was available. Metadata and description can still be used.",
  };
}

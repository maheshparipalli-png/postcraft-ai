import { publicFetch } from "./public-fetch.ts";

export type YouTubeTranscriptResult = {
  status: "available" | "processing" | "unavailable" | "failed";
  method: "captions" | "asr" | "provider" | "none";
  confidence: "high" | "medium" | "low";
  language?: string;
  text?: string;
  jobId?: string;
  error?: string;
};

type ProviderPayload = {
  status?: string;
  job_id?: string;
  error?: string;
  message?: string;
  data?: { transcript?: { text?: string; language?: string; source?: string } };
  transcript?: { text?: string; language?: string; source?: string };
};

const YOUTUBE_HOSTS = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be", "www.youtube-nocookie.com"]);
const PROVIDER_BASE_URL = "https://www.youtubetranscript.dev/api/v2";
const PROVIDER_HOST = new URL(PROVIDER_BASE_URL).hostname;
const PROVIDER_POLL_INTERVAL_MS = 2000;
const PROVIDER_MAX_POLL_MS = 20000;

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

function normalizeTranscript(value: unknown) {
  if (typeof value !== "string") return "";
  return cleanText(value).replace(/\s+([,.!?;:])/g, "$1").slice(0, 50000);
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
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') inString = true;
    else if (char === "{") depth += 1;
    else if (char === "}") {
      depth -= 1;
      if (depth === 0) {
        try { return JSON.parse(html.slice(start, index + 1)); }
        catch { return null; }
      }
    }
  }
  return null;
}

function parsePlayerResponse(html: string) {
  return extractJsonObjectAfterMarker(html, "ytInitialPlayerResponse =") ||
    extractJsonObjectAfterMarker(html, "ytInitialPlayerResponse");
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

async function fetchCaptionTranscript(baseUrl: string, fetchSource: typeof publicFetch) {
  const url = new URL(baseUrl);
  url.searchParams.set("fmt", "srv3");
  const response = await fetchSource(url.toString(), {
    allowedHosts: ["www.youtube.com", "youtube.com"],
    headers: {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36",
      Accept: "text/xml, application/xml, */*",
      Referer: "https://www.youtube.com/",
    },
    maxBytes: 2_000_000, allowRedirects: false,
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error("YouTube caption track returned HTTP " + response.status);
  const text = normalizeTranscriptXml(await response.text());
  if (!text) throw new Error("YouTube caption track contained no readable transcript.");
  return text;
}

function mapProviderTranscript(payload: ProviderPayload): YouTubeTranscriptResult | null {
  const transcript = payload?.data?.transcript || payload?.transcript;
  const text = normalizeTranscript(transcript?.text);
  if (text.length >= 200) {
    const source = String(transcript?.source || "").toLowerCase();
    return {
      status: "available",
      method: source === "asr" ? "asr" : "provider",
      confidence: source === "asr" ? "medium" : "high",
      language: typeof transcript?.language === "string" ? transcript.language : undefined,
      text,
    };
  }
  return null;
}

async function fetchProviderTranscript(videoId: string, fetchSource: typeof publicFetch): Promise<YouTubeTranscriptResult | null> {
  const apiKey = process.env.YOUTUBE_TRANSCRIPT_API_KEY?.trim();
  if (!apiKey) return null;

  const headers = {
    Authorization: "Bearer " + apiKey,
    "Content-Type": "application/json",
    Accept: "application/json",
  };

  let response: Response;
  try {
    response = await fetchSource(PROVIDER_BASE_URL + "/transcribe", {
      method: "POST",
      headers,
      body: JSON.stringify({
        video: videoId,
        mode: "auto",
        language: "en",
        format: { timestamp: true, paragraphs: true },
      }),
      maxBytes: 2_000_000, allowRedirects: false, allowedHosts: [PROVIDER_HOST],
      signal: AbortSignal.timeout(20000),
    });
  } catch (error) {
    return { status: "failed", method: "provider", confidence: "low", error: error instanceof Error ? error.message : "Transcript provider request failed." };
  }

  const payload = await response.json().catch(() => ({})) as ProviderPayload;
  if (!response.ok) {
    return {
      status: "failed", method: "provider", confidence: "low",
      error: typeof payload.error === "string" ? payload.error : typeof payload.message === "string" ? payload.message : "Transcript provider returned HTTP " + response.status,
    };
  }

  const immediate = mapProviderTranscript(payload);
  if (immediate) return immediate;

  if (payload.status !== "processing" || typeof payload.job_id !== "string" || !payload.job_id.trim()) {
    return { status: "failed", method: "provider", confidence: "low", error: "Transcript provider returned no usable transcript or job ID." };
  }

  const jobId = payload.job_id;
  const deadline = Date.now() + PROVIDER_MAX_POLL_MS;
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, PROVIDER_POLL_INTERVAL_MS));
    let pollResponse: Response;
    try {
      pollResponse = await fetchSource(`${PROVIDER_BASE_URL}/jobs/${encodeURIComponent(jobId)}?include_segments=true&include_paragraphs=true`, {
        headers: { Authorization: headers.Authorization, Accept: headers.Accept },
        maxBytes: 2_000_000, allowRedirects: false, allowedHosts: [PROVIDER_HOST],
        signal: AbortSignal.timeout(10000),
      });
    } catch {
      continue;
    }
    const job = await pollResponse.json().catch(() => ({})) as ProviderPayload;
    if (pollResponse.status === 202 || job.status === "processing") continue;
    if (!pollResponse.ok) {
      return { status: "failed", method: "provider", confidence: "low", jobId, error: typeof job.error === "string" ? job.error : "Transcript job polling failed with HTTP " + pollResponse.status };
    }
    const completed = mapProviderTranscript(job);
    if (completed) return { ...completed, jobId };
    if (job.status === "failed" || job.status === "cancelled") {
      return { status: "failed", method: "provider", confidence: "low", jobId, error: typeof job.error === "string" ? job.error : "Transcript provider job failed." };
    }
  }

  return { status: "processing", method: "asr", confidence: "medium", jobId, error: "Transcript is still processing. Retry source verification to retrieve the completed transcript." };
}

export async function getYouTubeTranscript(videoUrl: string, html: string, fetchSource = publicFetch, options: { allowProviderFallback?: boolean } = {}): Promise<YouTubeTranscriptResult> {
  const videoId = extractYouTubeVideoId(videoUrl);
  if (!videoId) {
    return { status: "failed", method: "none", confidence: "low", error: "Unable to identify the YouTube video." };
  }

  const playerResponse = parsePlayerResponse(html);
  const tracks = playerResponse?.captions?.playerCaptionsTracklistRenderer?.captionTracks;
  if (Array.isArray(tracks) && tracks.length) {
    const orderedTracks = [...tracks].sort((a: { languageCode?: string }, b: { languageCode?: string }) =>
      Number(String(b?.languageCode || "").toLowerCase() === "en") - Number(String(a?.languageCode || "").toLowerCase() === "en"),
    );
    for (const track of orderedTracks) {
      if (typeof track?.baseUrl !== "string") continue;
      try {
        const text = await fetchCaptionTranscript(track.baseUrl, fetchSource);
        return { status: "available", method: "captions", confidence: "high", language: track.languageCode || undefined, text };
      } catch {
        // Try the next advertised caption language before invoking paid ASR fallback.
      }
    }
  }

  if (options.allowProviderFallback !== false) {
    const providerResult = await fetchProviderTranscript(videoId, fetchSource);
    if (providerResult) return providerResult;
  }

  return {
    status: "unavailable", method: "none", confidence: "low",
    error: options.allowProviderFallback === false
      ? "No usable public caption track is available. A paid transcript provider was not called."
      : process.env.YOUTUBE_TRANSCRIPT_API_KEY?.trim()
      ? "YouTube captions were unavailable and the transcript provider did not return a transcript."
      : "YouTube captions were unavailable and YOUTUBE_TRANSCRIPT_API_KEY is not configured. Metadata and description can still be used.",
  };
}

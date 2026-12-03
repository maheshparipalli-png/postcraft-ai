import { verifySourceUrl } from "@/lib/research/verify-source";

export type PostCardSource = {
  type: "url" | "youtube" | "x" | "instagram" | "text";
  title: string;
  source: string;
  url?: string;
  content: string;
};

function youtubeId(url: string) {
  try {
    const parsed = new URL(url);
    if (parsed.hostname === "youtu.be") return parsed.pathname.slice(1).split("/")[0] || "";
    if (parsed.hostname.endsWith("youtube.com")) {
      if (parsed.pathname === "/watch") return parsed.searchParams.get("v") || "";
      const parts = parsed.pathname.split("/").filter(Boolean);
      if (parts[0] === "shorts" || parts[0] === "embed") return parts[1] || "";
    }
  } catch {}
  return "";
}

function decode(value: string) {
  return value.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
}

async function youtubeSource(url: string): Promise<PostCardSource> {
  const id = youtubeId(url);
  if (!id) throw new Error("That does not look like a valid YouTube URL.");

  const page = await fetch(`https://www.youtube.com/watch?v=${encodeURIComponent(id)}`, {
    cache: "no-store",
    headers: { "User-Agent": "Mozilla/5.0", "Accept-Language": "en-US,en;q=0.9" },
    signal: AbortSignal.timeout(12000),
  });
  if (!page.ok) throw new Error("YouTube could not be reached right now.");

  const html = await page.text();
  const titleMatch = html.match(/<title>([\s\S]*?)<\/title>/i);
  const title = decode(titleMatch?.[1] || "YouTube video").replace(/\s*-s*YouTube\s*$/i, "").trim();

  const captionMatch = html.match(/"captionTracks":(\[[\s\S]*?\])[,}]/);
  if (!captionMatch) {
    throw new Error("This YouTube video does not expose a usable transcript. Try pasting the transcript or article text instead.");
  }

  let tracks: Array<{ baseUrl?: string; languageCode?: string }> = [];
  try {
    tracks = JSON.parse(captionMatch[1].replace(/\\u0026/g, "&"));
  } catch {
    throw new Error("YouTube transcript data could not be parsed.");
  }

  const track = tracks.find((item) => item.languageCode?.startsWith("en")) || tracks[0];
  if (!track?.baseUrl) throw new Error("No usable YouTube transcript was found.");

  const transcriptResponse = await fetch(track.baseUrl, {
    cache: "no-store",
    signal: AbortSignal.timeout(12000),
  });
  if (!transcriptResponse.ok) throw new Error("YouTube transcript could not be downloaded.");

  const xml = await transcriptResponse.text();
  const content = Array.from(xml.matchAll(/<text[^>]*>([\s\S]*?)<\/text>/g))
    .map((match) => decode(match[1]).replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join(" ");

  if (content.length < 120) throw new Error("The YouTube transcript is too short to create a reliable LinkedIn post.");

  return { type: "youtube", title, source: "YouTube", url, content: content.slice(0, 30000) };
}

export async function resolvePostCardSource(input: {
  url?: string;
  text?: string;
  title?: string;
}): Promise<PostCardSource> {
  const url = input.url?.trim() || "";
  const text = input.text?.trim() || "";

  if (url) {
    const yt = youtubeId(url);
    if (yt) return youtubeSource(url);

    let hostname = "";
    try { hostname = new URL(url).hostname.toLowerCase().replace(/^www\\./, ""); } catch {}
    const socialType = hostname === "x.com" || hostname === "twitter.com" ? "x" : hostname === "instagram.com" ? "instagram" : "url";

    const verified = await verifySourceUrl(url);
    if ((socialType === "x" || socialType === "instagram") && verified.content.trim().length < 80) {
      throw new Error(`PostCraft could not extract enough public content from this ${socialType === "x" ? "X" : "Instagram"} URL. Paste the post text or upload the media instead.`);
    }
    return {
      type: socialType,
      title: verified.title || input.title?.trim() || "Source",
      source: verified.source || "Web",
      url: verified.url || url,
      content: verified.content.slice(0, 30000),
    };
  }

  if (text) {
    return {
      type: "text",
      title: input.title?.trim() || text.split(/\r?\n/).map((line) => line.trim()).find(Boolean)?.slice(0, 180) || "Pasted source",
      source: "Pasted content",
      content: text.slice(0, 30000),
    };
  }

  throw new Error("Paste text or add a URL to begin.");
}

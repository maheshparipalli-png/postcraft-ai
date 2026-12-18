import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { verifySourceUrl } from "@/lib/research/verify-source";
import { isYouTubeUrl } from "@/lib/research/youtube-transcript";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
  let body: { url?: unknown };
  try { body = await request.json() as { url?: unknown }; } catch { return NextResponse.json({ error: "Invalid YouTube source request." }, { status: 400 }); }
  const url = typeof body.url === "string" ? body.url.trim() : "";
  if (url.length > 2048 || !isYouTubeUrl(url)) return NextResponse.json({ error: "Enter a valid YouTube video URL." }, { status: 400 });
  try {
    const source = await verifySourceUrl(url, { includeTranscript: true, allowTranscriptProvider: false });
    return NextResponse.json({
      source: {
        url: source.url,
        title: source.title.slice(0, 300),
        summary: source.summary.slice(0, 3000),
        researchText: source.content.slice(0, 8000),
        contentSource: source.contentSource,
        transcriptStatus: source.transcriptStatus ?? "unavailable",
      },
      notice: "Used only public page metadata and, when available, captions. No video file was downloaded. Any script generated from this research must be original.",
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not verify this YouTube source.";
    return NextResponse.json({ error: message }, { status: 422, headers: { "Cache-Control": "no-store" } });
  }
}

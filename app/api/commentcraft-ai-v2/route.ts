import { NextResponse } from "next/server";

const MAX_POST_CHARS = 60_000;
const MAX_IMAGE_DATA_CHARS = 5_000_000;

export async function POST(request: Request) {
  try {
    const supabaseUrl = process.env.COMMENT_SUPABASE_URL || process.env.NEXT_PUBLIC_COMMENT_SUPABASE_URL;
    const anonKey = process.env.COMMENT_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_COMMENT_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_COMMENT_SUPABASE_PUBLISHABLE_KEY;

    if (!supabaseUrl || !anonKey) {
      return NextResponse.json({ error: "Comment Intelligence V2 is not configured on the server." }, { status: 500 });
    }

    const body = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
    }

    const post = typeof body.post === "string" ? body.post : "";
    const imageDataUrl = typeof body.imageDataUrl === "string" ? body.imageDataUrl : "";
    if ((!post.trim() && !imageDataUrl) || post.length > MAX_POST_CHARS) {
      return NextResponse.json({ error: "Please provide post text, a link, or an image containing the post." }, { status: 400 });
    }
    if (imageDataUrl) {
      if (!/^data:image\/(png|jpeg|jpg|webp);base64,/i.test(imageDataUrl)) {
        return NextResponse.json({ error: "Unsupported image format. Please use PNG, JPG, JPEG, or WebP." }, { status: 400 });
      }
      if (imageDataUrl.length > MAX_IMAGE_DATA_CHARS) {
        return NextResponse.json({ error: "The image is too large. Please use a smaller image." }, { status: 413 });
      }
    }

    const endpoint = `${supabaseUrl.replace(/\/$/, "")}/functions/v1/commentcraft-ai-v2`;
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: anonKey,
        Authorization: `Bearer ${anonKey}`,
      },
      body: JSON.stringify(body),
      cache: "no-store",
    });

    const text = await response.text();
    let data: unknown = {};
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      data = { error: text || "The Comment Intelligence V2 service returned an invalid response." };
    }

    if (!response.ok) {
      const error = typeof data === "object" && data !== null && "error" in data && typeof data.error === "string"
        ? data.error
        : "Comment Intelligence V2 could not complete the analysis.";
      return NextResponse.json({ error }, { status: response.status });
    }

    return NextResponse.json(data, {
      headers: response.headers.get("x-request-id")
        ? { "X-Request-ID": response.headers.get("x-request-id")! }
        : undefined,
    });
  } catch (error) {
    console.error("Comment Intelligence V2 proxy error:", error);
    return NextResponse.json(
      { error: "Comment Intelligence V2 could not complete the analysis." },
      { status: 502 }
    );
  }
}

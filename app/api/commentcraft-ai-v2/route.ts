import { NextResponse } from "next/server";

const MAX_POST_CHARS = 60_000;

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

    if (typeof body.post !== "string" || !body.post.trim() || body.post.length > MAX_POST_CHARS) {
      return NextResponse.json({ error: "Please provide a post between 1 and 60,000 characters." }, { status: 400 });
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

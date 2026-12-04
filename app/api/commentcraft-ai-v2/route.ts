import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

const MAX_POST_CHARS = 60_000;
const MAX_IMAGE_DATA_CHARS = 3_500_000;
const MAX_SOURCE_URL_CHARS = 2_000;

export async function POST(request: Request) {
  try {
    const supabaseUrl =
      process.env.COMMENT_SUPABASE_URL ||
      process.env.NEXT_PUBLIC_COMMENT_SUPABASE_URL;
    const anonKey =
      process.env.COMMENT_SUPABASE_ANON_KEY ||
      process.env.NEXT_PUBLIC_COMMENT_SUPABASE_ANON_KEY ||
      process.env.NEXT_PUBLIC_COMMENT_SUPABASE_PUBLISHABLE_KEY;

    if (!supabaseUrl || !anonKey) {
      return NextResponse.json(
        { error: "Comment Intelligence V2 is not configured on the server." },
        { status: 500 }
      );
    }

    // Enforce authentication here as well as in the application proxy.
    const supabase = await createClient();
    const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
    const userId = claimsData?.claims?.sub;
    if (claimsError || typeof userId !== "string" || !userId) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }

    // getClaims verifies the cookie-backed token; forward that session's JWT.
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    const accessToken = sessionData.session?.access_token;
    if (sessionError || !accessToken) {
      return NextResponse.json(
        { error: "Your session has expired. Please sign in again." },
        { status: 401 }
      );
    }

    const body = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
    }

    const post = typeof body.post === "string" ? body.post.trim() : "";
    const imageDataUrl = typeof body.imageDataUrl === "string" ? body.imageDataUrl : "";
    const sourceUrl = typeof body.sourceUrl === "string" ? body.sourceUrl.trim() : "";
    if (!post && !imageDataUrl && !sourceUrl) {
      return NextResponse.json(
        { error: "Please provide post text, an image, or a public link." },
        { status: 400 }
      );
    }
    if (post.length > MAX_POST_CHARS) {
      return NextResponse.json(
        { error: "Please keep the post under 60,000 characters." },
        { status: 400 }
      );
    }
    if (
      imageDataUrl &&
      (!/^data:image\/(?:png|jpe?g|webp|gif);base64,/i.test(imageDataUrl) ||
        imageDataUrl.length > MAX_IMAGE_DATA_CHARS)
    ) {
      return NextResponse.json(
        { error: "The image is too large or is not a supported image format." },
        { status: 413 }
      );
    }
    if (
      sourceUrl.length > MAX_SOURCE_URL_CHARS ||
      (sourceUrl && !/^https?:\/\//i.test(sourceUrl))
    ) {
      return NextResponse.json(
        { error: "Please provide a valid public http or https link." },
        { status: 400 }
      );
    }

    const endpoint = `${supabaseUrl.replace(/\/$/, "")}/functions/v1/commentcraft-ai-v2`;
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: anonKey,
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        ...body,
        post: post || "Image source",
        imageDataUrl: imageDataUrl || undefined,
        sourceUrl: sourceUrl || undefined,
      }),
      cache: "no-store",
    });

    const responseText = await response.text();
    let data: unknown = {};
    try {
      data = responseText ? JSON.parse(responseText) : {};
    } catch {
      data = {
        error:
          responseText ||
          "The Comment Intelligence V2 service returned an invalid response.",
      };
    }

    if (!response.ok) {
      const error =
        typeof data === "object" &&
        data !== null &&
        "error" in data &&
        typeof data.error === "string"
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

import { NextRequest, NextResponse } from "next/server";
import { getLinkedInConfig } from "@/lib/linkedin";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.redirect(new URL("/login", request.url));

    const { clientId, redirectUri } = getLinkedInConfig(request.nextUrl.origin);

    const state = crypto.randomUUID();
    const scopes = ["openid", "profile", "w_member_social"].join(" ");
    const url = new URL("https://www.linkedin.com/oauth/v2/authorization");
    url.searchParams.set("response_type", "code");
    url.searchParams.set("client_id", clientId);
    url.searchParams.set("redirect_uri", redirectUri);
    url.searchParams.set("state", state);
    url.searchParams.set("scope", scopes);

    const response = NextResponse.redirect(url);
    const draft = request.nextUrl.searchParams.get("draft") || "";
    const requestedReturn = request.nextUrl.searchParams.get("returnTo");
    const returnPath = requestedReturn === "statement-studio"
      ? "/statement-studio"
      : requestedReturn === "postcard-v2" && /^[a-zA-Z0-9-]{1,100}$/.test(draft)
        ? "/postcard-v2?draft=" + encodeURIComponent(draft) : "";
    response.cookies.set("postcraft_linkedin_return", returnPath, {
      httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", maxAge: 600, path: "/",
    });
    response.cookies.set("postcraft_linkedin_state", state, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 600,
      path: "/",
    });
    return response;
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not start LinkedIn authorization." },
      { status: 500 },
    );
  }
}

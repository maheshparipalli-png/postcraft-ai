import { NextRequest, NextResponse } from "next/server";
import { encryptLinkedInSession, getLinkedInConfig, linkedinCookieName } from "@/lib/linkedin";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const code = params.get("code");
  const state = params.get("state");
  const expectedState = request.cookies.get("postcraft_linkedin_state")?.value;
  const error = params.get("error");
  const storedReturn = request.cookies.get("postcraft_linkedin_return")?.value || "";
  const returnPath = /^\/postcard-v2\?draft=[a-zA-Z0-9-]{1,100}$/.test(storedReturn) ? storedReturn : "";
  const errorRedirect = (message: string) => {
    const target = new URL(returnPath || "/postcard", request.url);
    target.searchParams.set("linkedinError", message);
    const response = NextResponse.redirect(target);
    response.cookies.delete("postcraft_linkedin_return");
    response.cookies.delete("postcraft_linkedin_state");
    return response;
  };

  if (error) return errorRedirect(params.get("error_description") || error);
  if (!code || !state || !expectedState || state !== expectedState) {
    return errorRedirect("LinkedIn authorization could not be verified.");
  }

  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.redirect(new URL("/login", request.url));

    const { clientId, clientSecret, redirectUri } = getLinkedInConfig(request.nextUrl.origin);
    const tokenResponse = await fetch("https://www.linkedin.com/oauth/v2/accessToken", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "authorization_code", code, client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri }),
    });
    const tokenData = await tokenResponse.json();
    if (!tokenResponse.ok || !tokenData.access_token) throw new Error(tokenData.error_description || "LinkedIn did not return an access token.");

    const profileResponse = await fetch("https://api.linkedin.com/v2/userinfo", {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    const profile = await profileResponse.json();
    if (!profileResponse.ok || !profile.sub) throw new Error("Could not retrieve the LinkedIn member profile.");

    const session = encryptLinkedInSession({
      userId: user.id,
      accessToken: tokenData.access_token,
      expiresAt: Date.now() + Number(tokenData.expires_in || 5184000) * 1000,
      personUrn: `urn:li:person:${profile.sub}`,
    });
    const response = NextResponse.redirect(new URL(returnPath || "/?linkedinConnected=1", request.url));
    response.cookies.set(linkedinCookieName(), session, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: Number(tokenData.expires_in || 5184000),
      path: "/",
    });
    response.cookies.delete("postcraft_linkedin_state");
    response.cookies.delete("postcraft_linkedin_return");
    response.cookies.delete("postcraft_linkedin_state");
    return response;
  } catch (err) {
    return errorRedirect(err instanceof Error ? err.message : "LinkedIn connection failed.");
  }
}

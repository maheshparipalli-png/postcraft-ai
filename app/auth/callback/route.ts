import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

import { isEmailOtpType, safeNextPath } from "@/lib/supabase/auth-redirect";

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get("code");
  const tokenHash = requestUrl.searchParams.get("token_hash");
  const type = requestUrl.searchParams.get("type");
  const flowId = requestUrl.searchParams.get("sb_flow_id");
  const next = safeNextPath(requestUrl.searchParams.get("next"), requestUrl.origin);

  const otp = tokenHash && isEmailOtpType(type) ? { token_hash: tokenHash, type } : null;
  if (code ? Boolean(tokenHash || type) : !otp) {
    return NextResponse.redirect(new URL("/login?error=missing_auth_code", requestUrl.origin));
  }

  const supabase = await createClient();
  const result = otp
    ? await supabase.auth.verifyOtp(otp)
    : await supabase.auth.exchangeCodeForSession(code ?? "", flowId ? { flowId } : undefined);

  if (result.error) {
    console.error("Supabase auth callback failed");
    return NextResponse.redirect(new URL("/login?error=auth_callback_failed", requestUrl.origin));
  }

  return NextResponse.redirect(new URL(next, requestUrl.origin));
}

import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server.js";
import { ideaRadarRefreshPath, isIdeaRadarJob } from "../idea-radar/refresh-job.ts";
import { paidSubscriptionAccess } from "../billing/access-policy.ts";
import { ACCOUNT_LIFECYCLE_PATH, inactiveAccountAccess } from "../admin/account-lifecycle.ts";
import { isAccountLifecycleJob } from "../admin/lifecycle-job.ts";

const publicPaths = [
  "/",
  "/login",
  "/help",
  "/help/contact",
  "/pricing",
  "/contact",
  "/privacy",
  "/terms",
  "/refunds",
];

function isPublic(pathname: string) {
  return publicPaths.includes(pathname) || pathname.startsWith("/auth/");
}

function isProtected(pathname: string) {
  return ["/home", "/studio", "/discover", "/engage", "/publish", "/analyse", "/settings", "/story-studio", "/create", "/postcard", "/postcard-v2", "/carousel-ideas", "/carousels", "/commentcraft", "/commentcraft_old", "/comment", "/ideas", "/workspace", "/auto-post", "/auto-publish", "/video", "/visual-explainer"]
    .some((prefix) => pathname === prefix || pathname.startsWith(prefix + "/"));
}

function isAuthorizedCron(request: NextRequest, pathname: string) {
  if (pathname !== "/api/auto-publish/run") return false;
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  return request.headers.get("authorization") === `Bearer ${secret}`;
}

function copyCookies(from: NextResponse, to: NextResponse) {
  from.cookies.getAll().forEach((cookie) => to.cookies.set(cookie));
  for (const header of ["cache-control", "expires", "pragma"]) {
    const value = from.headers.get(header);
    if (value) to.headers.set(header, value);
  }
}

export async function updateSession(request: NextRequest, createClient = createServerClient) {
  let response = NextResponse.next({ request });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  const pathname = request.nextUrl.pathname;
  const isApiRoute = pathname.startsWith("/api/");
  const isBillingApi = pathname.startsWith("/api/billing/");
  const isPublicPage = !isApiRoute && isPublic(pathname);
  if (pathname === "/api/billing/webhook" || isAuthorizedCron(request, pathname) ||
      (pathname === ideaRadarRefreshPath && isIdeaRadarJob(request)) ||
      (pathname === ACCOUNT_LIFECYCLE_PATH && isAccountLifecycleJob(request))) return response;

  if (!url || !anonKey) {
    if (isPublicPage) return response;
    return NextResponse.json({ error: "Authentication service unavailable" }, { status: 503 });
  }

  function finish(result: NextResponse) {
    copyCookies(response, result);
    return result;
  }

  const supabase = createClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        const refreshed = NextResponse.next({ request });
        copyCookies(response, refreshed);
        response = refreshed;
        for (const [name, value] of Object.entries(headers ?? {})) response.headers.set(name, value);
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  const { data: claimsData } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub as string | undefined;

  if (isPublicPage) return response;

  if (!userId) {
    if (isApiRoute) return finish(NextResponse.json({ error: "Authentication required" }, { status: 401 }));
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", pathname + request.nextUrl.search);
    return finish(NextResponse.redirect(loginUrl));
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("role,account_status")
    .eq("user_id", userId)
    .maybeSingle();

  if (profileError || !profile) {
    return finish(NextResponse.json({ error: "Account service unavailable" }, { status: 503 }));
  }
  const accountGate = inactiveAccountAccess(profile.account_status, pathname);
  if (accountGate === "billing") return response;
  if (accountGate === "archived" || accountGate === "recycle") {
    if (isApiRoute) return finish(NextResponse.json({error:accountGate === "archived" ? "Account archived. Subscribe to restore access." : "Account pending deletion."},{status:403}));
    return finish(NextResponse.redirect(new URL("/billing",request.url)));
  }
  if (accountGate === "blocked") return finish(NextResponse.json({error:"Account suspended"},{status:403}));

  const isAdminApi = pathname === "/api/admin" || pathname.startsWith("/api/admin/");
  if (pathname === "/admin" || pathname.startsWith("/admin/") || isAdminApi) {
    if (profile.role === "admin" || profile.role === "super_admin") return response;
    if (isAdminApi) return finish(NextResponse.json({ error: "Admin access required" }, { status: 403 }));
    return finish(NextResponse.redirect(new URL("/", request.url)));
  }

  if (pathname === "/billing" || isBillingApi || pathname === "/api/linkedin/status" || pathname === "/api/linkedin/disconnect") return response;

  // Active admins can use the product without a subscription. Suspended accounts
  // are rejected above before this entitlement is applied.
  if (profile.role === "admin" || profile.role === "super_admin") return response;

  if (isProtected(pathname) || isApiRoute) {
    const { data: subscription, error } = await supabase
      .from("billing_subscriptions")
      .select("status,trial_ends_at,grace_ends_at")
      .eq("user_id", userId)
      .maybeSingle();

    if (error) return finish(NextResponse.json({ error: "Billing service unavailable" }, { status: 503 }));
    if (!subscription || !paidSubscriptionAccess(subscription).allowed) {
      if (isApiRoute) {
        return finish(NextResponse.json({
          error: "Start your free trial or subscribe to continue",
          billingStatus: subscription?.status === "suspended" ? "suspended" : "expired",
        }, { status: 402 }));
      }
      return finish(NextResponse.redirect(new URL("/billing", request.url)));
    }
  }

  return response;
}

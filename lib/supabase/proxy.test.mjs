import test from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server.js";
import { updateSession } from "./proxy.ts";
import { paidSubscriptionAccess } from "../billing/access-policy.ts";

const request = (path, headers) => new NextRequest(new URL(path, "https://app.example"), { headers });
const never = () => { throw new Error("Unexpected Supabase client creation"); };

function environment(t, configured) {
  const saved = Object.fromEntries(["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "CRON_SECRET"].map((key) => [key, process.env[key]]));
  t.after(() => {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  if (configured) {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://db.example";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "fixture";
  } else {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  }
  process.env.CRON_SECRET = "fixture";
}

function client({ user = "user-id", profile = { role: "user", account_status: "active" }, subscription = { status: "active" } } = {}) {
  return (_url, _key, { cookies }) => ({
    auth: {
      async getClaims() {
        cookies.setAll([{ name: "session", value: "refreshed", options: { path: "/" } }], {
          "Cache-Control": "private, no-store", Expires: "0", Pragma: "no-cache",
        });
        return { data: { claims: { sub: user } } };
      },
    },
    from(table) {
      return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: table === "profiles" ? profile : subscription }) }) }) };
    },
  });
}

test("fails closed without Supabase config and preserves exact public exceptions", async (t) => {
  environment(t, false);
  for (const path of ["/ideas", "/api/ideas", "/api/billing/webhook/extra", "/api/auto-publish/run"]) {
    assert.equal((await updateSession(request(path), never)).status, 503);
  }
  assert.equal((await updateSession(request("/login"), never)).status, 200);
  assert.equal((await updateSession(request("/api/billing/webhook"), never)).status, 200);
  assert.equal((await updateSession(request("/api/auto-publish/run", { Authorization: "Bearer fixture" }), never)).status, 200);
});

test("keeps refreshed cookies and cache headers on pass, redirect, 401, 402 and 403 responses", async (t) => {
  environment(t, true);
  for (const [path, state, status] of [
    ["/ideas", {}, 200],
    ["/ideas", { user: null }, 307],
    ["/api/ideas", { user: null }, 401],
    ["/api/ideas", { subscription: { status: "expired" } }, 402],
    ["/api/billing/checkout", { profile: { role: "user", account_status: "suspended" } }, 403],
    ["/api/admin/audit", { profile: { role: "admin", account_status: "suspended" } }, 403],
  ]) {
    const response = await updateSession(request(path), client(state));
    assert.equal(response.status, status);
    assert.equal(response.cookies.get("session")?.value, "refreshed");
    assert.equal(response.headers.get("Cache-Control"), "private, no-store");
    assert.equal(response.headers.get("Expires"), "0");
    assert.equal(response.headers.get("Pragma"), "no-cache");
  }
});

test("allows only the window matching the subscription state", () => {
  const future = "2099-01-01";
  assert.equal(paidSubscriptionAccess({ status: "trialing", grace_ends_at: future }).allowed, false);
  assert.equal(paidSubscriptionAccess({ status: "grace", grace_ends_at: future }).allowed, true);
  assert.equal(paidSubscriptionAccess({ status: "suspended", trial_ends_at: future }).allowed, false);
});

test("unsubscribed users cannot read or generate ideas and trends through the proxy", async (t) => {
  environment(t, true);
  for (const path of ["/api/ideas", "/api/ideas/trends", "/api/discover"]) {
    for (const method of ["GET", "POST"]) {
      const input = new NextRequest(new URL(path, "https://app.example"), { method });
      assert.equal((await updateSession(input, client({ subscription: null }))).status, 402);
    }
  }
});

test("active admin roles bypass subscription gates while suspended admins stay blocked", async (t) => {
  environment(t, true);
  for (const role of ["admin", "super_admin"]) {
    const state = {
      profile: { role, account_status: "active" },
      subscription: { status: "expired" },
    };
    assert.equal((await updateSession(request("/postcard-v2"), client(state))).status, 200);
    assert.equal((await updateSession(request("/api/commentcraft-ai-v2"), client(state))).status, 200);
  }
  const suspendedAdmin = client({
    profile: { role: "super_admin", account_status: "suspended" },
    subscription: { status: "expired" },
  });
  assert.equal((await updateSession(request("/api/commentcraft-ai-v2"), suspendedAdmin)).status, 403);
});

test("PostCard V2 and its visual endpoint require the same authentication and billing as the existing studio", async (t) => {
  environment(t, true);
  assert.equal((await updateSession(request("/postcard-v2"), client({ user: null }))).status, 307);
  assert.equal((await updateSession(request("/postcard-v2"), client({ subscription: null }))).status, 307);
  assert.equal((await updateSession(request("/api/postcard-v2/visual"), client({ user: null }))).status, 401);
  assert.equal((await updateSession(request("/api/postcard-v2/visual"), client({ subscription: null }))).status, 402);
  assert.equal((await updateSession(request("/postcard-v2"), client())).status, 200);
});

test("ordinary accounts cannot open admin pages or call administrative APIs", async (t) => {
  environment(t, true);
  for (const path of ["/admin", "/admin/users", "/admin/audit", "/admin/ai-settings"]) {
    const denied = await updateSession(request(path), client());
    assert.equal(denied.status, 307);
    assert.equal(new URL(denied.headers.get("location")).pathname, "/");
    assert.equal((await updateSession(request(path), client({ profile: { role: "super_admin", account_status: "active" }, subscription: null }))).status, 200);
  }
  for (const path of ["/api/admin", "/api/admin/audit", "/api/admin/users/fixture/role"]) {
    assert.equal((await updateSession(request(path), client())).status, 403);
    assert.equal((await updateSession(request(path), client({ user: null }))).status, 401);
  }
});

test("carousel pages and APIs enforce trial and subscription access", async (t) => {
  environment(t, true);
  for (const path of ["/carousel-ideas", "/carousels"]) {
    assert.equal((await updateSession(request(path), client({ user: null }))).status, 307);
    const response = await updateSession(request(path), client({ subscription: { status: "expired" } }));
    assert.equal(new URL(response.headers.get("location")).pathname, "/billing");
    assert.equal((await updateSession(request(path), client())).status, 200);
  }
  for (const path of ["/api/carousel-ideas", "/api/postcard-v2/carousel"]) {
    assert.equal((await updateSession(request(path), client({ subscription: null }))).status, 402);
  }
});

test("archived accounts can pay but cannot use the product, restart trials, or access admin", async t => {
  environment(t,true);
  const archived=client({profile:{role:"user",account_status:"archived"},subscription:{status:"expired"}});
  for(const path of ["/billing","/api/billing/status","/api/billing/create-subscription","/api/billing/verify-subscription"]) assert.equal((await updateSession(request(path),archived)).status,200);
  for(const path of ["/api/billing/start-trial","/api/ideas","/api/admin/audit"]) assert.equal((await updateSession(request(path),archived)).status,403);
  const view=await updateSession(request("/workspace"),archived);
  assert.equal(new URL(view.headers.get("location")).pathname,"/billing");
});
test("recycled accounts cannot start payments or enter the product",async t=>{
  environment(t,true);
  for(const status of ["recycle_bin","purging"]) {
    const recycled=client({profile:{role:"user",account_status:status}});
    assert.equal((await updateSession(request("/api/billing/status"),recycled)).status,200);
    for(const path of ["/api/billing/create-subscription","/api/billing/verify-subscription","/api/billing/start-trial","/api/ideas"]) assert.equal((await updateSession(request(path),recycled)).status,403);
  }
});
test("account lifecycle maintenance has only the exact authorized cron exception",async t=>{
  environment(t,false);
  assert.equal((await updateSession(request("/api/jobs/account-lifecycle",{Authorization:"Bearer fixture"}),never)).status,200);
  assert.equal((await updateSession(request("/api/jobs/account-lifecycle",{Authorization:"Bearer wrong"}),never)).status,503);
  assert.equal((await updateSession(request("/api/jobs/account-lifecycle/extra",{Authorization:"Bearer fixture"}),never)).status,503);
});

test("video, visual-explainer, and linkedin status/disconnect proxy rules work", async (t) => {
  environment(t, true);
  for (const path of ["/video", "/visual-explainer"]) {
    assert.equal((await updateSession(request(path), client({ user: null }))).status, 307);
    const expired = await updateSession(request(path), client({ subscription: { status: "expired" } }));
    assert.equal(new URL(expired.headers.get("location")).pathname, "/billing");
    assert.equal((await updateSession(request(path), client())).status, 200);
  }
  for (const path of ["/api/linkedin/status", "/api/linkedin/disconnect"]) {
    assert.equal((await updateSession(request(path), client({ user: null }))).status, 401);
    assert.equal((await updateSession(request(path), client({ subscription: { status: "expired" } }))).status, 200);
    assert.equal((await updateSession(request(path), client())).status, 200);
  }
});

test("Stage 2 Studio routes enforce authentication and active billing", async (t) => {
  environment(t, true);
  for (const path of ["/home", "/studio", "/discover/inspiration", "/publish", "/analyse", "/settings/brand"]) {
    assert.equal((await updateSession(request(path), client({ user: null }))).status, 307);
    const expired = await updateSession(request(path), client({ subscription: { status: "expired" } }));
    assert.equal(new URL(expired.headers.get("location")).pathname, "/billing");
    assert.equal((await updateSession(request(path), client())).status, 200);
  }
});

test("Studio API methods deny unauthenticated, expired and suspended accounts", async (t) => {
  environment(t, true);
  for (const path of ["/api/studio/dashboard", "/api/studio/projects", "/api/studio/projects/fixture/analyze",
    "/api/studio/projects/fixture/deliverables", "/api/studio/inspiration", "/api/studio/calendar",
    "/api/studio/publish", "/api/studio/engage", "/api/studio/analyse", "/api/video/jobs"]) {
    for (const method of ["GET", "POST", "PATCH", "DELETE"]) {
      const input = new NextRequest(new URL(path, "https://app.example"), { method });
      assert.equal((await updateSession(input, client({ user: null }))).status, 401);
      assert.equal((await updateSession(input, client({ subscription: { status: "expired" } }))).status, 402);
      assert.equal((await updateSession(input, client({ profile: { role: "user", account_status: "suspended" } }))).status, 403);
    }
  }
});

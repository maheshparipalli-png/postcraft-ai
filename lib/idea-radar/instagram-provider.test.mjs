import test from "node:test";
import assert from "node:assert/strict";
import { fetchInstagramMedia, getInstagramConfig } from "./instagram-provider.mjs";
import { getSocialProviderStatus } from "./social-provider-status.mjs";

const baseEnv = {
  INSTAGRAM_ACCESS_TOKEN: "test-token",
  INSTAGRAM_USER_ID: "123456789",
  INSTAGRAM_RADAR_HASHTAGS: "#AI, leadership AI, productivity",
  INSTAGRAM_GRAPH_API_VERSION: "v27.0",
};

test("Instagram config normalizes, deduplicates, and caps selected hashtags", () => {
  const config = getInstagramConfig({
    ...baseEnv,
    INSTAGRAM_RADAR_HASHTAGS: "#AI, ai leadership productivity startups careers",
  });
  assert.deepEqual(config.hashtags, ["AI", "leadership", "productivity", "startups"]);
  assert.deepEqual(config.missing, []);
});

test("Instagram config reports missing access and valid hashtag settings", () => {
  const config = getInstagramConfig({ INSTAGRAM_ACCESS_TOKEN: "", INSTAGRAM_RADAR_HASHTAGS: "!!!" });
  assert.deepEqual(config.missing, ["INSTAGRAM_ACCESS_TOKEN", "INSTAGRAM_USER_ID", "INSTAGRAM_RADAR_HASHTAGS"]);
  assert.equal(config.hashtags.length, 0);
});

test("hashtag search returns recent posts only and never puts the token in the URL", async () => {
  const now = Date.parse("2026-12-07T00:00:00.000Z");
  const requests = [];
  const fetchImpl = async (input, options) => {
    const url = new URL(input);
    requests.push({ url, options });
    if (url.pathname.endsWith("/ig_hashtag_search")) {
      return Response.json({ data: [{ id: url.searchParams.get("q") === "AI" ? "111" : "222" }] });
    }
    if (url.pathname.endsWith("/top_media")) {
      return Response.json({ data: [
        { id: "900", caption: "Recent caption", timestamp: "2026-12-06T00:00:00.000Z", permalink: "https://www.instagram.com/p/abc/" },
        { id: "901", caption: "Old caption", timestamp: "2026-12-03T00:00:00.000Z", permalink: "https://www.instagram.com/p/old/" },
      ] });
    }
    throw new Error("Unexpected Instagram API request");
  };

  const result = await fetchInstagramMedia({ env: baseEnv, fetchImpl, now });
  assert.equal(result.configured, true);
  assert.equal(result.media.length, 3);
  assert.deepEqual(result.media.map((item) => item.hashtag), ["AI", "leadership", "productivity"]);
  assert.ok(requests.every(({ url, options }) => !url.href.includes("test-token") && options.headers.Authorization === "Bearer test-token"));
  assert.ok(requests.every(({ url }) => url.hostname === "graph.facebook.com" && url.pathname.includes("/v27.0/")));
});

test("Meta permission and rate errors produce actionable Instagram status", () => {
  const permission = getSocialProviderStatus({ platform: "instagram", configured: true, result: { status: "rejected", reason: { status: 400, providerCode: 200 } } });
  const limited = getSocialProviderStatus({ platform: "instagram", configured: true, result: { status: "rejected", reason: { status: 400, providerCode: 80002 } } });
  assert.match(permission.detail, /app review and access/);
  assert.match(limited.detail, /rate limits/);
});

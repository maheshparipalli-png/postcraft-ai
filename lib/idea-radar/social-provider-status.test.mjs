import test from "node:test";
import assert from "node:assert/strict";
import { getSocialProviderStatus } from "./social-provider-status.mjs";

test("X setup guidance identifies the server-only token and usage cap", () => {
  const status = getSocialProviderStatus({ platform: "x", configured: false });
  assert.equal(status.status, "not-configured");
  assert.match(status.detail, /X_BEARER_TOKEN/);
  assert.match(status.detail, /spending limit/);
});

test("X API errors explain authentication, access, billing, and rate limits", () => {
  for (const [code, phrase] of [[401, "rejected the Bearer token"], [403, "not permitted"], [402, "credits or billing"], [429, "rate or usage limit"]]) {
    const status = getSocialProviderStatus({ platform: "x", result: { status: "rejected", reason: { status: code } } });
    assert.equal(status.status, "unavailable");
    assert.ok(status.detail.includes(phrase));
  }
});

test("Instagram status distinguishes hashtag search from platform-wide trending", () => {
  const status = getSocialProviderStatus({ platform: "instagram", configured: false, missing: ["INSTAGRAM_ACCESS_TOKEN"] });
  assert.equal(status.status, "not-configured");
  assert.match(status.detail, /selected hashtags/);
  assert.match(status.detail, /does not provide platform-wide trending/);
});

test("a connected source with results reports the active provider", () => {
  assert.deepEqual(
    getSocialProviderStatus({ platform: "x", itemCount: 2 }),
    { platform: "x", status: "available", detail: "X API recent search" },
  );
});

test("connected sources without eligible stories are distinguished from provider outages", () => {
  for (const platform of ["x", "instagram"]) {
    const status = getSocialProviderStatus({ platform, itemCount: 0, rawCount: 2, result: { status: "fulfilled", value: [] } });
    assert.equal(status.status, "no-results");
    assert.match(status.detail, /none passed/);
  }
});

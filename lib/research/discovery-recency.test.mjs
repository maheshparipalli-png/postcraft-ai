import test from "node:test";
import assert from "node:assert/strict";
import { getDiscoveryRecencyBoost } from "./discovery-recency.mjs";
const now = Date.parse("2026-12-11T12:00:00.000Z");
test("discovery gives the strongest boost to stories within 24 hours", () => {
  assert.equal(getDiscoveryRecencyBoost(new Date(now - 12 * 3600000).toISOString(), now), 120);
});
test("discovery gives descending boosts to 72-hour and 7-day stories", () => {
  assert.equal(getDiscoveryRecencyBoost(new Date(now - 48 * 3600000).toISOString(), now), 80);
  assert.equal(getDiscoveryRecencyBoost(new Date(now - 5 * 86400000).toISOString(), now), 40);
  assert.equal(getDiscoveryRecencyBoost(new Date(now - 10 * 86400000).toISOString(), now), 0);
});
test("unknown and future dates receive a strong ranking penalty", () => {
  assert.equal(getDiscoveryRecencyBoost("", now), -10000);
  assert.equal(getDiscoveryRecencyBoost(new Date(now + 60000).toISOString(), now), -10000);
});

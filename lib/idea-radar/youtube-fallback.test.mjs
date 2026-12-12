import test from "node:test";
import assert from "node:assert/strict";
import { loadYouTubeShortlist } from "./youtube-fallback.ts";
import { hasUsableSocialSummary, isCurrentSocialSignal } from "./social-signals.ts";

const now = Date.parse("2026-12-12T10:00:00Z");
const fresh = { id: "fresh", platform: "youtube", title: "Decision review", summary: "This video explains how a small product team reviewed the evidence and assessed practical trade-offs before making its release decision.", creator: "Example", url: "https://www.youtube.com/watch?v=example1234", publishedAt: "2026-12-11T10:00:00Z", observedAt: "2026-12-12T09:00:00Z", metrics: { views: 25 }, metricSource: "Stored YouTube search result", evidence: "platform-text" };
const stale = { ...fresh, id: "stale", observedAt: "2026-12-08T10:00:00Z", publishedAt: "2026-12-08T09:00:00Z" };
const metadata = { ...fresh, id: "metadata", summary: "Video discovered from YouTube search. Transcript verification is required before drafting." };
const usable = item => isCurrentSocialSignal(item, now) && hasUsableSocialSummary(item);

test("uses stored results without calling the official API when it is unconfigured", async () => {
  assert.deepEqual(await loadYouTubeShortlist({ officialConfigured: false, official: async () => assert.fail("unconfigured API called"), stored: async () => [fresh], usable }), [fresh]);
});

test("falls back when the official API throws, returns an empty list, or returns only ineligible results", async () => {
  for (const official of [async () => { throw new Error("quota"); }, async () => [], async () => [stale, metadata]]) {
    assert.deepEqual(await loadYouTubeShortlist({ officialConfigured: true, official, stored: async () => [fresh], usable }), [fresh]);
  }
});

test("direct usable results retain their provenance and avoid a redundant stored lookup", async () => {
  const direct = { ...fresh, metricSource: "YouTube Data API", id: "direct" };
  assert.deepEqual(await loadYouTubeShortlist({ officialConfigured: true, official: async () => [direct], stored: async () => assert.fail("duplicate fetch"), usable }), [direct]);
});

test("an unavailable fallback isn't misrepresented as an empty successful response", async () => {
  await assert.rejects(loadYouTubeShortlist({ officialConfigured: true, official: async () => [], stored: async () => { throw new Error("stored provider unavailable"); }, usable }), /stored provider unavailable/);
});

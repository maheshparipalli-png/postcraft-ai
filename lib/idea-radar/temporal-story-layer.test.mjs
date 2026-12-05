import test from "node:test";
import assert from "node:assert/strict";
import { createStoryContentHash, sourceIdentity } from "./temporal-story-layer.mjs";

test("story content hash is a deterministic SHA-256 digest", () => {
  const first = createStoryContentHash(
    "https://example.com/story",
    "A useful headline",
    "A source-backed summary of the development.",
  );
  const second = createStoryContentHash(
    "https://example.com/story",
    "A useful headline",
    "A source-backed summary of the development.",
  );

  assert.equal(first, second);
  assert.match(first, /^[a-f0-9]{64}$/);
});

test("story content hash changes when source content changes", () => {
  const first = createStoryContentHash("https://example.com/story", "Headline", "Original summary");
  const changed = createStoryContentHash("https://example.com/story", "Headline", "Updated summary");

  assert.notEqual(first, changed);
});

test("uses publisher identity instead of Google News redirect domain", () => {
  const reuters = sourceIdentity(
    "Reuters",
    "https://news.google.com/rss/articles/example?oc=5",
  );
  const economicTimes = sourceIdentity(
    "The Economic Times",
    "https://news.google.com/rss/articles/another-example?oc=5",
  );

  assert.equal(reuters.sourceKey, "reuters");
  assert.equal(economicTimes.sourceKey, "the-economic-times");
  assert.notEqual(reuters.sourceKey, economicTimes.sourceKey);
  assert.equal(reuters.sourceDomain, null);
});

test("uses publisher domain for direct publisher URLs", () => {
  const source = sourceIdentity(
    "Reuters",
    "https://www.reuters.com/technology/example-story",
  );

  assert.equal(source.sourceKey, "reuters");
  assert.equal(source.sourceDomain, "reuters.com");
});

test("falls back to normalized publisher name when URL is missing", () => {
  const source = sourceIdentity("MIT Technology Review", "not-a-url");

  assert.equal(source.sourceKey, "mit-technology-review");
  assert.equal(source.sourceDomain, null);
});


test("ingestion consolidates duplicate canonical URLs before a database upsert", async () => {
  const { ingestTemporalStories } = await import("./temporal-story-layer.mjs");
  let upserted;
  const admin = { from: () => ({
    select: () => ({ gte: () => ({ order: () => ({ limit: async () => ({ data: [] }) }) }) }),
    upsert: (rows, options) => {
      assert.equal(options.onConflict, "canonical_url");
      upserted = rows;
      return { select: async () => ({ data: rows }) };
    },
  }) };
  const result = await ingestTemporalStories(admin, [
    { url: "https://example.com/story?utm_source=a", title: "Story", snippet: "Evidence" },
    { url: "https://example.com/story#detail", title: "Story", snippet: "Evidence" },
  ]);
  assert.equal(upserted.length, 1);
  assert.equal(upserted[0].canonical_url, "https://example.com/story");
  assert.equal(result.ingested, 1);
});

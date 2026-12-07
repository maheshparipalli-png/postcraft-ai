import test from "node:test";
import assert from "node:assert/strict";
import { signDiscoverAssessment, verifyDiscoverAssessment } from "./discover-proof.ts";

const url = "https://publisher.example/article";
const key = "test-only-secret";
const source = {
  verified: true, url, title: "Product changes", source: "Publisher",
  publishedAt: "2026-12-07", summary: "A report about a product change.",
  content: "A factual description of a feature. ".repeat(8), contentSource: "article",
};

test("a valid Discover assessment preserves the exact verified evidence", () => {
  const token = signDiscoverAssessment("user-a", url, source, key, 1_000);
  assert.deepEqual(verifyDiscoverAssessment(token, "user-a", url, key, 2_000), source);
});

test("rejects tampering, another account, another article and expired assessments", () => {
  const token = signDiscoverAssessment("user-a", url, source, key, 1_000);
  assert.equal(verifyDiscoverAssessment(token + "x", "user-a", url, key, 2_000), null);
  assert.equal(verifyDiscoverAssessment(token, "user-b", url, key, 2_000), null);
  assert.equal(verifyDiscoverAssessment(token, "user-a", url + "2", key, 2_000), null);
  assert.equal(verifyDiscoverAssessment(token, "user-a", url, "different", 2_000), null);
  assert.equal(verifyDiscoverAssessment(token, "user-a", url, key, 1_000 + 30 * 60 * 1000), null);
});

test("does not sign an article assessment for a video or when the key is missing", () => {
  assert.equal(signDiscoverAssessment("user-a", url, { ...source, contentSource: "youtube_transcript" }, key), null);
  assert.equal(signDiscoverAssessment("user-a", url, source, ""), null);
});

import test from "node:test";
import assert from "node:assert/strict";
import { filterProfessionalProviderItems } from "./provider-quality.ts";

const item = (title, snippet = "Useful professional context.", url = `https://example.com/${encodeURIComponent(title)}`) => ({ title, snippet, url });

test("removes obvious engagement bait and keeps ordinary professional posts", () => {
  const result = filterProfessionalProviderItems([
    item("Follow and like for more leadership tips", "Follow me and like for more."),
    item("A practical lesson in team design", "A considered view of how teams can make decisions."),
  ]);
  assert.deepEqual(result.map((row) => row.title), ["A practical lesson in team design"]);
});

test("deduplicates URL variants and repeated headlines across providers", () => {
  const first = item("The hidden cost of solving every problem", "A source summary.", "https://example.com/story?utm_source=feed");
  const second = item("The hidden cost of solving every problem!", "A different excerpt.", "https://other.example/story");
  const third = item("A separate, useful management insight", "Another source.", "https://example.com/story/");
  assert.deepEqual(filterProfessionalProviderItems([first, second, third]).map((row) => row.title), [first.title]);
});

test("keeps short headlines and does not reject moderate hashtag use", () => {
  const short = item("AI at work", "A short summary with #leadership and #research.");
  assert.deepEqual(filterProfessionalProviderItems([short]), [short]);
});

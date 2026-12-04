import test from "node:test";
import assert from "node:assert/strict";
import { classifyIdea } from "./category-intelligence.mjs";
import { GOLDEN_CATEGORY_SET } from "./category-golden-set.mjs";

test("golden category set covers all Idea Radar categories", () => {
  const categories = new Set(GOLDEN_CATEGORY_SET.map((item) => item.expected));
  assert.equal(categories.size, 11);
  assert.equal(GOLDEN_CATEGORY_SET.length, 63);
});

test("golden category set matches expected primary categories", () => {
  const results = GOLDEN_CATEGORY_SET.map((item) => ({
    ...item,
    actual: classifyIdea(item).primaryCategory,
  }));

  const failures = results.filter((item) => item.actual !== item.expected);
  assert.deepEqual(
    failures,
    [],
    failures.map((item) => `${item.title}: expected ${item.expected}, got ${item.actual}`).join("\n"),
  );
});

test("golden boundary cases expose useful secondary themes", () => {
  const boundaryCases = GOLDEN_CATEGORY_SET.filter((item) => item.secondaryExpected);
  const failures = [];

  for (const item of boundaryCases) {
    const result = classifyIdea(item);
    const missing = item.secondaryExpected.filter((category) => !result.secondaryThemes.includes(category));
    if (missing.length) {
      failures.push(`${item.title}: missing secondary ${missing.join(", ")}; got ${result.secondaryThemes.join(", ")}`);
    }
  }

  assert.deepEqual(failures, []);
});

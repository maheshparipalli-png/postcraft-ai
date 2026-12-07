import test from "node:test";
import assert from "node:assert/strict";
import { classifyTopics } from "./topic-intelligence.mjs";
import { GOLDEN_TOPIC_SET } from "./topic-golden-set.mjs";

test("golden topic set has broad coverage", () => {
  assert.equal(GOLDEN_TOPIC_SET.length, 30);
  assert.ok(new Set(GOLDEN_TOPIC_SET.map((item) => item.expected)).size >= 20);
});

test("golden stories resolve to the expected primary topic", () => {
  const failures = GOLDEN_TOPIC_SET
    .map((item) => ({ item, actual: classifyTopics(item).primaryTopic }))
    .filter(({ item, actual }) => actual !== item.expected);

  assert.deepEqual(failures, []);
});

import test from "node:test";
import assert from "node:assert/strict";
import { classifyTopics, normalizeTopic } from "./topic-intelligence.mjs";

test("normalizes canonical topic names and aliases", () => {
  assert.equal(normalizeTopic("AI Coding Agents"), "ai-coding-agents");
  assert.equal(normalizeTopic("autonomous agents"), "ai-coding-agents");
  assert.equal(normalizeTopic("Product-Market Fit"), "product-market-fit");
});

test("identifies a primary topic and preserves adjacent topics", () => {
  const result = classifyTopics({
    title: "AI Agents Transform Software Engineering",
    description: "Autonomous coding agents change how software is designed and built.",
  });
  assert.equal(result.primaryTopic, "ai-coding-agents");
  assert.ok(result.topics.some((topic) => topic.id === "ai-coding-agents"));
});

test("does not force a topic when evidence is absent", () => {
  const result = classifyTopics({
    title: "A Remarkable Story From Everyday Life",
    description: "An unusual human-interest story with no clear recurring subject.",
  });
  assert.equal(result.primaryTopic, null);
  assert.equal(result.topicCount, 0);
});

test("returns stable topic confidence", () => {
  const result = classifyTopics({
    title: "Startup Raises Seed Funding",
    description: "A founder raises a seed round to build a new company.",
  });
  assert.ok(result.confidence >= 0.6);
  assert.ok(["high","medium","low"].includes(result.confidenceBand));
});

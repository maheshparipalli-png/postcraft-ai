import test from "node:test";
import assert from "node:assert/strict";
import { classifyTopics, normalizeTopic, decideTopicDisposition } from "./topic-intelligence.mjs";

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

test("covers real-world AI, leadership, career, and productivity phrasing", () => {
  assert.equal(classifyTopics({ title:"Amazon's Ergo AI model: Enhancing productivity through innovation" }).primaryTopic, "ai-productivity");
  assert.equal(classifyTopics({ title:"How leaders are turning AI into growth" }).primaryTopic, "leadership-under-uncertainty");
  assert.equal(classifyTopics({ title:"Workforce in motion: Skills and pathways to future jobs in the United States" }).primaryTopic, "ai-workforce");
  assert.equal(classifyTopics({ title:"Why small experiments beat big assumptions" }).primaryTopic, "product-market-fit");
  assert.equal(classifyTopics({ title:"Why clarity is a management skill" }).primaryTopic, "workflows-and-processes");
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


test("down-weights generic keywords that should not create topics", () => {
  assert.equal(classifyTopics({ title:"US jobs data in focus ahead of Friday's jobs report" }).primaryTopic, null);
  assert.equal(classifyTopics({ title:"Coming soon: Our 2026 list of Climate Tech Companies to Watch" }).primaryTopic, null);
  assert.equal(classifyTopics({ title:"Introducing Quine: An AI research system designed for the complexity of biology" }).primaryTopic, null);
});

test("separates assigned, review, general-interest, and unknown decisions", () => {
  const assigned = classifyTopics({ title: "Startup Raises Seed Funding", description: "A founder raises a seed round." });
  assert.equal(assigned.decision.decision, "ASSIGNED");

  const general = classifyTopics({ title: "A Remarkable Story From Everyday Life" });
  assert.equal(general.decision.decision, "GENERAL_INTEREST");
});

test("decision layer can be evaluated independently", () => {
  assert.equal(decideTopicDisposition({ primaryTopic: "ai-coding-agents", confidence: 0.91, category: "Innovation" }).decision, "ASSIGNED");
  assert.equal(decideTopicDisposition({ primaryTopic: "ai-coding-agents", confidence: 0.42, category: "Innovation" }).decision, "REVIEW");
  assert.equal(decideTopicDisposition({ primaryTopic: null, confidence: 0.2, category: "Interesting Stories" }).decision, "GENERAL_INTEREST");
  assert.equal(decideTopicDisposition({ primaryTopic: null, confidence: 0.2, category: "Innovation" }).decision, "UNKNOWN");
});

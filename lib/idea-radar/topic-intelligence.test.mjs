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
  assert.equal(classifyTopics({ title:"Workforce in motion: Skills and pathways to future jobs in the United States" }).primaryTopic, "career-skills");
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


test("uses semantic gates instead of generic keyword matches", () => {
  assert.equal(classifyTopics({ title:"US jobs data in focus ahead of Friday's jobs report" }).primaryTopic, null);
  assert.equal(classifyTopics({ title:"Coming soon: Our 2026 list of Climate Tech Companies to Watch" }).primaryTopic, null);
  assert.equal(classifyTopics({ title:"Introducing Quine: An AI research system designed for the complexity of biology" }).primaryTopic, null);
  assert.equal(classifyTopics({ title:"The Ultimate Productivity Hack is Saying No" }).primaryTopic, null);
  assert.equal(classifyTopics({ title:"Learning From Bezos, Jobs, and Spielberg" }).primaryTopic, null);
  assert.equal(classifyTopics({ title:"Steve Jobs in exile: what leaders can learn" }).primaryTopic, null);
  assert.equal(classifyTopics({ title:"Agentic supply chain resilience is improving" }).primaryTopic, null);
});

test("requires paired semantic evidence for AI and workforce topics", () => {
  assert.equal(classifyTopics({ title:"AI is changing productivity" }).primaryTopic, "ai-productivity");
  assert.equal(classifyTopics({ title:"AI is changing the workforce" }).primaryTopic, "ai-workforce");
  assert.equal(classifyTopics({ title:"Productivity is improving" }).primaryTopic, null);
});

test("calibrates confidence below the old lexical ceiling", () => {
  const result = classifyTopics({
    title: "AI Agents Transform Software Engineering",
    description: "Autonomous coding agents change how software is designed and built.",
  });
  assert.ok(result.confidence >= 0.6);
  assert.ok(result.confidence <= 0.95);
  assert.notEqual(result.confidence, 0.99);
});

test("separates assigned, review, and explicit no-topic decisions", () => {
  const assigned = classifyTopics({ title: "Startup Raises Seed Funding", description: "A founder raises a seed round." });
  assert.equal(assigned.decision.decision, "ASSIGNED");

  const noTopic = classifyTopics({ title: "A Remarkable Story From Everyday Life" });
  assert.equal(noTopic.decision.decision, "NO_TOPIC");
  assert.equal(noTopic.primaryTopic, null);
});

test("decision layer can be evaluated independently", () => {
  assert.equal(decideTopicDisposition({ primaryTopic: "ai-coding-agents", confidence: 0.91, category: "Innovation" }).decision, "ASSIGNED");
  assert.equal(decideTopicDisposition({ primaryTopic: "ai-coding-agents", confidence: 0.42, category: "Innovation" }).decision, "REVIEW");
  assert.equal(decideTopicDisposition({ primaryTopic: null, confidence: 0.2, category: "Interesting Stories" }).decision, "NO_TOPIC");
  assert.equal(decideTopicDisposition({ primaryTopic: null, confidence: 0.2, category: "Innovation" }).decision, "NO_TOPIC");
});

test("classifies substantive human-AI workplace developments without classifying generic AI tool coverage", () => {
  const relevant = classifyTopics({
    title: "The more AI can do, the more purpose matters",
    description: "AI expands possibilities, but people determine which ones are worth pursuing. As human work becomes more about judgment, purpose helps employees make choices aligned with the organization?s goals.",
  });
  assert.equal(relevant.primaryTopic, "human-ai-collaboration");
  assert.equal(relevant.decision.decision, "ASSIGNED");
  const generic = classifyTopics({ title: "AI tools are everywhere", description: "A general overview of popular AI tools and products." });
  assert.equal(generic.primaryTopic, null);
});

test("does not treat audience anxiety about AI entertainment as human AI collaboration", () => {
  const result = classifyTopics({title:"Welcome to the age of AI paranoia",description:"Hollywood has increasingly embraced AI, but many people have made it clear that they will not support entertainment that uses machine-generated assets. Studios are not open about when they use the technology."});
  assert.notEqual(result.primaryTopic,"human-ai-collaboration");
});

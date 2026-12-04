import test from "node:test";
import assert from "node:assert/strict";
import { classifyIdea } from "./category-intelligence.mjs";

test("classifies a startup funding story as Entrepreneurship", () => {
  const result = classifyIdea({
    title: "Startup raises $50M Series A to expand",
    description: "The founder plans to scale the business after a new funding round.",
  });
  assert.equal(result.primaryCategory, "Entrepreneurship");
  assert.ok(result.confidence >= 0.6);
});

test("classifies a workflow efficiency story as Productivity, not Leadership", () => {
  const result = classifyIdea({
    title: "Reducing context switching improves deep work",
    description: "A practical workflow approach helps professionals protect focus and prioritize important tasks.",
  });
  assert.equal(result.primaryCategory, "Productivity");
  assert.notEqual(result.primaryCategory, "Leadership");
});

test("classifies organizational direction as Leadership", () => {
  const result = classifyIdea({
    title: "CEO changes company strategy around long-term vision",
    description: "The executive wants leaders across the organization to align around a new direction.",
  });
  assert.equal(result.primaryCategory, "Leadership");
});

test("classifies a new technology breakthrough as Innovation", () => {
  const result = classifyIdea({
    title: "Researchers unveil a breakthrough battery technology",
    description: "The new method could materially change how fast batteries can be charged.",
  });
  assert.equal(result.primaryCategory, "Innovation");
});

test("classifies behavior and cognition as Psychology", () => {
  const result = classifyIdea({
    title: "Why people resist change even when the evidence is clear",
    description: "The psychology of uncertainty, cognitive bias, emotion and human behavior shapes decisions.",
  });
  assert.equal(result.primaryCategory, "Psychology");
});

test("uses Interesting Stories when category evidence is weak or ambiguous", () => {
  const result = classifyIdea({
    title: "A surprising story from an ordinary day",
    description: "An unusual sequence of events became a memorable lesson.",
  });
  assert.equal(result.primaryCategory, "Interesting Stories");
});

test("returns secondary themes without replacing the primary category", () => {
  const result = classifyIdea({
    title: "Founder launches a new innovative AI product",
    description: "The startup built a novel technology and is preparing to scale the business.",
  });
  assert.equal(result.primaryCategory, "Innovation");
  assert.ok(result.secondaryThemes.includes("Entrepreneurship"));
});

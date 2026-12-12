import test from "node:test";
import assert from "node:assert/strict";
import { manualPostQualityIssues, preserveIllustrativeFraming, sourcePreservedIllustrativePost } from "./manual-post.ts";

test("a hypothetical team story cannot become a first-person experience", () => {
  const source = "Illustrative scenario: a team tried a weekly decision log.";
  const issues = manualPostQualityIssues(source, "When we started a weekly decision log, we found decisions without owners.");
  assert.equal(issues.length, 2);
  assert.deepEqual(manualPostQualityIssues(source, "Imagine a team using a weekly decision log. Each decision has an owner and a review date."), []);
  const neutral = "A team uses a decision log. Each decision has an owner and a review date.";
  assert.equal(preserveIllustrativeFraming(source, neutral), "Consider this illustrative example:\n\n" + neutral);
  assert.deepEqual(manualPostQualityIssues(source, preserveIllustrativeFraming(source, neutral)), []);
  const fabricated = "When we started a decision log, we found that it helped.";
  assert.equal(preserveIllustrativeFraming(source, fabricated), fabricated);
});

test("preserves real author-provided experience while rejecting invented personal claims", () => {
  assert.deepEqual(manualPostQualityIssues("I led a small team and we tried a decision log.", "I led a small team and we started using a decision log."), []);
  assert(manualPostQualityIssues("Write about using decision logs.", "Our team noticed that decisions were often missed.").some(issue => issue.includes("first-person")));
  assert.deepEqual(manualPostQualityIssues("Write about using decision logs.", "We can make decisions more useful by assigning an owner and setting a review date."), []);
});

test("source recovery keeps a complete example, removes trailing drafting instructions, and does not manufacture a story", () => {
  const input = "Illustrative scenario: A product team used a decision log for four weeks. Each row contained a decision, the evidence, and an owner. The team noticed missing owners led to revisiting decisions. Discuss this habit without inventing details.";
  const result = sourcePreservedIllustrativePost(input);
  assert.ok(result.includes("A product team used a decision log for four weeks."));
  assert.ok(result.includes("missing owners led to revisiting decisions."));
  assert.ok(!result.includes("Discuss this habit"));
  assert.deepEqual(manualPostQualityIssues(input, result), []);
  assert.equal(sourcePreservedIllustrativePost("Write an illustrative story about decision logs."), "");
});

test("recovery labels the story before its opening and removes hypothetical and no-invention instructions", () => {
  const story = "Illustrative example: A team reviews its decisions at the end of each week. They record what evidence they used, who owns the next step, and when they will revisit the decision. The aim is not to create more paperwork. It is to make disagreement useful and keep the team learning. Please keep this hypothetical and do not invent numbers or outcomes.";
  const result = sourcePreservedIllustrativePost(story);
  assert.ok(result.startsWith("Consider this illustrative example:\n\nA team reviews"));
  assert.ok(result.includes("make disagreement useful and keep the team learning."));
  assert.ok(!result.includes("Please keep this hypothetical"));
  assert.ok(!result.includes("do not invent"));
  assert.deepEqual(manualPostQualityIssues(story, result), []);
  const noInvention = sourcePreservedIllustrativePost(story.replace("Please keep this hypothetical and do not invent numbers or outcomes.", "Do not invent numbers or outcomes."));
  assert.ok(noInvention.startsWith("Consider this illustrative example:"));
  assert.ok(!noInvention.includes("Do not invent"));
  assert.ok(manualPostQualityIssues(story, "A team used a decision log.\n\nPlease keep this hypothetical.").some(issue => issue.includes("illustrative")));
});

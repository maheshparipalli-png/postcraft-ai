import test from "node:test";
import assert from "node:assert/strict";
import { manualPostQualityIssues } from "./manual-post.ts";

test("a hypothetical team story cannot become a first-person experience", () => {
  const source = "Illustrative scenario: a team tried a weekly decision log.";
  const issues = manualPostQualityIssues(source, "When we started a weekly decision log, we found decisions without owners.");
  assert.equal(issues.length, 2);
  assert.deepEqual(manualPostQualityIssues(source, "Imagine a team using a weekly decision log. Each decision has an owner and a review date."), []);
});

test("preserves real author-provided experience while rejecting invented personal claims", () => {
  assert.deepEqual(manualPostQualityIssues("I led a small team and we tried a decision log.", "I led a small team and we started using a decision log."), []);
  assert(manualPostQualityIssues("Write about using decision logs.", "Our team noticed that decisions were often missed.").some(issue => issue.includes("first-person")));
  assert.deepEqual(manualPostQualityIssues("Write about using decision logs.", "We can make decisions more useful by assigning an owner and setting a review date."), []);
});

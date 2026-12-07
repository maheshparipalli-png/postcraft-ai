import test from "node:test";
import assert from "node:assert/strict";
import { getEditorialFailure } from "./editorial-error.ts";

test("turns a blocked low-quality draft into a clear recoverable message", () => {
  const result = getEditorialFailure(new Error("The generated post could not pass PostCraft's quality checks after repair and regeneration. QUALITY CHECK RESULTS: 0 words"));
  assert.equal(result.status, 422);
  assert.match(result.message, /publish-ready draft/i);
  assert.doesNotMatch(result.message, /QUALITY CHECK RESULTS|0 words/i);
});

test("preserves a specific source error for the user", () => {
  const result = getEditorialFailure(new Error("The original source URL could not be opened."));
  assert.equal(result.status, 422);
  assert.equal(result.message, "The original source URL could not be opened.");
});

test("does not expose unexpected provider or configuration errors", () => {
  const result = getEditorialFailure(new Error("Provider rejected request: secret token sk-example-private-value"));
  assert.equal(result.status, 500);
  assert.match(result.message, /temporary internal issue/i);
  assert.doesNotMatch(result.message, /secret token|sk-example-private-value/i);
});

test("preserves actionable source-grounding errors", () => {
  const result = getEditorialFailure(new Error("This story did not contain enough specific evidence for a strong editorial angle. Try another story."));
  assert.equal(result.status, 422);
  assert.match(result.message, /specific evidence/);
});

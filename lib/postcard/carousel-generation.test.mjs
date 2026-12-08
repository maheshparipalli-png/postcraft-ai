import test from "node:test";
import assert from "node:assert/strict";
import { findCarouselGroundingIssues, validateCarouselGeneration } from "./carousel-generation.ts";

const complete = {
  documentTitle: "A practical lesson",
  slides: [
    { role: "cover", title: "A grounded lesson", body: "What happened and why it matters." },
    { role: "story", title: "The context", body: "A source-supported detail." },
    { role: "story", title: "The challenge", body: "Another source-supported detail." },
    { role: "insight", title: "The decision", body: "The action described in the source." },
    { role: "insight", title: "The implication", body: "A careful interpretation of the evidence." },
    { role: "takeaway", title: "The takeaway", body: "What a professional reader can consider." },
  ],
};

test("validates a six-page carousel and assigns stable slide IDs", () => {
  let id = 0;
  const result = validateCarouselGeneration(complete, () => `slide-${++id}`);
  assert.equal(result?.slides.length, 6);
  assert.equal(result?.slides[0].role, "cover");
  assert.equal(result?.slides.at(-1)?.role, "takeaway");
  assert.equal(result?.slides[2].id, "slide-3");
});

test("rejects incomplete slide sequences instead of silently showing nothing", () => {
  assert.equal(validateCarouselGeneration({ ...complete, slides: complete.slides.slice(0, 4) }, () => "slide"), null);
  assert.equal(validateCarouselGeneration({ ...complete, slides: complete.slides.map((slide, index) => index === 3 ? { ...slide, body: " " } : slide) }, () => "slide"), null);
  assert.equal(validateCarouselGeneration({ ...complete, slides: complete.slides.map((slide, index) => index === 0 ? { ...slide, role: "story" } : slide) }, () => "slide"), null);
});

test("catches strengthened numeric qualifiers while allowing source-faithful wording", () => {
  const source = "Generators were paid almost £2,000 per megawatt-hour. This was a routine precautionary measure, not a warning of power cuts.";
  const overclaim = { ...complete, slides: complete.slides.map((slide, index) => index === 1 ? { ...slide, body: "Generators received over 2,000 per megawatt-hour." } : slide) };
  const faithful = { ...complete, slides: complete.slides.map((slide, index) => index === 1 ? { ...slide, body: "Generators were paid almost 2,000 per megawatt-hour." } : slide) };
  const notEmergency = { ...complete, slides: complete.slides.map((slide, index) => index === 1 ? { ...slide, body: "This was not a blackout warning." } : slide) };
  const checkedOverclaim = validateCarouselGeneration(overclaim, () => "slide");
  const checkedFaithful = validateCarouselGeneration(faithful, () => "slide");
  const checkedNegation = validateCarouselGeneration(notEmergency, () => "slide");
  assert.ok(checkedOverclaim && findCarouselGroundingIssues(checkedOverclaim, source).length > 0);
  assert.deepEqual(checkedFaithful && findCarouselGroundingIssues(checkedFaithful, source), []);
  assert.deepEqual(checkedNegation && findCarouselGroundingIssues(checkedNegation, source), []);
});

test("catches affirmative emergency framing when the source describes routine precaution", () => {
  const source = "The operator called the notices a routine precautionary measure and said they were not a warning of power cuts.";
  const escalated = { ...complete, slides: complete.slides.map((slide, index) => index === 1 ? { ...slide, body: "An emergency supply warning shook the market." } : slide) };
  const checked = validateCarouselGeneration(escalated, () => "slide");
  assert.ok(checked && findCarouselGroundingIssues(checked, source).some(issue => issue.includes("routine precaution")));
});

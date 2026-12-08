import test from "node:test";
import assert from "node:assert/strict";
import { validateCarouselGeneration } from "./carousel-generation.ts";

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

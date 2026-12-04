import test from "node:test";
import assert from "node:assert/strict";
import { angleHasConcreteGrounding, getAngleSpecificTerms, editorialEvidenceExcerpt, hasSufficientSourceEvidence } from "./editorial-evidence.ts";

test("grounds YouTube editorial angles in transcript content when description is generic", () => {
  const story = {
    headline: "Inside Deep Patagonia",
    summary: "A traveler explores a remote region in Chile with a local guide.",
    content: "The journey follows a guanaco trail across the Patagonian steppe. The guide explains how lenga forests recover slowly after wildfires, while remote ranchers rely on seasonal water sources.",
  };
  const angle = {
    angle: "Patagonian ranchers depend on seasonal water while lenga forests recover slowly after wildfires",
    evidence: "",
  };
  assert.equal(angleHasConcreteGrounding(angle, story), true);
  assert.ok(getAngleSpecificTerms(angle, story).length >= 2);
});

test("does not treat generic claims as concrete source-grounded angles", () => {
  const story = {
    headline: "Inside Deep Patagonia",
    summary: "A traveler explores a remote region in Chile with a local guide.",
    content: "A long walk through mountains and forests with beautiful views.",
  };
  assert.equal(angleHasConcreteGrounding({ angle: "Technology is changing the future of work", evidence: "" }, story), false);
});

test("builds a bounded evidence excerpt from transcript content", () => {
  const story = { headline: "Video", summary: "Short description", content: "A".repeat(5000) };
  assert.equal(editorialEvidenceExcerpt(story, 2400).length, 2400);
});

test('accepts transcript evidence even when the video description is short', () => {
  const story = { headline: 'A Patagonia journey', summary: 'A short description.', content: 'The transcript contains enough detailed source material to support a grounded editorial analysis of the journey.' };
  assert.equal(hasSufficientSourceEvidence(story), true);
});

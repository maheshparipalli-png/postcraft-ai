import test from "node:test";
import assert from "node:assert/strict";
import { hasDistinctEditorialAngles, selectRecommendedAngle, selectSourceGroundedAngle } from "./angle-selection.mjs";

const angles = [
  { angle: "Bridge computational research and wet labs", why: "It connects the core capabilities.", evidence: "Quine connects biological scales and modalities." },
  { angle: "Improve hypothesis prioritization", why: "It focuses on research choices.", evidence: "Scientists prioritize hypotheses before lab work." },
  { angle: "Integrate experimental feedback", why: "It explains the learning loop.", evidence: "Experimental results sharpen future directions." },
];

test("selects a recommended angle only when it matches a generated candidate", () => {
  const selected = selectRecommendedAngle(angles, {
    angle: "Bridge computational research and wet labs",
    why: "This is the most useful perspective.",
  });
  assert.equal(selected?.evidence, angles[0].evidence);
  assert.equal(selected?.why, "This is the most useful perspective.");
});

test("normalizes punctuation and case when matching a candidate", () => {
  const selected = selectRecommendedAngle(angles, {
    angle: "BRIDGE: computational research & wet labs!",
    why: "Strongest angle.",
  });
  assert.equal(selected?.angle, angles[0].angle);
});

test("rejects a recommended angle that was not among the generated candidates", () => {
  assert.equal(selectRecommendedAngle(angles, {
    angle: "A completely new claim",
    why: "Invented by the model.",
  }), null);
});

test("accepts three distinct, source-grounded editorial perspectives", () => {
  const candidates = [
    { angle: "Connect computational biology with laboratory research", why: "This changes how researchers prioritize experiments.", evidence: "Quine connects biological scales and modalities to prioritize hypotheses before laboratory validation." },
    { angle: "Make hypothesis selection more efficient", why: "The important shift is deciding which questions deserve costly experiments.", evidence: "Scientists can search a larger biological space and prioritize hypotheses before lab work." },
    { angle: "Use experimental feedback to improve biological models", why: "The feedback loop helps researchers refine future research directions.", evidence: "Experimental results provide feedback that sharpens future research directions." },
  ];
  assert.equal(hasDistinctEditorialAngles(candidates, "Quine connects biological scales and modalities. Scientists prioritize hypotheses before laboratory validation. Experimental results sharpen future research directions."), true);
});

test("rejects generic variations that repeat the same story title", () => {
  const candidates = [
    { angle: "What changed in Inside Water Beauty Innovation's award win", why: "Start with the concrete development and why it is worth noticing.", evidence: "Inside Water Beauty Innovation won the Asian Water Awards 2026." },
    { angle: "The less obvious implication of Inside Water Beauty Innovation's award win", why: "Look for a second-order consequence grounded in the reported development.", evidence: "Inside Water Beauty Innovation won the Asian Water Awards 2026." },
    { angle: "What this could change next", why: "Explore the practical consequence without inventing facts or predictions.", evidence: "The award recognized the company's water innovation." },
  ];
  assert.equal(hasDistinctEditorialAngles(candidates, "Inside Water Beauty Innovation won the Asian Water Awards 2026 for its water innovation."), false);
});

test("rejects an editorial angle built on a concept absent from the source", () => {
  const candidates = [
    { angle: "The end of the single-variable AI era", why: "A new era of systemic reasoning is arriving.", evidence: "Quine connects biological scales and modalities to prioritize hypotheses." },
  ];
  assert.equal(selectSourceGroundedAngle(candidates, candidates[0], "Quine connects biological scales and modalities to prioritize hypotheses before lab validation."), null);
});

test("falls back to a source-grounded candidate when the recommended angle is unsupported", () => {
  const candidates = [
    { angle: "The end of the single-variable AI era", why: "A new era of systemic reasoning is arriving.", evidence: "Quine connects biological scales and modalities to prioritize hypotheses." },
    { angle: "Connect computational biology with laboratory research", why: "This links models with practical validation.", evidence: "Quine connects biological scales and modalities and helps prioritize hypotheses before laboratory validation." },
  ];
  const selected = selectSourceGroundedAngle(candidates, candidates[0], "Quine connects biological scales and modalities to prioritize hypotheses before laboratory validation.");
  assert.equal(selected?.angle, candidates[1].angle);
});

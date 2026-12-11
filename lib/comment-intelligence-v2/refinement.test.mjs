import test from "node:test";
import assert from "node:assert/strict";
import { buildLocalRefinePrompt, isMeaningfulRefinement } from "./refinement.mjs";

test("human refinement prompt asks for natural language without changing meaning", () => {
  const prompt = buildLocalRefinePrompt("I agree with this point.", "Make this more human");
  assert.match(prompt, /natural spoken-language rhythm/i);
  assert.match(prompt, /preserving its exact meaning/i);
  assert.match(prompt, /Do not add facts/i);
  assert.match(prompt, /Make this more human/);
});

test("refinement prompt carries a previous weak attempt so the next rewrite differs", () => {
  const prompt = buildLocalRefinePrompt("Original comment", "Make this more human", "Weak previous version");
  assert.match(prompt, /Weak previous version/);
  assert.match(prompt, /more distinct rewrite/i);
});

test("meaningful refinement rejects empty and unchanged output", () => {
  assert.equal(isMeaningfulRefinement("A useful point.", ""), false);
  assert.equal(isMeaningfulRefinement("A useful point.", "A useful point."), false);
});

test("meaningful refinement accepts a clearly different natural rewrite", () => {
  assert.equal(isMeaningfulRefinement("I agree with this point.", "That is a fair point, and the practical impact matters even more."), true);
});

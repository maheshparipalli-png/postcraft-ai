import test from "node:test";
import assert from "node:assert/strict";
import { parseLinkedInSuitabilityOutput, headlineEditorialExclusion } from "./linkedin-suitability-output.mjs";

test("parses the suitability JSON contract", () => {
  assert.deepEqual(parseLinkedInSuitabilityOutput('{"eligible":true,"reason":"Relevant","professionalRelevance":"A specific connection"}'), {
    eligible: true, reason: "Relevant", professionalRelevance: "A specific connection",
  });
});

test("recovers a complete labelled result from near-JSON provider output", () => {
  assert.deepEqual(parseLinkedInSuitabilityOutput("eligible: true\nreason: Source supports it\nprofessionalRelevance: It affects product onboarding"), {
    eligible: true, reason: "Source supports it", professionalRelevance: "It affects product onboarding",
  });
});

test("does not accept vague or incomplete provider prose", () => {
  assert.equal(parseLinkedInSuitabilityOutput("This looks like a useful business story."), null);
  assert.equal(parseLinkedInSuitabilityOutput("eligible: true\nreason: Useful"), null);
  assert.deepEqual(parseLinkedInSuitabilityOutput("eligible: false\nreason: No direct professional relevance"), {
    eligible: false, reason: "No direct professional relevance", professionalRelevance: "",
  });
});

test("supports a complete plain text decision from gateways that omit JSON", () => {
  assert.deepEqual(parseLinkedInSuitabilityOutput("ELIGIBLE: The article explains a specific product workflow."), { eligible: true, reason: "The article explains a specific product workflow.", professionalRelevance: "The article explains a specific product workflow." });
  assert.deepEqual(parseLinkedInSuitabilityOutput("INELIGIBLE: It only concerns celebrity gossip."), { eligible: false, reason: "It only concerns celebrity gossip.", professionalRelevance: "" });
  assert.equal(parseLinkedInSuitabilityOutput('{"eligible":true,"reason":"Relevant"}'), null);
  assert.equal(parseLinkedInSuitabilityOutput("ELIGIBLE: yes"), null);
});

test("excludes personal violent crime and restocks, while preserving systemic safety reporting", () => {
  assert.ok(headlineEditorialExclusion("What we know about New York subway killing of chef Jacky Liang"));
  assert.ok(headlineEditorialExclusion("Former South African football star found murdered in Johannesburg"));
  assert.ok(headlineEditorialExclusion("PlayStation 5 is back in stock"));
  assert.ok(headlineEditorialExclusion("Amazon’s Echo Time is back down to its Black Friday price"));
  assert.equal(headlineEditorialExclusion("New workplace safety regulations follow fatal industrial accident"), null);
  assert.equal(headlineEditorialExclusion("Xbox now lets you sign in with a Google or Apple account"), null);
});

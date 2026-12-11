import test from "node:test";
import assert from "node:assert/strict";
import { assessOpportunity, rankStories, parseAiAssessments, missingAiAssessmentIds } from "./opportunity.ts";
const now = Date.parse("2026-12-05T12:00:00Z");
test("recent, evidence-rich professional discussions rank above weak candidates", () => {
  const high = { id: "high", title: "AI changes how teams make decisions", description: "A detailed research report describes professional trade-offs, operational risks, and how companies can improve their decision-making.", sourceUrl: "https://example.org/report", publishedAt: "2026-12-05" };
  const low = { id: "low", title: "Random item", description: "", publishedAt: "2026-10-01" };
  assert.equal(rankStories([low, high], now)[0].id, "high");
  assert.equal(assessOpportunity(high, now).method, "heuristic");
  assert.ok(assessOpportunity(high, now).score <= 100);
});
test("AI score validation rejects unknown candidates and malformed scores", () => {
  const ranked = parseAiAssessments([{id:"a",score:87,reason:"Specific operational implication"}, {id:"b",score:105,reason:"Invalid"}, {id:"unknown",score:90,reason:"Unknown"}], ["a","b"]);
  assert.deepEqual(ranked, {a:{score:87,reason:"Specific operational implication",method:"ai"}});
});

test("identifies only missing AI assessment IDs for a bounded retry", () => {
  const parsed = parseAiAssessments([{id:"1",score:81,reason:"Specific business implications"}], ["1","2","3"]);
  assert.deepEqual(missingAiAssessmentIds(["1","2","3"], parsed), ["2","3"]);
});

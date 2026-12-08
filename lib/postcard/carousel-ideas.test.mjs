import test from "node:test";
import assert from "node:assert/strict";
import { carouselFormatScore, cleanCarouselIdeaText } from "./carousel-ideas.ts";

test("carousel idea handoff strips generic editorial fallback text", () => {
  assert.equal(cleanCarouselIdeaText("A recent source-backed development. Review the linked reporting and identify the practical consequence before publishing."), "");
  assert.equal(cleanCarouselIdeaText("Separate what the source confirms from interpretation; build the post around the decision, trade-off, or implication supported by the reporting."), "");
  assert.equal(cleanCarouselIdeaText("A company announced a new product line."), "A company announced a new product line.");
});

test("short-story matching favors narrative evidence over leadership interviews", () => {
  const interview = { title: "Heeding the call to serve: An interview with Doug Beck", summary: "The executive discusses service-oriented leadership and collaboration.", source: "Idea Radar", url: "https://example.org/interview" };
  const narrative = { title: "A founder's turning point after a major setback", summary: "She chose to rebuild after the setback and later reached a milestone.", source: "Idea Radar", url: "https://example.org/story" };
  const gridAlert = { title: "Grid operator issues power supply alert", summary: "The operator warned of a supply shortfall and asked generators for more capacity.", source: "Idea Radar", url: "https://example.org/grid" };
  const aiOpinion = { title: "Building for two complementary modes of AI work", summary: "To decide how much authority to grant an AI system, first ask whether having a human in the loop would improve the outcome.", source: "Idea Radar", url: "https://example.org/ai" };
  assert.ok(carouselFormatScore(interview, "story") < 3);
  assert.ok(carouselFormatScore(gridAlert, "story") < 3);
  assert.ok(carouselFormatScore(aiOpinion, "story") < 3);
  assert.ok(carouselFormatScore(narrative, "story") >= 3);
});

test("process, event, and data candidates match their defining signals", () => {
  const item = { title: "A company launch", summary: "A report compares two markets, measures 24% growth, and outlines a three-step framework.", source: "Discover", url: "https://example.org/report" };
  assert.ok(carouselFormatScore(item, "process") >= 3);
  assert.ok(carouselFormatScore(item, "event") >= 3);
  assert.ok(carouselFormatScore(item, "data") >= 3);
});

import test from "node:test";
import assert from "node:assert/strict";
import { canonicalCarouselUrl, chooseDailyCarouselIdeas, parseCarouselQualityReviews, reviewCarouselBatches, shouldRefreshCarouselShortlist, shouldReuseCarouselShortlist } from "./carousel-quality.ts";

const sourceText = "A company published four practical steps after testing the approach with its customers. The team measured completion time, reviewed the evidence, and shared the results with operators. The article explains the decision, the trade-offs, and the documented outcome in detail.";

function assessment(id, overrides = {}) {
  return {
    id,
    eligible: true,
    type: "how-to",
    scores: { sourceQuality: 18, evidenceDepth: 22, professionalRelevance: 18, carouselPotential: 13, distinctiveness: 8, timeliness: 9 },
    summary: "The article documents a practical approach, its measured result, and the decision that shaped the outcome for its users.",
    angle: "Show the documented steps and the trade-off behind them.",
    reason: "The source provides verifiable details for a useful professional sequence.",
    eventKey: `carousel event ${id}`,
    evidenceQuotes: [
      "A company published four practical steps after testing the approach",
      "The team measured completion time, reviewed the evidence, and shared the results",
    ],
    ...overrides,
  };
}

function candidate(id, type = "how-to", overrides = {}) {
  const { review: reviewOverrides = {}, ...candidateOverrides } = overrides;
  const [review] = parseCarouselQualityReviews({ assessments: [assessment(id, { type, ...reviewOverrides })] }, [{ id, sourceText }]);
  return { id, title: `A verified story about ${id}`, publisher: "example.org", url: `https://example.org/${id}`, publishedAt: "2026-12-08", sourceText: "", review, ...candidateOverrides };
}

test("quality parser accepts only verbatim source evidence", () => {
  const accepted = parseCarouselQualityReviews({ assessments: [assessment("one")] }, [{ id: "one", sourceText }]);
  assert.equal(accepted.length, 1);
  assert.equal(accepted[0].totalScore, 88);

  const fabricated = parseCarouselQualityReviews({ assessments: [assessment("one", { evidenceQuotes: ["This quote is not in the article at all and should be rejected", assessment("one").evidenceQuotes[1]] })] }, [{ id: "one", sourceText }]);
  assert.equal(fabricated.length, 0);
});

test("daily selection caps at two, favors the quality bar, and excludes repeat events", () => {
  const picked = chooseDailyCarouselIdeas([
    candidate("one", "how-to"), candidate("two", "business-lesson"), candidate("three", "data"), candidate("four", "short-story"),
  ], new Set());
  assert.equal(picked.length, 2);
  assert.deepEqual(picked.map(item => item.id), ["one", "two"]);
  assert.deepEqual(picked.map(item => item.qualityBand), ["strong", "strong"]);

  const repeated = chooseDailyCarouselIdeas([candidate("one", "how-to", { review: { eventKey: "known story" } })], new Set(["event:known story"]));
  assert.equal(repeated.length, 0);
});

test("returns two distinct same-format ideas with an honest review rating when quality options are limited", () => {
  const moderate = candidate("moderate", "how-to", { review: {
    totalScore: 66,
    scores: { sourceQuality: 14, evidenceDepth: 16, professionalRelevance: 13, carouselPotential: 9, distinctiveness: 5, timeliness: 9 },
    eventKey: "moderate source-backed event",
  } });
  const strong = candidate("strong", "how-to");
  const picks = chooseDailyCarouselIdeas([moderate, strong], new Set());
  assert.deepEqual(picks.map(item => item.id), ["strong", "moderate"]);
  assert.deepEqual(picks.map(item => item.qualityBand), ["strong", "review"]);
});

test("does not fill the shortlist with candidates below the evidence and relevance floor", () => {
  const weak = candidate("weak", "data", { review: {
    totalScore: 70,
    scores: { sourceQuality: 11, evidenceDepth: 18, professionalRelevance: 14, carouselPotential: 10, distinctiveness: 8, timeliness: 9 },
  } });
  const picks = chooseDailyCarouselIdeas([weak], new Set());
  assert.equal(picks.length, 0);
});

test("an old empty or unrated shortlist refreshes once to apply the current selection rules", () => {
  assert.equal(shouldRefreshCarouselShortlist({ status: "empty", recommendations: [] }), true);
  assert.equal(shouldRefreshCarouselShortlist({ status: "empty", recommendations: [], errorCode: "carousel_v2_no_verified_sources" }), false);
  assert.equal(shouldRefreshCarouselShortlist({ status: "ready", recommendations: [{}] }), true);
  assert.equal(shouldRefreshCarouselShortlist({ status: "ready", recommendations: [{ qualityBand: "review" }] }), false);
  assert.equal(shouldRefreshCarouselShortlist({ status: "building", recommendations: [], updatedAt: new Date(0).toISOString() }), true);
});

test("retry rebuilds even a populated daily shortlist", () => {
  assert.equal(shouldReuseCarouselShortlist("ready", 1, "curate"), true);
  assert.equal(shouldReuseCarouselShortlist("ready", 2, "retry"), false);
  assert.equal(shouldReuseCarouselShortlist("empty", 0, "curate"), false);
});

test("same canonical source URL is not selected twice", () => {
  assert.equal(canonicalCarouselUrl("https://www.example.org/story/?utm_source=feed#top"), "https://example.org/story");
  const first = candidate("one");
  const second = candidate("two", "business-lesson", { url: first.url });
  assert.equal(chooseDailyCarouselIdeas([first, second], new Set()).length, 1);
});

test("a malformed carousel review gets one retry without losing independently valid reviews", async () => {
  const calls = [];
  const result = await reviewCarouselBatches([["first"], ["second"], ["third"]], async ([id], attempt) => {
    calls.push([id, attempt]);
    if (id === "second" || (id === "third" && attempt === 0)) throw new Error("Malformed JSON");
    return { reviews: [candidate(id).review], reviewedCount: 1 };
  });
  assert.deepEqual(result.reviews.map(review => review.id), ["first", "third"]);
  assert.equal(result.reviewedCount, 2);
  assert.equal(result.failedBatches, 1);
  assert.equal(calls.filter(([id]) => id === "second").length, 2);
  assert.equal(calls.filter(([id]) => id === "first").length, 1);
});

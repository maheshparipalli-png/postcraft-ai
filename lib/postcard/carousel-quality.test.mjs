import test from "node:test";
import assert from "node:assert/strict";
import { canonicalCarouselUrl, chooseDailyCarouselIdeas, parseCarouselQualityReviews } from "./carousel-quality.ts";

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

test("daily selection caps at three, favors score, and excludes repeat events", () => {
  const picked = chooseDailyCarouselIdeas([
    candidate("one", "how-to"), candidate("two", "business-lesson"), candidate("three", "data"), candidate("four", "short-story"),
  ], new Set());
  assert.equal(picked.length, 3);
  assert.deepEqual(picked.map(item => item.id), ["one", "two", "three"]);

  const repeated = chooseDailyCarouselIdeas([candidate("one", "how-to", { review: { eventKey: "known story" } })], new Set(["event:known story"]));
  assert.equal(repeated.length, 0);
});

test("same canonical source URL is not selected twice", () => {
  assert.equal(canonicalCarouselUrl("https://www.example.org/story/?utm_source=feed#top"), "https://example.org/story");
  const first = candidate("one");
  const second = candidate("two", "business-lesson", { url: first.url });
  assert.equal(chooseDailyCarouselIdeas([first, second], new Set()).length, 1);
});

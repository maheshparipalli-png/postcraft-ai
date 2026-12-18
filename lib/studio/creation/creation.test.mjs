import test from "node:test";
import assert from "node:assert/strict";
import { buildDeliverablePrompt, deliverableToMarkdown, parseDeliverablePayload } from "./domain.ts";

test("parseDeliverablePayload normalizes text, poll 30-char cap, guide steps, and 3-slide minimum for carousels", () => {
  const poll = parseDeliverablePayload(
    "poll",
    {
      question: "Where do most AI agent rollouts fail first?",
      options: [
        "Lack of deterministic evals & regression checks",
        "Missing source grounding",
        "Bad UX",
        "Cost",
        "Extra fifth option dropped",
      ],
      companionPost: "Share your experience in the comments.",
    },
    "AI Rollouts",
  );
  assert.equal(poll.format, "poll");
  assert.equal(poll.options.length, 4);
  assert.ok(poll.options.every((opt) => opt.length <= 30));

  const carousel = parseDeliverablePayload(
    "carousel",
    { documentTitle: "Agent Reliability", template: "infographic", slides: [{ role: "cover", title: "Cover", body: "Intro" }] },
    "Agent Reliability",
  );
  assert.equal(carousel.format, "carousel");
  assert.equal(carousel.slides.length, 3);
  assert.equal(carousel.template, "infographic");

  const infographic = parseDeliverablePayload(
    "infographic",
    {
      visualStyle: "before_after",
      headline: "Manual vs Automated Evals",
      points: ["Before: ad-hoc checks before Friday releases", "After: automated regression suite on every commit"],
      takeaway: "Deterministic checks make AI releases predictable.",
    },
    "Manual vs Automated",
  );
  assert.equal(infographic.format, "infographic");
  assert.equal(infographic.visualStyle, "before_after");
  assert.match(deliverableToMarkdown("Title", infographic), /BEFORE & AFTER|before_after/i);
});

test("buildDeliverablePrompt includes brand forbidden phrases, selected angle, and anti-fabrication guard", () => {
  const prompt = buildDeliverablePrompt({
    format: "newsletter",
    project: { title: "Grounded AI Workflows", topic: "AI Reliability", summary: "Summary text" },
    sources: [{ title: "Engineering Notes", publisher: "PostCraft", extracted_text: "368 tests pass.", verified: false }],
    strategy: { selected_angle: "Verification before autonomy" },
    brandProfile: {
      display_name: "Mahesh",
      forbidden_phrases: ["game-changer", "delve"],
    },
  });
  assert.match(prompt, /Verification before autonomy/);
  assert.match(prompt, /game-changer, delve/);
  assert.match(prompt, /NEVER fabricate statistics/);
});

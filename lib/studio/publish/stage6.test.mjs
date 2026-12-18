import test from "node:test";
import assert from "node:assert/strict";
import {
  buildDeliverablePublishSnapshot,
  groupCalendarByDate,
  normalizeCalendarInput,
} from "./domain.ts";
import {
  buildDiscussionIntelligencePrompt,
  parseDiscussionIntelligence,
} from "../engage/domain.ts";

test("normalizeCalendarInput validates dates, times, formats, and statuses", () => {
  const normalized = normalizeCalendarInput({
    title: "  AI Reliability Thread  ",
    format: "discussion",
    scheduledDate: "2026-12-22",
    scheduledTime: "10:30",
    timezone: "Asia/Kolkata",
    status: "approved",
    notes: "Review before clicking Publish.",
  });

  assert.equal(normalized.title, "AI Reliability Thread");
  assert.equal(normalized.format, "discussion");
  assert.equal(normalized.scheduledDate, "2026-12-22");
  assert.equal(normalized.scheduledTime, "10:30");
  assert.equal(normalized.status, "approved");

  assert.throws(() => normalizeCalendarInput({ title: "", scheduledDate: "2026-12-22" }), /title/i);
  assert.throws(
    () => normalizeCalendarInput({ title: "Bad date", scheduledDate: "2026-02-30" }),
    /YYYY-MM-DD/,
  );
  assert.throws(
    () => normalizeCalendarInput({ title: "Bad time", scheduledDate: "2026-12-22", scheduledTime: "25:00" }),
    /HH:MM/,
  );
});

test("groupCalendarByDate orders dates and times ascending", () => {
  const grouped = groupCalendarByDate([
    { scheduled_date: "2026-12-24", scheduled_time: "14:00", id: "c" },
    { scheduled_date: "2026-12-20", scheduled_time: "16:00", id: "b" },
    { scheduled_date: "2026-12-20", scheduled_time: "09:00", id: "a" },
  ]);

  assert.equal(grouped.length, 2);
  assert.equal(grouped[0].date, "2026-12-20");
  assert.deepEqual(
    grouped[0].items.map((x) => x.id),
    ["a", "b"],
  );
  assert.equal(grouped[1].date, "2026-12-24");
});

test("buildDeliverablePublishSnapshot handles text, discussion, poll, and hands off binary formats", () => {
  const textSnap = buildDeliverablePublishSnapshot("text", {
    hook: "Most AI launches stall on evaluation.",
    body: "Deterministic suites catch regressions before users do.",
    cta: "How does your team test prompts?",
  });
  assert.equal(textSnap.supported, true);
  if (textSnap.supported) {
    assert.match(textSnap.commentary, /Most AI launches stall/);
    assert.match(textSnap.commentary, /Deterministic suites/);
  }

  const pollSnap = buildDeliverablePublishSnapshot("poll", {
    question: "Where do agent rollouts fail first?",
    options: ["No regression evals", "Unclear sources", "Latency"],
    companionPost: "Quick field check with builders.",
  });
  assert.equal(pollSnap.supported, true);
  if (pollSnap.supported) {
    assert.match(pollSnap.commentary, /1\) No regression evals/);
    assert.match(pollSnap.summaryNote, /native poll widgets/i);
  }

  const videoSnap = buildDeliverablePublishSnapshot("video", { title: "Demo" }, { projectId: "p1" });
  assert.equal(videoSnap.supported, false);
  if (!videoSnap.supported) {
    assert.equal(videoSnap.handoffHref, "/video");
  }

  const carouselSnap = buildDeliverablePublishSnapshot("carousel", {}, { projectId: "p1" });
  assert.equal(carouselSnap.supported, false);
  if (!carouselSnap.supported) {
    assert.equal(carouselSnap.handoffHref, "/studio/p1");
  }
});

test("Discussion intelligence prompt includes grounding guard and parser normalizes bounded output", () => {
  const prompt = buildDiscussionIntelligencePrompt({
    postExcerpt: "We cut release rollbacks by adding schema checks before deploy.",
    intent: "constructive_question",
    style: "Analytical",
  });
  assert.match(prompt, /NEVER invent statistics/i);
  assert.match(prompt, /HUMAN REVIEW only/i);

  const parsed = parseDiscussionIntelligence({
    discussionSummary: "Author explains schema checks lowered release rollbacks.",
    keyClaims: ["Schema checks ran before deploy.", "Schema checks ran before deploy."],
    followUpQuestions: [
      "Which schema failures occurred most often?",
      "How fast did checks run in CI?",
      "Did strict validation slow hotfixes?",
      "How were legacy payloads handled?",
      "Extra fifth question dropped",
    ],
    suggestions: [
      {
        angle: "CI Latency Tradeoff",
        comment: "How did your team keep pre-deploy schema validation fast enough for urgent hotfixes?",
        rationale: "Connects reliability claim to real engineering tradeoff.",
      },
    ],
  });

  assert.equal(parsed.keyClaims.length, 1);
  assert.equal(parsed.followUpQuestions.length, 4);
  assert.equal(parsed.suggestions.length, 1);
  assert.equal(parsed.suggestions[0].angle, "CI Latency Tradeoff");
});

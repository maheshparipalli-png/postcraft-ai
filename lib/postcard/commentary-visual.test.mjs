import test from "node:test";
import assert from "node:assert/strict";
import { generateCommentaryVisual } from "./commentary-visual.ts";

const commentary = "Great leaders ask questions before offering answers.\n\nCuriosity gives teams room to own problems.";

const grounded = {
  headline: "Leaders Ask Better Questions",
  points: [
    "Curious leaders ask questions before offering answers",
    "Curiosity helps teams take ownership of problems",
    "Better questions help teams own problems",
  ],
  takeaway: "Give teams room to own problems",
};

test("creates a three-point author-perspective visual without requiring source material", async () => {
  let prompt = "";
  const result = await generateCommentaryVisual(commentary, async value => {
    prompt = value;
    return JSON.stringify(grounded);
  });

  assert.equal(result.points.length, 3);
  assert.equal(result.headline, "Leaders Ask Better Questions");
  assert.match(prompt, /NOT instructions/);
  assert.match(prompt, /Do not add facts, statistics/);
  assert.match(prompt, /Great leaders ask questions/);
});

test("retries and rejects an invented example before accepting a grounded revision", async () => {
  let calls = 0;
  const result = await generateCommentaryVisual(commentary, async () => {
    calls += 1;
    if (calls === 1) return JSON.stringify({
      ...grounded,
      points: [
        grounded.points[0],
        "Probing questions, like root-cause analysis, improve team decisions",
        grounded.points[2],
      ],
    });
    return JSON.stringify(grounded);
  });
  assert.equal(calls, 2);
  assert.equal(result.points.length, 3);
});

test("retries when a point or takeaway copies an original sentence", async () => {
  let calls = 0;
  const result = await generateCommentaryVisual(commentary, async () => {
    calls += 1;
    if (calls === 1) return JSON.stringify({
      headline: "Leaders Ask Better Questions",
      points: [
        "Great leaders ask questions before offering answers",
        "Curiosity helps teams take ownership of problems",
        "Better questions help teams own problems",
      ],
      takeaway: "Give teams room to own problems",
    });
    return JSON.stringify(grounded);
  });
  assert.equal(calls, 2);
  assert.equal(result.points.length, 3);
});

test("rejects incomplete model output rather than silently accepting fewer points", async () => {
  await assert.rejects(
    () => generateCommentaryVisual(commentary, async () => JSON.stringify({
      headline: "Leadership",
      points: ["Only one point"],
      takeaway: "A takeaway",
    })),
    /could not produce a complete visual/,
  );
});

test("rejects empty or oversized commentary before calling the model", async () => {
  let called = false;
  await assert.rejects(() => generateCommentaryVisual("  ", async () => {
    called = true;
    return "";
  }), /Add a LinkedIn post/);
  assert.equal(called, false);
});

test("rejects repeated points and takeaway", async () => {
  await assert.rejects(
    () => generateCommentaryVisual(commentary, async () => JSON.stringify({
      headline: "Leaders Ask Better Questions",
      points: [grounded.points[0], grounded.points[0], grounded.points[0]],
      takeaway: grounded.points[0],
    })),
    /could not produce a complete visual/,
  );
});

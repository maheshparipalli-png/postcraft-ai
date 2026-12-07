import test from "node:test";
import assert from "node:assert/strict";
import { generateOptionalEditorialCard, POSTCARD_UNAVAILABLE } from "./editorial-card.ts";

test("returns validated PostCard content unchanged", async () => {
  const card = { points: ["Fact one", "Fact two", "Fact three"], takeaway: "A factual conclusion" };
  assert.deepEqual(await generateOptionalEditorialCard(async () => card), {
    cardPoints: card.points, cardTakeaway: card.takeaway, cardWarning: "",
  });
});

test("a PostCard validation failure does not reject an already validated editorial result", async () => {
  const editorial = { post: "A validated draft.", angle: "A selected angle" };
  const card = await generateOptionalEditorialCard(async () => {
    throw new Error("QUALITY CHECK FAILED: Perspective stays in LinkedIn text");
  });
  assert.deepEqual({ ...editorial, ...card }, {
    ...editorial, cardPoints: [], cardTakeaway: "", cardWarning: POSTCARD_UNAVAILABLE,
  });
});

test("does not return partially generated PostCard content as valid", async () => {
  const card = await generateOptionalEditorialCard(async () => ({ points: ["Only one point"], takeaway: "" }));
  assert.deepEqual(card, { cardPoints: [], cardTakeaway: "", cardWarning: POSTCARD_UNAVAILABLE });
});

import test from "node:test";
import assert from "node:assert/strict";
import { generateOptionalEditorialCard, POSTCARD_UNAVAILABLE } from "./editorial-card.ts";

test("returns validated PostCard content unchanged", async () => {
  const card = { points: ["Fact one", "Fact two", "Fact three"], takeaway: "A factual conclusion", mode: "facts" };
  assert.deepEqual(await generateOptionalEditorialCard(async () => card), {
    cardPoints: card.points, cardTakeaway: card.takeaway, cardMode: "facts", cardWarning: "",
  });
});

test("a PostCard validation failure does not reject an already validated editorial result", async () => {
  const editorial = { post: "A validated draft.", angle: "A selected angle" };
  const card = await generateOptionalEditorialCard(async () => {
    throw new Error("QUALITY CHECK FAILED: Perspective stays in LinkedIn text");
  });
  assert.deepEqual({ ...editorial, ...card }, {
    ...editorial, cardPoints: [], cardTakeaway: "", cardMode: null, cardWarning: POSTCARD_UNAVAILABLE,
  });
});

test("does not return partially generated PostCard content as valid", async () => {
  const card = await generateOptionalEditorialCard(async () => ({ points: ["Only one point"], takeaway: "" }));
  assert.deepEqual(card, { cardPoints: [], cardTakeaway: "", cardMode: null, cardWarning: POSTCARD_UNAVAILABLE });
});

test("accepts a genuine single fact without a fabricated closing", async () => {
  assert.deepEqual(await generateOptionalEditorialCard(async () => ({ points: ["A verified source fact"], takeaway: "", mode: "facts" })), {
    cardPoints: ["A verified source fact"], cardTakeaway: "", cardMode: "facts", cardWarning: "",
  });
});

test("preserves an explicitly prepared headline-only card", async () => {
  assert.deepEqual(await generateOptionalEditorialCard(async () => ({ points: [], takeaway: "", mode: "headline" })), {
    cardPoints: [], cardTakeaway: "", cardMode: "headline", cardWarning: "",
  });
});

import test from "node:test";
import assert from "node:assert/strict";
import { extractFinishedPost } from "./post-output.mjs";

const plainPost = Array.from({ length: 130 }, (_, index) => `word${index + 1}`).join(" ");

test("extracts a finished post from the required JSON contract", () => {
  assert.equal(extractFinishedPost(JSON.stringify({ post: plainPost })), plainPost);
});

test("accepts a complete plain-text post when a provider omits the JSON wrapper", () => {
  assert.equal(extractFinishedPost(plainPost), plainPost);
});

test("accepts plain-text output in the editorial quality gate's 60-99 word range", () => {
  const shorterDraft = Array.from({ length: 75 }, (_, index) => `shortword${index + 1}`).join(" ");
  assert.equal(extractFinishedPost(shorterDraft), shorterDraft);
});

test("rejects short prose and malformed JSON instead of treating it as a post", () => {
  assert.equal(extractFinishedPost("Here is a LinkedIn post."), "");
  assert.equal(extractFinishedPost('{"post": "unfinished'), "");
});


test("extracts common provider JSON text fields without accepting arbitrary objects", () => {
  assert.equal(extractFinishedPost(JSON.stringify({ content: plainPost })), plainPost);
  assert.equal(extractFinishedPost(JSON.stringify({ linkedin_post: plainPost })), plainPost);
  assert.equal(extractFinishedPost(JSON.stringify({ message: plainPost })), "");
});


test("recovers a recognized post field from a short provider preamble or JSON fence", () => {
  assert.equal(extractFinishedPost("Result:\n" + JSON.stringify({ post: plainPost }) + "\nDone."), plainPost);
  assert.equal(extractFinishedPost("\x60\x60\x60json\n" + JSON.stringify({ post: plainPost }) + "\n\x60\x60\x60"), plainPost);
});


test("allows bounded long provider output for the editorial compaction stage", () => {
  const longDraft = Array.from({ length: 426 }, (_, index) => `sentenceword${index + 1}`).join(" ");
  assert.equal(extractFinishedPost(longDraft), longDraft);
  assert.equal(extractFinishedPost("x".repeat(10001)), "");
});

import test from "node:test";
import assert from "node:assert/strict";
import { extractFinishedPost, parseGroundingDecision, hasForbiddenPostFormatting, findUnsupportedQuotes, reviewedDraftTakeaway } from "./post-output.mjs";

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

test("accepts explicit post labels, while rejecting incomplete unstructured output", () => {
  assert.equal(extractFinishedPost("Post: " + plainPost), plainPost);
  assert.equal(extractFinishedPost("Post: a fragment"), "");
});

test("grounding requires an explicit consistent decision and concrete rejection reason", () => {
  assert.deepEqual(parseGroundingDecision("SUPPORTED"), { supported: true, unsupportedClaims: [] });
  assert.deepEqual(parseGroundingDecision("UNSUPPORTED: The source does not report increased adoption."), { supported: false, unsupportedClaims: ["The source does not report increased adoption."] });
  assert.equal(parseGroundingDecision('{"supported":false,"unsupportedClaims":[]}'), null);
  assert.equal(parseGroundingDecision('{"supported":true,"unsupportedClaims":["New revenue"]}'), null);
  assert.equal(parseGroundingDecision("Probably supported."), null);
});

test("readable paragraphs and monetary values pass the formatting check", () => {
  assert.equal(hasForbiddenPostFormatting("It costs $10.\n\nA 20% saving could matter for a café."), false);
  assert.equal(hasForbiddenPostFormatting("Plain text\n\n- Bullet"), true);
  assert.equal(hasForbiddenPostFormatting("Hidden\u200bcharacter"), true);
  assert.equal(hasForbiddenPostFormatting("Emoji \u{1f600}"), true);
});

test("detects invented verbatim quotations even when the wording is plausible", () => {
  const source = 'The author described the episode as a disaster. The professor said, “The response lacked evidence.”';
  assert.deepEqual(findUnsupportedQuotes('The professor described it as "communication disaster".', source), ["communication disaster"]);
  assert.deepEqual(findUnsupportedQuotes('The professor said "The response lacked evidence."', source), []);
});

test("displayed insight is taken directly from the reviewed draft, not an unverified candidate angle", () => {
  const post = "Amazon introduced a new feature. The option to disable it respects different reading preferences. How would you balance extra detail and usability?";
  assert.equal(reviewedDraftTakeaway(post), "The option to disable it respects different reading preferences.");
});

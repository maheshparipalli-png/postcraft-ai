import test from "node:test";
import assert from "node:assert/strict";
import { decodeHtmlEntities } from "./decode-html.ts";

test("HTML entity decoding handles nested RSS URL escaping", () => {
  assert.equal(decodeHtmlEntities("https:&amp;#x2F;&amp;#x2F;example.org&#47;story"), "https://example.org/story");
  assert.equal(decodeHtmlEntities("https:&amp;amp;#x2F;&amp;amp;#x2F;example.org"), "https://example.org");
});

test("HTML entity decoding restores apostrophes in discovery copy", () => {
  assert.equal(
    decodeHtmlEntities("Entrepreneurs won&#039;t just delegate work to AI. They&#039;ll teach AI to delegate it."),
    "Entrepreneurs won't just delegate work to AI. They'll teach AI to delegate it.",
  );
  assert.equal(
    decodeHtmlEntities("Entrepreneurs won&amp;#039;t just delegate work to AI. They&amp;#039;ll teach AI to delegate it."),
    "Entrepreneurs won't just delegate work to AI. They'll teach AI to delegate it.",
  );
});

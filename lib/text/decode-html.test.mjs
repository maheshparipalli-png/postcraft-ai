import test from "node:test";
import assert from "node:assert/strict";
import { decodeHtmlEntities } from "./decode-html.ts";

test("HTML entity decoding handles nested RSS URL escaping", () => {
  assert.equal(decodeHtmlEntities("https:&amp;#x2F;&amp;#x2F;example.org&#47;story"), "https://example.org/story");
  assert.equal(decodeHtmlEntities("https:&amp;amp;#x2F;&amp;amp;#x2F;example.org"), "https://example.org");
});

import test from "node:test";
import assert from "node:assert/strict";
import { parseFeed } from "./feed.ts";

test("parses namespace-prefixed Atom entries and resolves publisher-relative links", () => {
  const xml = `<?xml version="1.0"?><ns6:feed xmlns:ns6="http://www.w3.org/2005/Atom"><ns6:entry><ns6:title>HBR leadership research update</ns6:title><ns6:link href="/2026/12/leadership-research" rel="alternate"/><ns6:published>2026-12-03T13:25:58Z</ns6:published><ns6:summary><![CDATA[<p>Why leadership teams need better evidence.</p>]]></ns6:summary></ns6:entry></ns6:feed>`;
  const items = parseFeed(xml, "https://hbr.org/");
  assert.equal(items.length, 1);
  assert.equal(items[0].link, "https://hbr.org/2026/12/leadership-research");
  assert.equal(items[0].summary, "Why leadership teams need better evidence.");
  assert.equal(items[0].publishedAt, "2026-12-03T13:25:58.000Z");
});

test("continues to parse ordinary RSS item blocks", () => {
  const xml = `<rss><channel><item><title>A useful business research story</title><link>https://example.com/story</link><description><![CDATA[<p>A detailed summary of the research.</p>]]></description><pubDate>Thu, 03 Dec 2026 13:25:58 GMT</pubDate></item></channel></rss>`;
  const items = parseFeed(xml);
  assert.equal(items.length, 1);
  assert.equal(items[0].link, "https://example.com/story");
  assert.match(items[0].summary, /detailed summary/);
});

import test from "node:test";
import assert from "node:assert/strict";
import { extractJsonLdArticleBody } from "./article-content.mjs";

const articleBody = "A publisher-authored article body with enough detail to be useful. ".repeat(8);

test("extracts articleBody from a JSON-LD NewsArticle when no article element exists", () => {
  const html = `<html><head><script type="application/ld+json">${JSON.stringify({
    "@context": "https://schema.org",
    "@type": "NewsArticle",
    headline: "A real publisher headline",
    articleBody,
  })}</script></head><body><nav>Home Latest News Sign in</nav></body></html>`;
  assert.equal(extractJsonLdArticleBody(html), articleBody.trim());
});

test("finds articleBody inside a JSON-LD graph and nested arrays", () => {
  const html = `<script type="application/ld+json">${JSON.stringify({
    "@graph": [{ "@type": "WebPage" }, [{ "@type": "NewsArticle", articleBody }]],
  })}</script>`;
  assert.equal(extractJsonLdArticleBody(html), articleBody.trim());
});

test("ignores short metadata, malformed JSON-LD and unrelated page markup", () => {
  const html = `<script type="application/ld+json">{"@type":"NewsArticle","articleBody":"Too short."}</script><article><p>${articleBody}</p></article>`;
  assert.equal(extractJsonLdArticleBody(html), "");
  assert.equal(extractJsonLdArticleBody("<html><body><article>Page chrome</article></body></html>"), "");
});

test("bounds extracted article text to 12,000 characters", () => {
  const longBody = "article detail ".repeat(1200);
  const html = `<script type="application/ld+json">${JSON.stringify({ "@type": "Article", articleBody: longBody })}</script>`;
  assert.equal(extractJsonLdArticleBody(html).length, 12000);
});

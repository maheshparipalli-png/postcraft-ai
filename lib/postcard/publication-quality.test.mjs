import test from "node:test";
import assert from "node:assert/strict";
import { hasEditorialPlaceholder, isCopiedSourceText, isNearDuplicatePublication, publicationSourceIdentity, publicationTextQualityIssues } from "./publication-quality.ts";

const post = "Warehouse robots are improving picking speed, but the handoff between automated and manual tasks still determines how reliably an entire shift can operate. Teams need to measure the time spent waiting at each transfer before adding another machine to the floor.";

test("rejects embedded old editorial filler, unresolved entities and broken characters", () => {
  const placeholder = "A recent source-backed development. Review the linked reporting and identify the practical consequence before publishing.";
  assert.equal(hasEditorialPlaceholder(`${post}\n\n${placeholder}`), true);
  assert.ok(publicationTextQualityIssues(`${post}\n\n${placeholder}`, true).some(issue => issue.includes("placeholder")));
  assert.ok(publicationTextQualityIssues(`${post} &amp;`, true).some(issue => issue.includes("HTML entities")));
  assert.ok(publicationTextQualityIssues(`${post}\uFFFD`, true).some(issue => issue.includes("encoding")));
  assert.deepEqual(publicationTextQualityIssues(post, true), []);
  assert.deepEqual(publicationTextQualityIssues("Congratulations!"), []);
});

test("rejects source-only credit and duplicated substantive sentences", () => {
  assert.ok(publicationTextQualityIssues("Source: https://example.org/report", true).length);
  assert.ok(publicationTextQualityIssues(`${post}\n\n${post}`, true).some(issue => issue.includes("repeated")));
});

test("detects equivalent recent publications and does not block different professional analysis", () => {
  assert.equal(isNearDuplicatePublication(post, post.toUpperCase().replaceAll(",", "") + "\n\nSource: https://example.org/report"), true);
  assert.equal(isNearDuplicatePublication(post, post + " This matters to shift supervisors."), true);
  assert.equal(isNearDuplicatePublication(post, "Retail teams should ask whether seasonal promotions drive purchases from new customers or merely shift orders that loyal buyers would have placed next month."), false);
  assert.equal(isCopiedSourceText(post, `Earlier reporting: ${post} The project ends next year.`), true);
});

test("canonical source equivalence handles older tracking links and www", () => {
  assert.equal(publicationSourceIdentity("http://www.example.org/report/?q=a&b=2&utm_source=news#overview"), publicationSourceIdentity("https://example.org/report?b=2&q=a"));
  assert.notEqual(publicationSourceIdentity("https://example.org/report?q=a"), publicationSourceIdentity("https://example.org/report?q=b"));
});

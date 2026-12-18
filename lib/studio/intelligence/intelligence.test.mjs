import test from "node:test";
import assert from "node:assert/strict";
import zlib from "node:zlib";
import {
  extractPdfReadableText,
  inspectUploadedAsset,
  isLinkedInPostUrl,
  parseIntelligenceResponse,
} from "./domain.ts";
import {
  buildApplyInspirationProjectInput,
  normalizeInspirationInput,
  parseInspirationAnalysis,
} from "../inspiration/domain.ts";

test("isLinkedInPostUrl allows valid manual LinkedIn post URLs and rejects others", () => {
  assert.equal(isLinkedInPostUrl("https://www.linkedin.com/posts/example_ai-activity-123456"), true);
  assert.equal(isLinkedInPostUrl("https://www.linkedin.com/feed/update/urn:li:activity:123456/"), true);
  assert.equal(isLinkedInPostUrl("https://www.linkedin.com/pulse/why-systems-win-author/"), true);
  assert.equal(isLinkedInPostUrl("https://evil.com/posts/123"), false);
  assert.equal(isLinkedInPostUrl("javascript:alert(1)"), false);
});

test("inspectUploadedAsset validates PNG, JPEG, WEBP, PDF magic bytes and rejects spoofed files", () => {
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
  assert.equal(inspectUploadedAsset(png).mimeType, "image/png");

  const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);
  assert.equal(inspectUploadedAsset(jpg).mimeType, "image/jpeg");

  const webp = Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBP"), Buffer.alloc(4)]);
  assert.equal(inspectUploadedAsset(webp).mimeType, "image/webp");

  const pdf = Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n", "latin1");
  assert.equal(inspectUploadedAsset(pdf).mimeType, "application/pdf");
  assert.throws(() => inspectUploadedAsset(pdf, "image/png"), /signature does not match/);
  assert.throws(() => inspectUploadedAsset(png, "application/pdf"), /signature does not match/);

  const exe = Buffer.from("MZ\x90\x00\x03\x00\x00\x00fake-binary", "latin1");
  assert.throws(() => inspectUploadedAsset(exe), /Unsupported file signature/);
});

test("extractPdfReadableText reads uncompressed and FlateDecode PDF text streams", () => {
  const compressedStream = zlib.deflateSync(
    Buffer.from("BT /F1 12 Tf 72 700 Td (PostCraft Studio PDF Check) Tj [(Multi-) -20 (Format)] TJ ET", "latin1"),
  );
  const pdf = Buffer.concat([
    Buffer.from("%PDF-1.4\n1 0 obj << /Length 99 >>\nstream\n", "latin1"),
    compressedStream,
    Buffer.from("\nendstream\nendobj\n%%EOF", "latin1"),
  ]);
  const text = extractPdfReadableText(pdf);
  assert.match(text, /PostCraft Studio PDF Check/);
  assert.match(text, /Multi-Format/);
});

test("parseIntelligenceResponse normalizes categories, angles, gaps, and valid deliverable formats", () => {
  const parsed = parseIntelligenceResponse(
    {
      topicSummary: "Teams struggle with prompt drift.",
      claims: [
        { statement: "Unit tests caught regression.", category: "verified_fact", evidenceRef: "Source 1" },
        { statement: "Hallucinated status should fall back.", category: "bogus_cat", evidenceRef: "Note" },
      ],
      factGaps: ["How many minutes did review take?"],
      editorialAngles: [
        { angle: "Operational reliability", thesis: "Treat prompts as tested interfaces.", why: "Prevents outages.", evidence: "Unit tests" },
      ],
      recommendedFormats: ["text", "INVALID", "carousel", "video", "text"],
    },
    "Prompt testing",
  );

  assert.equal(parsed.claims.length, 2);
  assert.equal(parsed.claims[0].category, "verified_fact");
  assert.equal(parsed.claims[1].category, "hypothesis");
  assert.deepEqual(parsed.recommendedFormats, ["text", "carousel", "video"]);
  assert.equal(parsed.editorialAngles.length, 1);
});

test("inspiration normalization, analysis parsing, and non-plagiarizing project apply", () => {
  const input = normalizeInspirationInput({
    sourceMethod: "text",
    rawText: "Most AI tools fail in production because teams skip evaluation suites.",
    tags: ["AI", "Engineering", "ai"],
  });
  assert.deepEqual(input.tags, ["ai", "engineering"]);

  const analysis = parseInspirationAnalysis(
    { hookArchetype: "Contrarian diagnosis", structurePattern: "Claim -> Root cause -> Checklist -> Question" },
    "text",
  );
  assert.equal(analysis.hookArchetype, "Contrarian diagnosis");

  const projectInput = buildApplyInspirationProjectInput({
    inspirationTitle: input.title,
    sourceUrl: null,
    analysis,
    userTopic: "Why evaluation tests beat ad-hoc prompt tweaking",
    userNotes: "We added 363 deterministic unit tests in Stage 2.",
  });
  assert.equal(projectInput.sourceKind, "inspiration");
  assert.match(projectInput.summary, /never copy source claims or wording/);
  assert.match(projectInput.summary, /363 deterministic unit tests/);
});

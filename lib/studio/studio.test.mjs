import test from "node:test";
import assert from "node:assert/strict";
import { activeStudioSection, STUDIO_SECTIONS } from "./navigation.ts";
import {
  DELIVERABLE_FORMAT_METADATA,
  normalizeBrandProfileInput,
  normalizeProjectInput,
  seedBrandProfileFromPostCard,
} from "./projects-domain.ts";

test("STUDIO_SECTIONS covers all 6 non-admin sections and routes map accurately", () => {
  assert.deepEqual(
    STUDIO_SECTIONS.map((s) => s.id),
    ["home", "discover", "create", "engage", "publish", "analyse"],
  );
  assert.equal(activeStudioSection("/home"), "home");
  assert.equal(activeStudioSection("/settings/brand"), "home");
  assert.equal(activeStudioSection("/"), "discover");
  assert.equal(activeStudioSection("/ideas"), "discover");
  assert.equal(activeStudioSection("/discover/inspiration"), "discover");
  assert.equal(activeStudioSection("/studio/abc"), "create");
  assert.equal(activeStudioSection("/postcard-v2"), "create");
  assert.equal(activeStudioSection("/video"), "create");
  assert.equal(activeStudioSection("/comment"), "engage");
  assert.equal(activeStudioSection("/engage"), "engage");
  assert.equal(activeStudioSection("/publish"), "publish");
  assert.equal(activeStudioSection("/auto-publish"), "publish");
  assert.equal(activeStudioSection("/auto-post"), "publish");
  assert.equal(activeStudioSection("/workspace"), "publish");
  assert.equal(activeStudioSection("/analyse"), "analyse");
  assert.equal(activeStudioSection("/admin"), null);
});

test("normalizeProjectInput validates URLs, infers source kind, and derives title", () => {
  const youtube = normalizeProjectInput({
    sourceUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
  });
  assert.equal(youtube.sourceKind, "youtube");
  assert.equal(youtube.title, "Source: www.youtube.com");

  const youtubeWithSummary = normalizeProjectInput({
    sourceUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    summary: "Notes from founder interview",
  });
  assert.equal(youtubeWithSummary.title, "Notes from founder interview");

  const textProject = normalizeProjectInput({
    summary: "Why AI reliability depends on verifiable workflow state\nSecond paragraph",
  });
  assert.equal(textProject.sourceKind, "text");
  assert.equal(textProject.title, "Why AI reliability depends on verifiable workflow state");

  assert.throws(() => normalizeProjectInput({ sourceUrl: "javascript:alert(1)" }), /http:\/\/ or https:\/\//);
  assert.throws(() => normalizeProjectInput({}), /Enter a project title/);
});

test("normalizeBrandProfileInput enforces required display name and trims arrays", () => {
  assert.throws(() => normalizeBrandProfileInput({ displayName: "   " }), /Display name is required/);
  const normalized = normalizeBrandProfileInput({
    displayName: "Mahesh Paripalli",
    headline: "Building practical AI workflows",
    handle: "@mahesh",
    audience: "Founders & engineering leaders",
    industry: "AI Software",
    toneRules: { voice: "Direct and analytical" },
    voiceSamples: ["Sample 1", "", "Sample 2"],
    forbiddenPhrases: ["game-changer", "", "delve"],
  });
  assert.deepEqual(normalized.voiceSamples, ["Sample 1", "Sample 2"]);
  assert.deepEqual(normalized.forbiddenPhrases, ["game-changer", "delve"]);

  const seeded = seedBrandProfileFromPostCard({ name: "Mahesh", handle: "@mahesh" });
  assert.equal(seeded.displayName, "Mahesh");
  assert.equal(seeded.handle, "@mahesh");
});

test("DELIVERABLE_FORMAT_METADATA includes core Stage 4-6 formats", () => {
  const formats = new Set(DELIVERABLE_FORMAT_METADATA.map((item) => item.format));
  for (const required of ["text", "poster", "carousel", "video", "article", "newsletter", "poll"]) {
    assert.ok(formats.has(required), `Missing deliverable format ${required}`);
  }
});

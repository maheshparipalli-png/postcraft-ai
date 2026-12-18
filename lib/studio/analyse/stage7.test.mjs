import test from "node:test";
import assert from "node:assert/strict";
import {
  aggregateAnalyticsSnapshots,
  buildAnalyticsRecommendationsPrompt,
  computeEngagementRatePct,
  normalizeAnalyticsSnapshotInput,
  parseAnalyticsRecommendations,
  parseLinkedinMetricsCsv,
} from "./domain.ts";

test("normalizeAnalyticsSnapshotInput validates metrics, dates, and formats cleanly", () => {
  const normalized = normalizeAnalyticsSnapshotInput({
    title: "Agent Evals Playbook",
    format: "carousel",
    topic: "AI Reliability",
    hookStyle: "contrarian_claim",
    impressions: "1250",
    reactions: 42,
    comments: 8,
    reposts: 4,
    clicks: 16,
    capturedAt: "2026-12-18",
  });

  assert.equal(normalized.title, "Agent Evals Playbook");
  assert.equal(normalized.format, "carousel");
  assert.equal(normalized.impressions, 1250);
  assert.equal(normalized.reactions, 42);
  assert.throws(
    () => normalizeAnalyticsSnapshotInput({ title: "Neg", impressions: -10 }),
    /non-negative/i,
  );
  assert.throws(
    () => normalizeAnalyticsSnapshotInput({ title: "", impressions: 100 }),
    /title/i,
  );
});

test("parseLinkedinMetricsCsv parses valid CSV rows and rejects missing required headers", () => {
  const rows = parseLinkedinMetricsCsv(
    [
      "title,format,topic,hook_style,impressions,reactions,comments,reposts,clicks,captured_at",
      '"Why Evals Matter",carousel,"AI Systems",concrete_data,2000,80,12,8,20,2026-12-17',
      "Short Text Test,text,Product,open_question,500,10,2,0,3,2026-12-18",
    ].join("\n"),
  );

  assert.equal(rows.length, 2);
  assert.equal(rows[0].format, "carousel");
  assert.equal(rows[0].impressions, 2000);
  assert.equal(rows[1].topic, "Product");

  assert.throws(
    () => parseLinkedinMetricsCsv("format,reactions\ncarousel,12"),
    /impressions/i,
  );
});

test("aggregateAnalyticsSnapshots computes zero-safe engagement rates and groupings", () => {
  assert.equal(computeEngagementRatePct(0, 5, 1, 0, 0), null);
  assert.equal(computeEngagementRatePct(1000, 30, 10, 5, 5), 5);

  const summary = aggregateAnalyticsSnapshots([
    {
      id: "1",
      publication_id: null,
      deliverable_id: null,
      project_id: null,
      title: "Carousel A",
      format: "carousel",
      topic: "AI Reliability",
      hook_style: "concrete_data",
      source: "user_import",
      impressions: 2000,
      reactions: 60,
      comments: 20,
      reposts: 10,
      clicks: 10,
      audience_notes: "Strong saves from engineering leads.",
      captured_at: "2026-12-17T00:00:00Z",
    },
    {
      id: "2",
      publication_id: null,
      deliverable_id: null,
      project_id: null,
      title: "Text B",
      format: "text",
      topic: "Workflow Design",
      hook_style: "open_question",
      source: "linkedin_export",
      impressions: 1000,
      reactions: 20,
      comments: 5,
      reposts: 0,
      clicks: 5,
      audience_notes: "",
      captured_at: "2026-12-18T00:00:00Z",
    },
  ]);

  assert.equal(summary.totals.snapshotCount, 2);
  assert.equal(summary.totals.impressions, 3000);
  assert.equal(summary.totals.totalEngagements, 130);
  assert.equal(summary.totals.engagementRatePct, 4.33);
  assert.equal(summary.byFormat[0].key, "carousel");
  assert.equal(summary.byTopic[0].key, "AI Reliability");
  assert.equal(summary.audienceSignals.length, 1);

  const prompt = buildAnalyticsRecommendationsPrompt({
    summary,
    inventoryStats: { publishedPosts: 2, publishedVideos: 0, activeDrafts: 1, studioDeliverables: 4 },
  });
  assert.match(prompt, /NEVER invent impressions/i);

  const recs = parseAnalyticsRecommendations({ executiveReadout: "Carousels drove 5.0% engagement." }, true);
  assert.match(recs.executiveReadout, /Carousels drove/);
});

test("rejects invalid integers, UUIDs and malformed CSV without silently importing rows", () => {
  for (const impressions of [1.5, "1.5", "1,2", "1e3", 2147483648, true]) {
    assert.throws(() => normalizeAnalyticsSnapshotInput({ title: "Metrics", impressions }), /non-negative integer/);
  }
  assert.throws(() => normalizeAnalyticsSnapshotInput({ title: "Metrics", projectId: "invalid" }), /UUID/);
  for (const csv of ["title,impressions\nExample,", "title,impressions\nExample,10,20",
                     'title,impressions\n"Example,10', "title,impressions\n" + "Example,1\n".repeat(51)]) {
    assert.throws(() => parseLinkedinMetricsCsv(csv));
  }
  assert.equal(normalizeAnalyticsSnapshotInput({ title: "Metrics", impressions: "1,234" }).impressions, 1234);
});

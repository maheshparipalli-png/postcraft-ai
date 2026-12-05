import test from "node:test";
import assert from "node:assert/strict";
import { buildTrendIntelligence, calculateTrend, scoreEditorialOpportunity } from "./trend-intelligence.mjs";

const NOW = "2026-12-02T12:00:00.000Z";

function story(id, topicId, daysAgo, source_name = "Source A", title = `Story ${id}`) {
  return {
    id,
    title,
    source_name,
    source_key: source_name.toLowerCase().replace(/\s+/g, "-"),
    published_at: new Date(Date.parse(NOW) - daysAgo * 86_400_000).toISOString(),
    event_key: `event:${topicId}:${id}`,
    event_confidence: 0.9,
    topic_intelligence: {
      primaryTopic: topicId,
      topics: [{ id: topicId, name: topicId, confidence: 0.9 }],
    },
  };
}

test("builds a rising trend from recent multi-source stories", () => {
  const stories = [
    story("1", "ai-coding-agents", 2, "A"),
    story("2", "ai-coding-agents", 5, "B"),
    story("3", "ai-coding-agents", 10, "C"),
    story("4", "ai-coding-agents", 45, "A"),
  ];
  const trend = calculateTrend("ai-coding-agents", stories, { now: NOW });
  assert.equal(trend.storyCount, 4);
  assert.equal(trend.eventCount, 4);
  assert.equal(trend.recentStoryCount, 3);
  assert.equal(trend.recent30EventCount, 3);
  assert.equal(trend.sourceCount, 3);
  assert.equal(trend.independentSourceCount, 3);
  assert.ok(trend.momentum > 0.5);
  assert.ok(trend.velocity7d >= 0 && trend.velocity7d <= 1);
  assert.ok(trend.velocity30d >= 0 && trend.velocity30d <= 1);
  assert.ok(trend.acceleration7d >= 0 && trend.acceleration7d <= 1);
  assert.equal(trend.lifecycle, "RISING");
  assert.equal(trend.momentumDirection, "accelerating");
  assert.ok(["moderate", "strong"].includes(trend.evidenceStrength));
  assert.match(trend.explanation, /last 7 days/);
  assert.match(trend.explanation, /independent sources/);
  assert.match(trend.explanationHeadline, /activity/i);
  assert.match(trend.opportunityRationale, /Editorial opportunity is driven by/);
});

test("marks old topics stale", () => {
  const trend = calculateTrend("memory-and-learning", [story("1", "memory-and-learning", 220)], { now: NOW });
  assert.equal(trend.lifecycle, "STALE");
  assert.ok(trend.freshness < 0.1);
  assert.equal(trend.recent7StoryCount, 0);
  assert.equal(trend.baseline90StoryCount, 0);
  assert.equal(trend.momentumDirection, "quiet");
  assert.equal(trend.evidenceStrength, "early");
  assert.match(trend.explanationHeadline, /faded/i);
  assert.match(trend.explanation, /not currently gaining momentum/i);
});

test("penalizes saturation in editorial opportunity", () => {
  const fresh = scoreEditorialOpportunity({ momentum: 0.8, novelty: 0.9, categoryRelevance: 1, discussionPotential: 0.8, saturation: 0.1, corroboration: 0.8 });
  const saturated = scoreEditorialOpportunity({ momentum: 0.8, novelty: 0.2, categoryRelevance: 1, discussionPotential: 0.8, saturation: 0.9, corroboration: 0.8 });
  assert.ok(fresh > saturated);
});

test("excludes review and general-interest candidates from trend momentum", () => {
  const trusted = story("1", "ai-coding-agents", 2, "A");
  const review = {
    ...story("2", "ai-coding-agents", 2, "B"),
    topic_intelligence: {
      ...story("2", "ai-coding-agents", 2, "B").topic_intelligence,
      decision: { decision: "REVIEW", label: "Needs Review" },
    },
  };
  const general = {
    ...story("3", "ai-coding-agents", 2, "C"),
    topic_intelligence: {
      ...story("3", "ai-coding-agents", 2, "C").topic_intelligence,
      primaryTopic: null,
      topics: [],
      decision: { decision: "GENERAL_INTEREST", label: "General Interest" },
    },
  };
  const trend = calculateTrend("ai-coding-agents", [trusted, review, general], { now: NOW });
  assert.equal(trend.articleCount, 1);
  assert.equal(trend.eventCount, 1);
});

test("returns trends ordered by editorial opportunity", () => {
  const trends = buildTrendIntelligence([
    story("1", "ai-coding-agents", 2, "A"),
    story("2", "ai-coding-agents", 5, "B"),
    story("3", "memory-and-learning", 120, "A"),
  ], { now: NOW });
  assert.equal(trends[0].topicId, "ai-coding-agents");
});

test("deduplicates syndicated stories into one cluster while preserving source confirmation", () => {
  const stories = [
    { ...story("1", "ai-coding-agents", 2, "Reuters", "AI agents transform software engineering"), source_key: "reuters.com", story_cluster_key: "cluster:ai-agents-1", event_key: "event:ai-agents-1" },
    { ...story("2", "ai-coding-agents", 2, "Tech News", "AI agents transform software engineering"), source_key: "technews.example", story_cluster_key: "cluster:ai-agents-1", event_key: "event:ai-agents-1" },
    { ...story("3", "ai-coding-agents", 4, "Independent", "AI coding agents reshape development"), source_key: "independent.example", story_cluster_key: "cluster:ai-agents-2", event_key: "event:ai-agents-2" },
  ];
  const trend = calculateTrend("ai-coding-agents", stories, { now: NOW });
  assert.equal(trend.storyCount, 2);
  assert.equal(trend.articleCount, 3);
  assert.equal(trend.duplicateStoryCount, 1);
  assert.equal(trend.eventCount, 2);
  assert.equal(trend.sourceCount, 3);
  assert.equal(trend.independentSourceCount, 3);
  assert.equal(trend.corroboratedEventCount, 1);
  assert.ok(trend.corroborationScore > 0.45);
  assert.ok(trend.crossSourceCoverage > 0.7);
  assert.equal(trend.clusterIds.length, 2);
  assert.equal(trend.eventIds.length, 2);
});

test("separates same-topic events when titles and entities indicate different developments", () => {
  const stories = [
    { ...story("1", "ai-coding-agents", 2, "Reuters", "OpenAI launches coding agent for developers"), event_key: "event:openai-launch", event_entities: ["openai"] },
    { ...story("2", "ai-coding-agents", 3, "Tech News", "Anthropic releases new coding agent for enterprise teams"), event_key: "event:anthropic-launch", event_entities: ["anthropic"] },
    { ...story("3", "ai-coding-agents", 4, "Independent", "OpenAI coding agent expands to enterprise"), event_key: "event:openai-launch", event_entities: ["openai"] },
  ];
  const trend = calculateTrend("ai-coding-agents", stories, { now: NOW });
  assert.equal(trend.eventCount, 2);
  assert.equal(trend.corroboratedEventCount, 1);
  assert.ok(trend.independentSourceCount >= 3);
});

test("does not label two recent uncorroborated events as trending", () => {
  const trend = calculateTrend("ai-coding-agents", [
    story("1", "ai-coding-agents", 1, "Source A"),
    story("2", "ai-coding-agents", 2, "Source B"),
  ], { now: NOW });

  assert.equal(trend.eventCount, 2);
  assert.equal(trend.independentSourceCount, 2);
  assert.equal(trend.corroboratedEventCount, 0);
  assert.equal(trend.lifecycle, "EMERGING");
});

test("requires distinct events, source diversity and corroboration for TRENDING", () => {
  const stories = [
    { ...story("1", "ai-coding-agents", 1, "A"), event_key: "event:shared-1", story_cluster_key: "cluster:1" },
    { ...story("2", "ai-coding-agents", 1, "B"), event_key: "event:shared-1", story_cluster_key: "cluster:2" },
    story("3", "ai-coding-agents", 2, "C"),
    story("4", "ai-coding-agents", 3, "A"),
    story("5", "ai-coding-agents", 4, "B"),
  ];
  const trend = calculateTrend("ai-coding-agents", stories, { now: NOW });

  assert.equal(trend.eventCount, 4);
  assert.equal(trend.corroboratedEventCount, 1);
  assert.equal(trend.independentSourceCount, 3);
  assert.notEqual(trend.lifecycle, "TRENDING");
});

test("allows TRENDING when five or more distinct events have cross-source corroboration", () => {
  const stories = [
    { ...story("1", "ai-coding-agents", 1, "A"), event_key: "event:shared-1", story_cluster_key: "cluster:1" },
    { ...story("2", "ai-coding-agents", 1, "B"), event_key: "event:shared-1", story_cluster_key: "cluster:2" },
    story("3", "ai-coding-agents", 2, "C"),
    story("4", "ai-coding-agents", 3, "A"),
    story("5", "ai-coding-agents", 4, "B"),
    story("6", "ai-coding-agents", 5, "C"),
  ];
  const trend = calculateTrend("ai-coding-agents", stories, { now: NOW });

  assert.equal(trend.eventCount, 5);
  assert.equal(trend.corroboratedEventCount, 1);
  assert.equal(trend.independentSourceCount, 3);
  assert.equal(trend.lifecycle, "TRENDING");
});

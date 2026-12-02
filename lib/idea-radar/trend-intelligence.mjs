import { getTopicDefinition } from "./topic-intelligence.mjs";

export const TREND_LIFECYCLES = ["EMERGING", "RISING", "TRENDING", "PEAK", "COOLING", "STALE"];

const DAY_MS = 86_400_000;

function clamp(value, min = 0, max = 1) {
  return Math.max(min, Math.min(max, value));
}

function asTime(value) {
  const time = value ? Date.parse(value) : Number.NaN;
  return Number.isFinite(time) ? time : null;
}

function freshnessScore(ageDays) {
  if (ageDays <= 1) return 1;
  if (ageDays <= 7) return 0.9;
  if (ageDays <= 30) return 0.7;
  if (ageDays <= 90) return 0.45;
  if (ageDays <= 180) return 0.2;
  return 0.05;
}

function normalizeTopicEntry(entry) {
  if (!entry || typeof entry !== "object") return null;
  const id = typeof entry.id === "string" ? entry.id : null;
  return id ? { id, name: entry.name || getTopicDefinition(id)?.name || id, confidence: Number(entry.confidence) || 0 } : null;
}

function lifecycleFor({ momentum, freshness, count, recentCount, priorCount }) {
  if (freshness < 0.2 || (recentCount === 0 && priorCount > 0)) return "STALE";
  if (count < 2 && recentCount < 2) return "EMERGING";
  const acceleration = recentCount - priorCount;
  if (acceleration < 0 && recentCount > 0) return momentum >= 0.55 ? "COOLING" : "STALE";
  if (momentum >= 0.78 && freshness >= 0.65) return count >= 5 ? "PEAK" : "TRENDING";
  if (momentum >= 0.55) return "RISING";
  return "EMERGING";
}

export function scoreEditorialOpportunity({
  momentum = 0,
  novelty = 0,
  categoryRelevance = 0,
  discussionPotential = 0,
  saturation = 0,
} = {}) {
  return clamp(
    0.30 * momentum +
    0.22 * novelty +
    0.18 * categoryRelevance +
    0.18 * discussionPotential -
    0.12 * saturation,
  );
}

export function calculateTrend(topicId, stories, { now = new Date().toISOString() } = {}) {
  const definition = getTopicDefinition(topicId);
  const nowMs = asTime(now) ?? Date.now();
  const topicStories = (stories || [])
    .map((story) => {
      const topic = normalizeTopicEntry(story?.topic_intelligence?.topics?.find?.((item) => item?.id === topicId))
        || normalizeTopicEntry(story?.topic_intelligence);
      if (!topic) return null;
      const timestamp = asTime(story.published_at) ?? asTime(story.created_at);
      return { ...story, timestamp, topic };
    })
    .filter(Boolean);

  if (!topicStories.length) return null;

  const recentWindowDays = 30;
  const priorWindowDays = 60;
  const recentCutoff = nowMs - recentWindowDays * DAY_MS;
  const priorCutoff = nowMs - priorWindowDays * DAY_MS;
  const recentStories = topicStories.filter((story) => story.timestamp !== null && story.timestamp >= recentCutoff);
  const priorStories = topicStories.filter((story) => story.timestamp !== null && story.timestamp >= priorCutoff && story.timestamp < recentCutoff);

  const dates = topicStories.map((story) => story.timestamp).filter((value) => value !== null);
  const newest = dates.length ? Math.max(...dates) : null;
  const ageDays = newest === null ? 365 : Math.max(0, (nowMs - newest) / DAY_MS);
  const freshness = freshnessScore(ageDays);

  const sourceNames = new Set(
    topicStories.map((story) => story.source_name).filter((value) => typeof value === "string" && value.trim()),
  );
  const sourceDiversity = clamp(sourceNames.size / Math.min(5, Math.max(1, topicStories.length)));

  const recentRate = recentStories.length / 30;
  const priorRate = priorStories.length / 30;
  const velocity = clamp(recentRate / Math.max(0.1, recentRate + priorRate));
  const crossSourceCoverage = clamp(sourceNames.size / 3);
  const saturation = clamp(topicStories.length / 10);

  const momentum = clamp(
    0.40 * velocity +
    0.25 * freshness +
    0.20 * crossSourceCoverage +
    0.15 * clamp(topicStories.length / 5),
  );

  const novelty = clamp(
    0.65 * (1 - saturation) +
    0.35 * freshness,
  );
  const categoryRelevance = definition ? 1 : 0.5;
  const discussionPotential = clamp(
    (topicStories.length >= 2 ? 0.6 : 0.3) +
    (sourceNames.size >= 2 ? 0.25 : 0) +
    (topicStories.some((story) => typeof story.title === "string" && /why|how|impact|change|future|risk/i.test(story.title)) ? 0.15 : 0),
  );

  const editorialOpportunity = scoreEditorialOpportunity({
    momentum,
    novelty,
    categoryRelevance,
    discussionPotential,
    saturation,
  });

  return {
    topicId,
    topicName: definition?.name || topicId,
    category: definition?.category || null,
    storyCount: topicStories.length,
    recentStoryCount: recentStories.length,
    priorStoryCount: priorStories.length,
    sourceCount: sourceNames.size,
    sourceDiversity,
    velocity: Number(velocity.toFixed(3)),
    freshness: Number(freshness.toFixed(3)),
    crossSourceCoverage: Number(crossSourceCoverage.toFixed(3)),
    momentum: Number(momentum.toFixed(3)),
    novelty: Number(novelty.toFixed(3)),
    saturation: Number(saturation.toFixed(3)),
    discussionPotential: Number(discussionPotential.toFixed(3)),
    editorialOpportunity: Number(editorialOpportunity.toFixed(3)),
    lifecycle: lifecycleFor({ momentum, freshness, count: topicStories.length, recentCount: recentStories.length, priorCount: priorStories.length }),
    latestStoryAt: newest ? new Date(newest).toISOString() : null,
    storyIds: topicStories.map((story) => story.id).filter(Boolean),
  };
}

export function buildTrendIntelligence(stories, { now = new Date().toISOString(), minStories = 1 } = {}) {
  const topicIds = new Set();
  for (const story of stories || []) {
    const entries = story?.topic_intelligence?.topics;
    if (Array.isArray(entries)) for (const entry of entries) {
      if (entry?.id) topicIds.add(entry.id);
    }
    const primary = story?.topic_intelligence?.primaryTopic;
    if (primary) topicIds.add(primary);
  }

  return [...topicIds]
    .map((topicId) => calculateTrend(topicId, stories, { now }))
    .filter((trend) => trend && trend.storyCount >= minStories)
    .sort((a, b) => b.editorialOpportunity - a.editorialOpportunity || b.momentum - a.momentum);
}

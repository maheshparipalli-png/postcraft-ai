import { getTopicDefinition } from "./topic-intelligence.mjs";

export const TREND_LIFECYCLES = ["EMERGING", "RISING", "TRENDING", "PEAK", "COOLING", "STALE"];

const DAY_MS = 86_400_000;
export const TREND_WINDOWS = Object.freeze({ recent7: 7, recent30: 30, baseline90: 90 });

function clusterStories(stories) {
  const groups = new Map();
  for (const story of stories) {
    const key = story.story_cluster_key || ("story:" + story.id);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(story);
  }
  return [...groups.entries()].map(([clusterKey, members]) => {
    const dated = members.map((item) => item.timestamp).filter((value) => value !== null);
    const latest = dated.length ? Math.max(...dated) : null;
    return {
      clusterKey,
      timestamp: latest,
      members,
      sourceKeys: new Set(members.map((item) => item.source_key || item.source_name).filter(Boolean)),
      sourceDomains: new Set(members.map((item) => item.source_domain).filter(Boolean)),
      title: members[0]?.title || "",
    };
  });
}

function countInWindow(clusters, nowMs, days) {
  const cutoff = nowMs - days * DAY_MS;
  return clusters.filter((cluster) => cluster.timestamp !== null && cluster.timestamp >= cutoff).length;
}

function ratePerDay(count, days) {
  return count / Math.max(1, days);
}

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

  const counts = {
    recent7: countInWindow(topicStories, nowMs, TREND_WINDOWS.recent7),
    recent30: countInWindow(topicStories, nowMs, TREND_WINDOWS.recent30),
    baseline90: countInWindow(topicStories, nowMs, TREND_WINDOWS.baseline90),
  };
  const clusters = clusterStories(topicStories);
  const prior7 = clusters.filter((cluster) => cluster.timestamp !== null &&
    cluster.timestamp >= nowMs - 14 * DAY_MS && cluster.timestamp < nowMs - 7 * DAY_MS).length;
  const prior30 = clusters.filter((cluster) => cluster.timestamp !== null &&
    cluster.timestamp >= nowMs - 60 * DAY_MS && cluster.timestamp < nowMs - 30 * DAY_MS).length;

  const recent7Rate = ratePerDay(counts.recent7, 7);
  const prior7Rate = ratePerDay(prior7, 7);
  const recent30Rate = ratePerDay(counts.recent30, 30);
  const prior30Rate = ratePerDay(prior30, 30);

  const velocity7d = clamp(recent7Rate / Math.max(0.05, recent7Rate + prior7Rate));
  const velocity30d = clamp(recent30Rate / Math.max(0.05, recent30Rate + prior30Rate));
  const acceleration7d = clamp((recent7Rate - prior7Rate) / Math.max(0.05, recent7Rate + prior7Rate) * 0.5 + 0.5);
  const acceleration30d = clamp((recent30Rate - prior30Rate) / Math.max(0.05, recent30Rate + prior30Rate) * 0.5 + 0.5);

  const dates = clusters.map((cluster) => cluster.timestamp).filter((value) => value !== null);
  const newest = dates.length ? Math.max(...dates) : null;
  const ageDays = newest === null ? 365 : Math.max(0, (nowMs - newest) / DAY_MS);
  const freshness = freshnessScore(ageDays);

  const sourceNames = new Set(topicStories.map((story) => story.source_key || story.source_name).filter((value) => typeof value === "string" && value.trim()));
  const clusterSourceConfirmed = clusters.filter((cluster) => cluster.sourceKeys.size >= 2).length;
  const sourceDiversity = clamp(sourceNames.size / Math.min(5, Math.max(1, clusters.length)));
  const crossSourceCoverage = clamp((sourceNames.size / 3) * 0.6 + (clusterSourceConfirmed / Math.max(1, clusters.length)) * 0.4);
  const saturation = clamp(counts.baseline90 / 12);

  const momentum = clamp(
    0.24 * velocity7d +
    0.20 * velocity30d +
    0.18 * acceleration7d +
    0.13 * acceleration30d +
    0.12 * freshness +
    0.08 * crossSourceCoverage +
    0.05 * clamp(counts.baseline90 / 6),
  );

  const novelty = clamp(0.70 * (1 - saturation) + 0.30 * freshness);
  const categoryRelevance = definition ? 1 : 0.5;
  const discussionPotential = clamp(
    (counts.recent30 >= 2 ? 0.55 : 0.25) +
    (sourceNames.size >= 2 ? 0.25 : 0) +
    (topicStories.some((story) => typeof story.title === "string" && /why|how|impact|change|future|risk|problem/i.test(story.title)) ? 0.20 : 0),
  );
  const editorialOpportunity = scoreEditorialOpportunity({ momentum, novelty, categoryRelevance, discussionPotential, saturation });

  const recentCount = counts.recent30;
  const priorCount = prior30;
  return {
    topicId,
    topicName: definition?.name || topicId,
    category: definition?.category || null,
    storyCount: clusters.length,
    articleCount: topicStories.length,
    duplicateStoryCount: Math.max(0, topicStories.length - clusters.length),
    recentStoryCount: counts.recent30,
    priorStoryCount: prior30,
    recent7StoryCount: counts.recent7,
    recent30StoryCount: counts.recent30,
    baseline90StoryCount: counts.baseline90,
    prior7StoryCount: prior7,
    prior30StoryCount: prior30,
    sourceCount: sourceNames.size,
    sourceDiversity: Number(sourceDiversity.toFixed(3)),
    velocity7d: Number(velocity7d.toFixed(3)),
    velocity30d: Number(velocity30d.toFixed(3)),
    acceleration7d: Number(acceleration7d.toFixed(3)),
    acceleration30d: Number(acceleration30d.toFixed(3)),
    freshness: Number(freshness.toFixed(3)),
    crossSourceCoverage: Number(crossSourceCoverage.toFixed(3)),
    momentum: Number(momentum.toFixed(3)),
    novelty: Number(novelty.toFixed(3)),
    saturation: Number(saturation.toFixed(3)),
    discussionPotential: Number(discussionPotential.toFixed(3)),
    editorialOpportunity: Number(editorialOpportunity.toFixed(3)),
    lifecycle: lifecycleFor({ momentum, freshness, count: topicStories.length, recentCount, priorCount }),
    latestStoryAt: newest ? new Date(newest).toISOString() : null,
    storyIds: topicStories.map((story) => story.id).filter(Boolean),
    clusterIds: clusters.map((cluster) => cluster.clusterKey),
  };
}

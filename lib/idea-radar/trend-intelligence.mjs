import { getTopicDefinition } from "./topic-intelligence.mjs";

export const TREND_LIFECYCLES = ["EMERGING", "RISING", "TRENDING", "PEAK", "COOLING", "STALE"];

const DAY_MS = 86_400_000;
export const TREND_WINDOWS = Object.freeze({ recent7: 7, recent30: 30, baseline90: 90 });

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

function groupStoryClusters(stories) {
  const groups = new Map();
  for (const story of stories) {
    const key = story.story_cluster_key || ("story:" + story.id);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(story);
  }
  return [...groups.entries()].map(([clusterKey, members]) => {
    const timestamps = members.map((item) => item.timestamp).filter((value) => value !== null);
    return {
      clusterKey,
      timestamp: timestamps.length ? Math.max(...timestamps) : null,
      members,
      sourceKeys: new Set(members.map((item) => item.source_key || item.source_name).filter(Boolean)),
    };
  });
}

function groupEvents(clusters) {
  const groups = new Map();
  for (const cluster of clusters) {
    const eventKey = cluster.members.find((item) => item.event_key)?.event_key || cluster.clusterKey;
    if (!groups.has(eventKey)) groups.set(eventKey, []);
    groups.get(eventKey).push(cluster);
  }

  return [...groups.entries()].map(([eventKey, eventClusters]) => {
    const timestamps = eventClusters.map((cluster) => cluster.timestamp).filter((value) => value !== null);
    const sourceKeys = new Set();
    const articleIds = [];
    const clusterIds = [];
    let confidenceTotal = 0;
    let confidenceCount = 0;

    for (const cluster of eventClusters) {
      clusterIds.push(cluster.clusterKey);
      for (const source of cluster.sourceKeys) sourceKeys.add(source);
      for (const member of cluster.members) {
        if (member.id) articleIds.push(member.id);
        const confidence = Number(member.event_confidence);
        if (Number.isFinite(confidence)) {
          confidenceTotal += confidence;
          confidenceCount += 1;
        }
      }
    }

    return {
      eventKey,
      timestamp: timestamps.length ? Math.max(...timestamps) : null,
      clusters: eventClusters,
      clusterCount: eventClusters.length,
      articleCount: articleIds.length,
      sourceKeys,
      sourceCount: sourceKeys.size,
      confidence: confidenceCount ? confidenceTotal / confidenceCount : 0.5,
      articleIds,
      clusterIds,
    };
  });
}

function countInWindow(items, nowMs, days) {
  const cutoff = nowMs - days * DAY_MS;
  return items.filter((item) => item.timestamp !== null && item.timestamp >= cutoff).length;
}

function ratePerDay(count, days) {
  return count / Math.max(1, days);
}

function lifecycleFor({
  momentum,
  freshness,
  count,
  recentCount,
  priorCount,
  corroboration,
  independentSourceCount,
  corroboratedEvents,
}) {
  if (freshness < 0.2 || (recentCount === 0 && priorCount > 0)) return "STALE";

  // Two recent events can be an early signal, but are not enough to call a
  // topic a trend. Do not let a high freshness score alone inflate lifecycle.
  if (count < 3 || recentCount < 2) return "EMERGING";

  const acceleration = recentCount - priorCount;
  if (acceleration < 0 && recentCount > 0) return momentum >= 0.55 ? "COOLING" : "STALE";

  const hasTrendEvidence =
    count >= 5 &&
    independentSourceCount >= 3 &&
    corroboratedEvents >= 1;

  const hasPeakEvidence =
    count >= 8 &&
    independentSourceCount >= 4 &&
    corroboratedEvents >= 2 &&
    momentum >= 0.9 &&
    freshness >= 0.8;

  if (hasPeakEvidence && momentum >= 0.78 && freshness >= 0.65 && corroboration >= 0.45) return "PEAK";
  if (hasTrendEvidence && momentum >= 0.78 && freshness >= 0.65 && corroboration >= 0.45) return "TRENDING";
  if (momentum >= 0.55 && independentSourceCount >= 2) return "RISING";
  return "EMERGING";
}

function formatCountLabel(count, singular, plural = singular + "s") {
  return count === 1 ? singular : plural;
}

function trendDirection({ recent7, prior7, recent30, prior30, momentum, lifecycle }) {
  if (lifecycle === "STALE") return "quiet";
  if (lifecycle === "COOLING") return "cooling";
  if (recent7 > prior7 && recent30 >= prior30) return "accelerating";
  if (recent30 > prior30 || momentum >= 0.55) return "building";
  return "steady";
}

function evidenceStrength({ independentSourceCount, corroboratedEvents, eventCount, corroborationScore }) {
  if (
    independentSourceCount >= 3 &&
    corroboratedEvents >= 1 &&
    corroborationScore >= 0.5 &&
    eventCount >= 3
  ) return "strong";
  if (independentSourceCount >= 2 || corroboratedEvents >= 1 || eventCount >= 2) return "moderate";
  return "early";
}

function buildTrendExplanation({
  lifecycle,
  recent7,
  prior7,
  recent30,
  prior30,
  independentSourceCount,
  eventCount,
  corroboratedEvents,
  newest,
  nowMs,
  momentum,
  corroborationScore,
}) {
  const ageDays = newest === null ? null : Math.max(0, (nowMs - newest) / DAY_MS);
  const direction = trendDirection({ recent7, prior7, recent30, prior30, momentum, lifecycle });
  const evidence = evidenceStrength({
    independentSourceCount,
    corroboratedEvents,
    eventCount,
    corroborationScore,
  });

  if (lifecycle === "STALE") {
    return {
      direction,
      evidence,
      headline: "Momentum has faded",
      whyNow: "There is no meaningful recent activity, so this topic is not currently gaining momentum.",
      evidenceSummary: "The latest signal is " + (ageDays === null ? "undated" : `${Math.max(1, Math.round(ageDays))} days old`) + ".",
    };
  }

  const recentChange30 = recent30 - prior30;
  const recentChange7 = recent7 - prior7;
  const activityPhrase = recentChange7 > 0
    ? `${recent7} ${formatCountLabel(recent7, "event")} in the last 7 days versus ${prior7} in the previous 7 days`
    : recentChange30 > 0
      ? `${recent30} ${formatCountLabel(recent30, "event")} in the last 30 days versus ${prior30} in the previous 30 days`
      : `${recent30} ${formatCountLabel(recent30, "event")} in the last 30 days`;

  const sourcePhrase = independentSourceCount > 1
    ? `across ${independentSourceCount} independent sources`
    : independentSourceCount === 1
      ? "from one independent source"
      : "with limited source coverage";

  const corroborationPhrase = corroboratedEvents > 0
    ? `; ${corroboratedEvents} ${formatCountLabel(corroboratedEvents, "event")} ${corroboratedEvents === 1 ? "is" : "are"} corroborated by multiple sources`
    : "";

  const freshnessPhrase = ageDays !== null
    ? ` The latest signal is ${Math.max(1, Math.round(ageDays))} ${formatCountLabel(Math.max(1, Math.round(ageDays)), "day")} old.`
    : "";

  const headline = direction === "accelerating"
    ? "Recent activity is accelerating"
    : direction === "building"
      ? "Activity is building"
      : direction === "steady"
        ? "Activity is holding"
        : "Early signal detected";

  return {
    direction,
    evidence,
    headline,
    whyNow: `${activityPhrase}, ${sourcePhrase}${corroborationPhrase}.${freshnessPhrase}`,
    evidenceSummary: `${eventCount} distinct ${formatCountLabel(eventCount, "event")} detected; evidence strength is ${evidence}.`,
  };
}

function buildOpportunityRationale({ novelty, discussionPotential, corroborationScore, saturation }) {
  const reasons = [];
  if (novelty >= 0.65) reasons.push("novelty is high");
  if (discussionPotential >= 0.6) reasons.push("discussion potential is high");
  if (corroborationScore >= 0.5) reasons.push("multiple sources corroborate the signal");
  if (saturation <= 0.35) reasons.push("coverage is not yet saturated");
  if (!reasons.length) reasons.push("the signal has a mix of momentum, freshness and editorial relevance");
  return "Editorial opportunity is driven by " + reasons.join(", ").replace(/, ([^,]*)$/, " and $1") + ".";
}

export function scoreEditorialOpportunity({
  momentum = 0,
  novelty = 0,
  categoryRelevance = 0,
  discussionPotential = 0,
  saturation = 0,
  corroboration = 0,
} = {}) {
  return clamp(
    0.26 * momentum +
    0.20 * novelty +
    0.16 * categoryRelevance +
    0.16 * discussionPotential +
    0.14 * corroboration -
    0.08 * saturation,
  );
}

export function calculateTrend(topicId, stories, { now = new Date().toISOString() } = {}) {
  const definition = getTopicDefinition(topicId);
  const nowMs = asTime(now) ?? Date.now();

  const topicStories = (stories || [])
    .filter((story) => {
      const decision = story?.topic_intelligence?.decision?.decision;
      return decision === "ASSIGNED" || !decision;
    })
    .map((story) => {
      const topic = normalizeTopicEntry(story?.topic_intelligence?.topics?.find?.((item) => item?.id === topicId))
        || normalizeTopicEntry(story?.topic_intelligence);
      if (!topic) return null;
      const timestamp = asTime(story.published_at) ?? asTime(story.created_at);
      return { ...story, timestamp, topic };
    })
    .filter(Boolean);

  if (!topicStories.length) return null;

  const clusters = groupStoryClusters(topicStories);
  const events = groupEvents(clusters);

  const counts = {
    recent7: countInWindow(events, nowMs, TREND_WINDOWS.recent7),
    recent30: countInWindow(events, nowMs, TREND_WINDOWS.recent30),
    baseline90: countInWindow(events, nowMs, TREND_WINDOWS.baseline90),
  };

  const prior7 = events.filter((event) => event.timestamp !== null &&
    event.timestamp >= nowMs - 14 * DAY_MS && event.timestamp < nowMs - 7 * DAY_MS).length;
  const prior30 = events.filter((event) => event.timestamp !== null &&
    event.timestamp >= nowMs - 60 * DAY_MS && event.timestamp < nowMs - 30 * DAY_MS).length;

  const recent7Rate = ratePerDay(counts.recent7, 7);
  const prior7Rate = ratePerDay(prior7, 7);
  const recent30Rate = ratePerDay(counts.recent30, 30);
  const prior30Rate = ratePerDay(prior30, 30);

  const velocity7d = clamp(recent7Rate / Math.max(0.05, recent7Rate + prior7Rate));
  const velocity30d = clamp(recent30Rate / Math.max(0.05, recent30Rate + prior30Rate));
  const acceleration7d = clamp((recent7Rate - prior7Rate) / Math.max(0.05, recent7Rate + prior7Rate) * 0.5 + 0.5);
  const acceleration30d = clamp((recent30Rate - prior30Rate) / Math.max(0.05, recent30Rate + prior30Rate) * 0.5 + 0.5);

  const newest = events.map((event) => event.timestamp).filter((value) => value !== null).sort((a, b) => b - a)[0] ?? null;
  const ageDays = newest === null ? 365 : Math.max(0, (nowMs - newest) / DAY_MS);
  const freshness = freshnessScore(ageDays);

  const independentSourceCount = new Set(
    events
      .filter((event) => event.timestamp !== null && event.timestamp >= nowMs - TREND_WINDOWS.baseline90 * DAY_MS)
      .flatMap((event) => [...event.sourceKeys]),
  ).size;

  const sourceNames = new Set(topicStories.map((story) => story.source_key || story.source_name).filter(Boolean));
  const corroboratedEvents = events.filter((event) => event.sourceCount >= 2).length;
  const crossSourceCoverage = clamp(
    0.55 * (independentSourceCount / Math.min(6, Math.max(1, events.length))) +
    0.45 * (corroboratedEvents / Math.max(1, events.length)),
  );
  const corroborationScore = clamp(
    0.50 * (corroboratedEvents / Math.max(1, events.length)) +
    0.30 * (independentSourceCount / Math.min(6, Math.max(1, events.length))) +
    0.20 * events.reduce((sum, event) => sum + event.confidence, 0) / Math.max(1, events.length),
  );

  const saturation = clamp(counts.baseline90 / 12);
  const momentum = clamp(
    0.24 * velocity7d +
    0.18 * velocity30d +
    0.18 * acceleration7d +
    0.13 * acceleration30d +
    0.10 * freshness +
    0.09 * corroborationScore +
    0.08 * clamp(counts.baseline90 / 6),
  );

  const novelty = clamp(0.65 * (1 - saturation) + 0.20 * freshness + 0.15 * (1 - corroborationScore));
  const categoryRelevance = definition ? 1 : 0.5;
  const discussionPotential = clamp(
    (counts.recent30 >= 2 ? 0.45 : 0.20) +
    (independentSourceCount >= 2 ? 0.25 : 0) +
    (topicStories.some((story) => typeof story.title === "string" && /why|how|impact|change|future|risk|problem/i.test(story.title)) ? 0.20 : 0) +
    (corroboratedEvents >= 1 ? 0.10 : 0),
  );

  const editorialOpportunity = scoreEditorialOpportunity({
    momentum,
    novelty,
    categoryRelevance,
    discussionPotential,
    saturation,
    corroboration: corroborationScore,
  });

  const recentCount = counts.recent30;
  const priorCount = prior30;
  const lifecycle = lifecycleFor({
    momentum,
    freshness,
    count: events.length,
    recentCount,
    priorCount,
    corroboration: corroborationScore,
    independentSourceCount,
    corroboratedEvents,
  });
  const explanation = buildTrendExplanation({
    lifecycle,
    recent7: counts.recent7,
    prior7,
    recent30: counts.recent30,
    prior30,
    independentSourceCount,
    eventCount: events.length,
    corroboratedEvents,
    newest,
    nowMs,
    momentum,
    corroborationScore,
  });
  const opportunityRationale = buildOpportunityRationale({
    novelty,
    discussionPotential,
    corroborationScore,
    saturation,
  });

  return {
    topicId,
    topicName: definition?.name || topicId,
    category: definition?.category || null,
    storyCount: clusters.length,
    articleCount: topicStories.length,
    duplicateStoryCount: Math.max(0, topicStories.length - clusters.length),
    eventCount: events.length,
    recentStoryCount: counts.recent30,
    priorStoryCount: prior30,
    recent7StoryCount: counts.recent7,
    recent30StoryCount: counts.recent30,
    baseline90StoryCount: counts.baseline90,
    prior7StoryCount: prior7,
    prior30StoryCount: prior30,
    recent7EventCount: counts.recent7,
    recent30EventCount: counts.recent30,
    baseline90EventCount: counts.baseline90,
    prior7EventCount: prior7,
    prior30EventCount: prior30,
    sourceCount: sourceNames.size,
    independentSourceCount,
    sourceDiversity: Number(clamp(independentSourceCount / Math.min(6, Math.max(1, events.length))).toFixed(3)),
    crossSourceCoverage: Number(crossSourceCoverage.toFixed(3)),
    corroborationScore: Number(corroborationScore.toFixed(3)),
    corroboratedEventCount: corroboratedEvents,
    velocity7d: Number(velocity7d.toFixed(3)),
    velocity30d: Number(velocity30d.toFixed(3)),
    acceleration7d: Number(acceleration7d.toFixed(3)),
    acceleration30d: Number(acceleration30d.toFixed(3)),
    freshness: Number(freshness.toFixed(3)),
    momentum: Number(momentum.toFixed(3)),
    novelty: Number(novelty.toFixed(3)),
    saturation: Number(saturation.toFixed(3)),
    discussionPotential: Number(discussionPotential.toFixed(3)),
    editorialOpportunity: Number(editorialOpportunity.toFixed(3)),
    lifecycle,
    momentumDirection: explanation.direction,
    evidenceStrength: explanation.evidence,
    explanation: explanation.whyNow,
    explanationHeadline: explanation.headline,
    evidenceSummary: explanation.evidenceSummary,
    opportunityRationale,
    latestStoryAt: newest ? new Date(newest).toISOString() : null,
    storyIds: topicStories.map((story) => story.id).filter(Boolean),
    clusterIds: clusters.map((cluster) => cluster.clusterKey),
    eventIds: events.map((event) => event.eventKey),
  };
}

export function buildTrendIntelligence(stories = [], { now = new Date().toISOString(), minStories = 2 } = {}) {
  const topicIds = new Set();
  for (const story of stories) {
    const topicIntelligence = story?.topic_intelligence;
    for (const topic of topicIntelligence?.topics || []) {
      if (topic?.id) topicIds.add(topic.id);
    }
    const topicDecision = topicIntelligence?.decision?.decision;
    if (
      topicIntelligence?.primaryTopic &&
      (topicDecision === "ASSIGNED" || !topicDecision)
    ) {
      topicIds.add(topicIntelligence.primaryTopic);
    }
  }

  return [...topicIds]
    .map((topicId) => calculateTrend(topicId, stories, { now }))
    .filter((trend) => trend && trend.eventCount >= minStories)
    .sort((a, b) => b.editorialOpportunity - a.editorialOpportunity || b.momentum - a.momentum);
}

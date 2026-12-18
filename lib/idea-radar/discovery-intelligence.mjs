const STOP_WORDS = new Set([
  "a","an","and","are","as","at","be","by","for","from","how","in","into","is","it","its",
  "of","on","or","that","the","their","this","to","was","were","what","when","with","why",
  "you","your","than","then","they","them","we","our","can","could","will","would","new",
  "more","most","less","many","some","about","after","before","over","under","through",
  "using","use","used","people","story","stories","idea","ideas","difference","between",
  "future","rethink","guide","ways","way","things","thing"
]);

function normalize(value = "") {
  return value.toLowerCase().replace(/[^a-z0-9\s-]/g, " ").replace(/\s+/g, " ").trim();
}

function tokens(value = "") {
  return new Set(normalize(value).split(" ").filter((x) => x.length >= 3 && !STOP_WORDS.has(x)));
}

function buildTokenStats(items) {
  const documentFrequency = new Map();
  const safeItems = Array.isArray(items) ? items : [];
  for (const item of safeItems) {
    const unique = new Set([
      ...tokens(item.title),
      ...tokens([item.description, item.insight, item.why_interesting].filter(Boolean).join(" ")),
    ]);
    for (const token of unique) {
      documentFrequency.set(token, (documentFrequency.get(token) || 0) + 1);
    }
  }
  return { documentFrequency, documentCount: Math.max(1, safeItems.length) };
}

function tokenWeight(token, stats) {
  const df = stats.documentFrequency.get(token) || 0;
  return Math.log((stats.documentCount + 1) / (df + 1)) + 1;
}

function weightedOverlap(a, b, stats) {
  if (!a.size || !b.size) return 0;
  let shared = 0;
  let total = 0;
  for (const token of a) {
    const weight = tokenWeight(token, stats);
    total += weight;
    if (b.has(token)) shared += weight;
  }
  return shared / Math.max(1, total);
}

function weightedTokens(item) {
  return {
    title: tokens(item.title),
    body: tokens([item.description, item.insight, item.why_interesting].filter(Boolean).join(" ")),
  };
}

function similarity(a, b, stats) {
  const at = weightedTokens(a);
  const bt = weightedTokens(b);
  const titleOverlap = Math.max(
    weightedOverlap(at.title, bt.title, stats),
    weightedOverlap(bt.title, at.title, stats)
  );
  const bodyOverlap = Math.max(
    weightedOverlap(at.body, bt.body, stats),
    weightedOverlap(bt.body, at.body, stats)
  );
  const cross = Math.max(
    weightedOverlap(at.title, bt.body, stats),
    weightedOverlap(bt.title, at.body, stats)
  );
  const sharedTitleTokens = [...at.title].filter((x) => bt.title.has(x));
  const distinctiveSharedTitleTokens = sharedTitleTokens.filter(
    (token) => tokenWeight(token, stats) >= 1.0 && token.length >= 6
  );

  // Generic wording alone must never create a discovery cluster.
  if (!distinctiveSharedTitleTokens.length && titleOverlap < 0.70 && cross < 0.55) {
    return 0;
  }

  const titleSignal = titleOverlap * 0.48;
  const bodySignal = bodyOverlap * 0.38;
  const crossSignal = cross * 0.12;
  const distinctiveSignal = Math.min(distinctiveSharedTitleTokens.length, 3) * 0.10;

  return Number(Math.min(
    1,
    titleSignal + bodySignal + crossSignal + distinctiveSignal
  ).toFixed(4));
}

function categoriesFor(item) {
  const intelligence = item.analysis?.category_intelligence || {};
  return [...new Set([
    item.category,
    ...(Array.isArray(item.secondaryThemes) ? item.secondaryThemes : []),
    ...(Array.isArray(intelligence.secondaryThemes) ? intelligence.secondaryThemes : []),
  ].filter(Boolean))];
}

function clusterItems(items) {
  const clusters = [];
  const stats = buildTokenStats(items);
  const threshold = 0.34;

  for (const item of items) {
    let best = null;
    let bestScore = 0;
    for (const cluster of clusters) {
      const score = Math.max(
        ...cluster.items.map((candidate) => similarity(item, candidate, stats)),
        0
      );
      if (score > bestScore) {
        bestScore = score;
        best = cluster;
      }
    }

    if (best && bestScore >= threshold) {
      best.items.push(item);
      best.maxSimilarity = Math.max(best.maxSimilarity, bestScore);
    } else {
      clusters.push({ id: `cluster-${clusters.length + 1}`, items: [item], maxSimilarity: 1 });
    }
  }
  return clusters;
}

function clusterLabel(items) {
  const first = items[0];
  const words = normalize(first?.title || "")
    .split(" ")
    .filter((x) => x.length >= 4 && !STOP_WORDS.has(x));
  return words.slice(0, 7).join(" ") || "Related ideas";
}

function scoreCluster(cluster) {
  const categories = new Set();
  const sources = new Set();
  for (const item of cluster.items) {
    for (const category of categoriesFor(item)) categories.add(category);
    if (item.source_name) sources.add(item.source_name);
  }

  const sizeSignal = Math.min(1, cluster.items.length / 4);
  const sourceDiversity = Math.min(1, sources.size / 3);
  const categoryDiversity = Math.min(1, categories.size / 3);
  const lateralSignal = Math.min(1, categoryDiversity * 0.6 + (categories.size > 1 ? 0.4 : 0));
  const strength = Math.min(
    1,
    sizeSignal * 0.45 +
    sourceDiversity * 0.25 +
    categoryDiversity * 0.20 +
    Math.min(cluster.maxSimilarity, 1) * 0.10
  );

  return {
    clusterSize: cluster.items.length,
    sourceCount: sources.size,
    categoryCount: categories.size,
    categories: [...categories].slice(0, 5),
    lateralSignal: Number(lateralSignal.toFixed(2)),
    clusterStrength: Number(strength.toFixed(2)),
  };
}

export function buildDiscoveryIntelligence(items) {
  const safeItems = Array.isArray(items) ? items : [];
  const clusters = clusterItems(safeItems);
  const byId = new Map();

  for (const cluster of clusters) {
    const signal = scoreCluster(cluster);
    const label = clusterLabel(cluster.items);
    for (const item of cluster.items) {
      byId.set(item.id, {
        clusterId: cluster.id,
        clusterLabel: label,
        ...signal,
        isClusterRepresentative: item.id === cluster.items[0].id,
        discoveryScore: Number(
          Math.min(100, (signal.clusterStrength * 65 + signal.lateralSignal * 35) * 100).toFixed(1)
        ),
      });
    }
  }

  return {
    clusters: clusters.map((cluster) => ({
      id: cluster.id,
      label: clusterLabel(cluster.items),
      ideaIds: cluster.items.map((x) => x.id),
      stories: [...cluster.items]
        .filter(item => typeof item.title === "string" && item.title.trim() && typeof item.description === "string" && item.description.trim().length >= 35)
        .sort((a,b) => (Date.parse(b.published_at || b.created_at || "") || 0) - (Date.parse(a.published_at || a.created_at || "") || 0))
        .slice(0, 3)
        .map(item => ({ id: item.id, title: item.title, description: item.description, sourceName: item.source_name || "", sourceUrl: item.source_url || "", publishedAt: item.published_at || null })),
      ...scoreCluster(cluster),
    })).sort((a,b) => b.clusterStrength - a.clusterStrength || b.sourceCount - a.sourceCount),
    byId,
  };
}

export function rankForDiscovery(items) {
  const safeItems = Array.isArray(items) ? items : [];
  const intelligence = buildDiscoveryIntelligence(safeItems);
  const publishedTime = (item) => {
    const time = Date.parse(item.published_at || "");
    return Number.isFinite(time) ? time : 0;
  };
  const recencyBoost = (item) => {
    const time = publishedTime(item);
    const ageHours = (Date.now() - time) / 3_600_000;
    if (!time || ageHours < 0) return -100;
    if (ageHours <= 24) return 24;
    if (ageHours <= 72) return 16;
    if (ageHours <= 168) return 8;
    return 0;
  };
  return [...safeItems]
    .map((item) => ({ ...item, discovery: intelligence.byId.get(item.id) }))
    .sort((a, b) => {
      const scoreDiff = (b.discovery?.discoveryScore || 0) - (a.discovery?.discoveryScore || 0);
      const rankedDiff = scoreDiff + recencyBoost(b) - recencyBoost(a);
      if (rankedDiff) return rankedDiff;
      return publishedTime(b) - publishedTime(a) ||
        new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
    });
}

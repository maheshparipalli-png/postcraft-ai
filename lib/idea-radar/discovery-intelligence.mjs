const STOP_WORDS = new Set([
  "a","an","and","are","as","at","be","by","for","from","how","in","into","is","it","its",
  "of","on","or","that","the","their","this","to","was","were","what","when","with","why",
  "you","your","than","then","they","them","we","our","can","could","will","would","new",
  "more","most","less","many","some","about","after","before","over","under","through",
  "using","use","used","people","story","stories","idea","ideas"
]);

function normalize(value = "") {
  return value.toLowerCase().replace(/[^a-z0-9\s-]/g, " ").replace(/\s+/g, " ").trim();
}

function tokens(value = "") {
  return new Set(normalize(value).split(" ").filter((x) => x.length >= 3 && !STOP_WORDS.has(x)));
}

function weightedTokens(item) {
  return {
    title: tokens(item.title),
    body: tokens([item.description, item.insight, item.why_interesting].filter(Boolean).join(" ")),
  };
}

function overlap(a, b) {
  if (!a.size || !b.size) return 0;
  let shared = 0;
  for (const token of a) if (b.has(token)) shared += 1;
  return shared / Math.max(1, Math.min(a.size, b.size));
}

function similarity(a, b) {
  const at = weightedTokens(a);
  const bt = weightedTokens(b);
  const titleOverlap = overlap(at.title, bt.title);
  const bodyOverlap = overlap(at.body, bt.body);
  const cross = overlap(at.title, bt.body) + overlap(bt.title, at.body);
  const sharedTitleTokens = [...at.title].filter((x) => bt.title.has(x)).length;
  return Number(Math.min(
    1,
    titleOverlap * 0.55 +
    bodyOverlap * 0.25 +
    cross * 0.10 +
    Math.min(sharedTitleTokens, 3) * 0.10
  ).toFixed(4));
}

function categoriesFor(item) {
  const intelligence = item.analysis?.category_intelligence || {};
  return [...new Set([
    item.category,
    ...(item.secondaryThemes || []),
    ...(Array.isArray(intelligence.secondaryThemes) ? intelligence.secondaryThemes : []),
  ].filter(Boolean))];
}

function clusterItems(items) {
  const clusters = [];
  const threshold = 0.34;

  for (const item of items) {
    let best = null;
    let bestScore = 0;
    for (const cluster of clusters) {
      const score = Math.max(...cluster.items.map((candidate) => similarity(item, candidate)), 0);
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
      ...scoreCluster(cluster),
    })),
    byId,
  };
}

export function rankForDiscovery(items) {
  const safeItems = Array.isArray(items) ? items : [];
  const intelligence = buildDiscoveryIntelligence(safeItems);
  return [...safeItems]
    .map((item) => ({ ...item, discovery: intelligence.byId.get(item.id) }))
    .sort((a, b) => {
      const scoreDiff = (b.discovery?.discoveryScore || 0) - (a.discovery?.discoveryScore || 0);
      if (scoreDiff) return scoreDiff;
      return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
    });
}

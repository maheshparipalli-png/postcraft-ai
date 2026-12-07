import { createHash } from "node:crypto";
import { classifyIdea } from "./category-intelligence.mjs";
import { classifyTopics } from "./topic-intelligence.mjs";

export const TEMPORAL_INTELLIGENCE_VERSION = "v3";

const CLUSTER_STOPWORDS = new Set([
  "the","a","an","of","to","in","on","for","and","or","with","how","why","what","from","into","after","before","new",
  "this","that","is","are","was","were","be","by","as","at","it","its","their","they","them","than","over","under",
  "about","more","less","can","could","will","would","should","has","have","had","does","do","did","says","said",
  "report","reports","reported","according","latest","update","updates"
]);

const EVENT_GENERIC_TOKENS = new Set([
  ...CLUSTER_STOPWORDS,
  "company","companies","business","businesses","industry","industries","market","markets","people","users","leaders",
  "leader","workers","work","future","change","changes","new","news","story","stories","research","study","studies",
  "analysis","data","technology","technology","ai","artificial","intelligence","digital","global","world","india","us"
]);

function normalizeText(value) {
  return String(value || "").toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
}

function titleTokens(title) {
  return new Set(normalizeText(title).split(" ").filter((token) => token.length > 2 && !CLUSTER_STOPWORDS.has(token)));
}

function eventTokens(story) {
  return new Set(
    normalizeText(`${story?.title || ""} ${story?.description || ""}`)
      .split(" ")
      .filter((token) => token.length > 3 && !EVENT_GENERIC_TOKENS.has(token)),
  );
}

function jaccard(left, right) {
  if (!left.size || !right.size) return 0;
  let intersection = 0;
  for (const token of left) if (right.has(token)) intersection += 1;
  return intersection / (left.size + right.size - intersection);
}

function titleSimilarity(a, b) {
  return jaccard(titleTokens(a), titleTokens(b));
}

function descriptionSimilarity(a, b) {
  return jaccard(
    new Set(normalizeText(a).split(" ").filter((token) => token.length > 3 && !CLUSTER_STOPWORDS.has(token))),
    new Set(normalizeText(b).split(" ").filter((token) => token.length > 3 && !CLUSTER_STOPWORDS.has(token))),
  );
}

function extractEntities(story) {
  const raw = String(story?.title || "");
  const matches = raw.match(/\b(?:[A-Z][A-Za-z0-9&.-]{2,})(?:\s+[A-Z][A-Za-z0-9&.-]{2,}){0,3}\b/g) || [];
  return [...new Set(matches.map((value) => normalizeText(value)).filter((value) => value.length > 2 && !EVENT_GENERIC_TOKENS.has(value)))];
}

function entityOverlap(a, b) {
  const left = new Set((a || []).map(normalizeText));
  const right = new Set((b || []).map(normalizeText));
  return jaccard(left, right);
}

export function sourceIdentity(sourceName, url) {
  const name = normalizeText(sourceName).replace(/\s+/g, "-") || "unknown-source";
  let domain = "";
  try { domain = new URL(url).hostname.replace(/^www\./, "").toLowerCase(); } catch {}

  // Google News RSS links are redirect wrappers, not the publisher identity.
  // Prefer the publisher label so Reuters and The Economic Times do not look
  // like one source merely because both arrived through news.google.com.
  const isGoogleNewsWrapper = /^news\.google\./i.test(domain);
  return {
    // Publisher labels are stable across direct URLs and aggregator redirects.
    sourceKey: name !== "unknown-source" ? name : (isGoogleNewsWrapper ? name : (domain || name)),
    sourceDomain: isGoogleNewsWrapper ? null : (domain || null),
  };
}

function clusterKeyFor(story, candidate) {
  return candidate?.story_cluster_key || ("cluster:" + normalizeText(story.title).replace(/\s+/g, "-").slice(0, 96));
}

function eventKeyFor(story, candidate) {
  if (candidate?.event_key) return candidate.event_key;
  const topicId = story?.topic_intelligence?.primaryTopic || story?.topic_intelligence?.topics?.[0]?.id || "unclassified";
  const tokens = [...eventTokens(story)].slice(0, 12);
  return `event:${topicId}:${tokens.join("-").slice(0, 120) || normalizeText(story.title).replace(/\s+/g, "-").slice(0, 96)}`;
}

function eventMatch(story, candidate) {
  const storyTopics = new Set((story?.topic_intelligence?.topics || []).map((topic) => topic?.id).filter(Boolean));
  const candidateTopics = new Set((candidate?.topic_intelligence?.topics || []).map((topic) => topic?.id).filter(Boolean));
  if (![...storyTopics].some((id) => candidateTopics.has(id))) return null;

  const storyTime = Date.parse(story.published_at || "");
  const candidateTime = Date.parse(candidate.published_at || "");
  if (Number.isFinite(storyTime) && Number.isFinite(candidateTime) && Math.abs(storyTime - candidateTime) > 21 * 86_400_000) return null;

  const titleScore = titleSimilarity(story.title, candidate.title);
  const descriptionScore = descriptionSimilarity(story.description, candidate.description);
  const entityScore = entityOverlap(story.event_entities, candidate.event_entities);
  const score = 0.50 * titleScore + 0.25 * descriptionScore + 0.25 * entityScore;

  const strongTitle = titleScore >= 0.68;
  const corroboratedTitle = titleScore >= 0.50 && entityScore >= 0.25;
  const semanticMatch = descriptionScore >= 0.55 && entityScore >= 0.20;
  if (!strongTitle && !corroboratedTitle && !semanticMatch) return null;

  return { candidate, score: Number(score.toFixed(3)) };
}

async function assignStoryClusters(admin, stories) {
  if (!stories.length) return stories;
  const dated = stories.map((story) => story.published_at).filter(Boolean).sort();
  const earliest = dated[0]
    ? new Date(new Date(dated[0]).getTime() - 90 * 86_400_000).toISOString()
    : new Date(Date.now() - 90 * 86_400_000).toISOString();

  const { data: existing } = await admin
    .from("idea_radar_feed_items")
    .select("id,title,description,source_key,source_domain,published_at,story_cluster_key,story_cluster_confidence,topic_intelligence,event_key,event_confidence,event_entities")
    .gte("published_at", earliest)
    .order("published_at", { ascending: false })
    .limit(2000);

  const candidates = [...(existing || [])];
  const output = [];

  for (const story of stories) {
    const topicIds = new Set((story.topic_intelligence?.topics || []).map((topic) => topic?.id).filter(Boolean));
    let bestCluster = null;
    for (const candidate of candidates) {
      if (candidate.id === story.id) continue;
      const candidateTopics = new Set((candidate.topic_intelligence?.topics || []).map((topic) => topic?.id).filter(Boolean));
      if (![...topicIds].some((id) => candidateTopics.has(id))) continue;
      const similarity = titleSimilarity(story.title, candidate.title);
      if (similarity >= 0.72 && (!bestCluster || similarity > bestCluster.similarity)) {
        bestCluster = { candidate, similarity };
      }
    }

    const source = sourceIdentity(story.source_name, story.source_url);
    const eventEntities = extractEntities(story);
    const enriched = { ...story, source_key: source.sourceKey, source_domain: source.sourceDomain, event_entities: eventEntities };
    const clusterKey = clusterKeyFor(enriched, bestCluster?.candidate);
    enriched.story_cluster_key = clusterKey;
    enriched.story_cluster_confidence = Number((bestCluster?.similarity || 1).toFixed(3));

    let bestEvent = null;
    for (const candidate of candidates) {
      if (candidate.id === story.id) continue;
      const match = eventMatch(enriched, candidate);
      if (match && (!bestEvent || match.score > bestEvent.score)) bestEvent = match;
    }

    enriched.event_key = bestEvent?.candidate?.event_key || bestCluster?.candidate?.event_key || enriched.story_cluster_key;
    enriched.event_confidence = bestEvent?.score ?? bestCluster?.similarity ?? 0.55;
    output.push(enriched);
    candidates.push(enriched);
  }

  return output;
}

function normalizeUrl(value) {
  if (typeof value !== "string" || !value.trim()) return "";
  try {
    const url = new URL(value.trim());
    url.hash = "";
    for (const key of ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "gclid", "fbclid"]) {
      url.searchParams.delete(key);
    }
    url.search = url.searchParams.toString();
    return url.toString().replace(/\/$/, "");
  } catch {
    return value.trim().replace(/\/$/, "");
  }
}

function asDate(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function createStoryContentHash(canonicalUrl, title, description) {
  return createHash("sha256")
    .update(`${canonicalUrl}\n${title}\n${description}`)
    .digest("hex");
}

export async function ingestTemporalStories(admin, stories = []) {
  const normalized = stories
    .map((story) => {
      const canonicalUrl = normalizeUrl(story?.url);
      const title = typeof story?.title === "string" ? story.title.trim() : "";
      const description = typeof story?.snippet === "string" ? story.snippet.trim() : "";
      if (!canonicalUrl || !title || !description) return null;

      const categoryIntelligence = classifyIdea({ title, description, insight: "" });
      const topicIntelligence = classifyTopics({ title, description, insight: "" });

      return {
        ...(story?.id ? { id: story.id } : {}),
        canonical_url: canonicalUrl,
        normalized_title: title.toLowerCase().replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim(),
        title,
        description: description.slice(0, 3500),
        source_name: typeof story?.source === "string" ? story.source.trim() : "Unknown source",
        source_url: canonicalUrl,
        published_at: asDate(story?.publishedAt),
        content_hash: story?.contentHash || createStoryContentHash(canonicalUrl, title, description),
        category: categoryIntelligence.primaryCategory,
        category_intelligence: categoryIntelligence,
        topic_intelligence: topicIntelligence,
        intelligence_version: TEMPORAL_INTELLIGENCE_VERSION,
        classified_at: new Date().toISOString(),
      };
    })
    .filter(Boolean);

  if (!normalized.length) return { ingested: 0, failed: 0, rows: [] };

  const useRowIds = normalized.every((story) => story.id);
  const key = useRowIds ? "id" : "canonical_url";
  const distinct = [...new Map(normalized.map((story) => [story[key], story])).values()];
  const clustered = await assignStoryClusters(admin, distinct);

  const { data, error } = await admin
    .from("idea_radar_feed_items")
    .upsert(clustered, { onConflict: key })
    .select("id,canonical_url,title,description,source_name,source_key,source_domain,published_at,category,category_intelligence,topic_intelligence,story_cluster_key,story_cluster_confidence,event_key,event_confidence,event_entities");

  if (error) throw error;
  return { ingested: data?.length ?? 0, failed: 0, rows: data ?? [] };
}

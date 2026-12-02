import { classifyIdea } from "./category-intelligence.mjs";
import { classifyTopics } from "./topic-intelligence.mjs";

export const TEMPORAL_INTELLIGENCE_VERSION = "v2";

const CLUSTER_STOPWORDS = new Set(["the","a","an","of","to","in","on","for","and","or","with","how","why","what","from","into","after","before","new","this","that","is","are"]);

function normalizeText(value) {
  return String(value || "").toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
}

function titleTokens(title) {
  return new Set(normalizeText(title).split(" ").filter((token) => token.length > 2 && !CLUSTER_STOPWORDS.has(token)));
}

function titleSimilarity(a, b) {
  const left = titleTokens(a);
  const right = titleTokens(b);
  if (!left.size || !right.size) return 0;
  let intersection = 0;
  for (const token of left) if (right.has(token)) intersection += 1;
  return intersection / (left.size + right.size - intersection);
}

function sourceIdentity(sourceName, url) {
  const name = normalizeText(sourceName).replace(/\s+/g, "-") || "unknown-source";
  let domain = "";
  try { domain = new URL(url).hostname.replace(/^www\./, "").toLowerCase(); } catch {}
  return { sourceKey: domain || name, sourceDomain: domain || null };
}

function clusterKeyFor(story, candidate) {
  return candidate?.story_cluster_key || ("cluster:" + normalizeText(story.title).replace(/\s+/g, "-").slice(0, 96));
}

async function assignStoryClusters(admin, stories) {
  if (!stories.length) return stories;
  const dated = stories.map((story) => story.published_at).filter(Boolean).sort();
  const earliest = dated[0]
    ? new Date(new Date(dated[0]).getTime() - 90 * 86_400_000).toISOString()
    : new Date(Date.now() - 90 * 86_400_000).toISOString();
  const { data: existing } = await admin
    .from("idea_radar_feed_items")
    .select("id,title,source_key,source_domain,published_at,story_cluster_key,topic_intelligence")
    .gte("published_at", earliest)
    .order("published_at", { ascending: false })
    .limit(2000);

  const candidates = [...(existing || [])];
  const output = [];
  for (const story of stories) {
    const topicIds = new Set((story.topic_intelligence?.topics || []).map((topic) => topic?.id).filter(Boolean));
    let best = null;
    for (const candidate of candidates) {
      if (candidate.id === story.id) continue;
      const candidateTopics = new Set((candidate.topic_intelligence?.topics || []).map((topic) => topic?.id).filter(Boolean));
      if (![...topicIds].some((id) => candidateTopics.has(id))) continue;
      const similarity = titleSimilarity(story.title, candidate.title);
      if (similarity >= 0.72 && (!best || similarity > best.similarity)) best = { candidate, similarity };
    }
    const source = sourceIdentity(story.source_name, story.source_url);
    const clusterKey = clusterKeyFor(story, best?.candidate);
    output.push({ ...story, ...source, story_cluster_key: clusterKey, story_cluster_confidence: Number((best?.similarity || 1).toFixed(3)) });
    candidates.push({ ...story, ...source, story_cluster_key: clusterKey });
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
        canonical_url: canonicalUrl,
        normalized_title: title.toLowerCase().replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim(),
        title,
        description: description.slice(0, 3500),
        source_name: typeof story?.source === "string" ? story.source.trim() : "Unknown source",
        source_url: canonicalUrl,
        published_at: asDate(story?.publishedAt),
        category: categoryIntelligence.primaryCategory,
        category_intelligence: categoryIntelligence,
        topic_intelligence: topicIntelligence,
        intelligence_version: TEMPORAL_INTELLIGENCE_VERSION,
        classified_at: new Date().toISOString(),
      };
    })
    .filter(Boolean);

  if (!normalized.length) return { ingested: 0, failed: 0, rows: [] };

  const clustered = await assignStoryClusters(admin, normalized);

  const { data, error } = await admin
    .from("idea_radar_feed_items")
    .upsert(clustered, { onConflict: "canonical_url" })
    .select("id,canonical_url,title,description,source_name,source_key,source_domain,published_at,category,category_intelligence,topic_intelligence,story_cluster_key,story_cluster_confidence");

  if (error) throw error;
  return { ingested: data?.length ?? 0, failed: 0, rows: data ?? [] };
}

import { classifyIdea } from "./category-intelligence.mjs";
import { classifyTopics } from "./topic-intelligence.mjs";

export const TEMPORAL_INTELLIGENCE_VERSION = "v1";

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

  const { data, error } = await admin
    .from("idea_radar_feed_items")
    .upsert(normalized, { onConflict: "canonical_url" })
    .select("id,canonical_url,title,description,source_name,published_at,category,category_intelligence,topic_intelligence");

  if (error) throw error;
  return { ingested: data?.length ?? 0, failed: 0, rows: data ?? [] };
}

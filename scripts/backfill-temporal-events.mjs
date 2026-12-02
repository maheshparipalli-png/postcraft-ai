import { createClient } from "@supabase/supabase-js";
import { ingestTemporalStories } from "../lib/idea-radar/temporal-story-layer.mjs";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !key) {
  throw new Error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.");
}

const admin = createClient(url, key);

const { data, error } = await admin
  .from("idea_radar_feed_items")
  .select("id,canonical_url,title,description,source_name,source_url,published_at,content_hash")
  .order("published_at", { ascending: true, nullsFirst: false })
  .limit(5000);

if (error) throw error;

const stories = (data || []).map((row) => ({
  id: row.id,
  title: row.title,
  snippet: row.description,
  source: row.source_name,
  url: row.canonical_url,
  publishedAt: row.published_at,
  contentHash: row.content_hash,
}));

const uniqueStories = [...new Map(stories.map((story) => [story.url, story])).values()];
const result = await ingestTemporalStories(admin, uniqueStories);

console.log(JSON.stringify({
  requested: stories.length,
  ingested: result.ingested,
  failed: result.failed,
}, null, 2));

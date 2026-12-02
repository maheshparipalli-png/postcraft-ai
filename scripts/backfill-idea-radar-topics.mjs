import { createClient } from "@supabase/supabase-js";
import { classifyIdea } from "../lib/idea-radar/category-intelligence.mjs";
import { classifyTopics } from "../lib/idea-radar/topic-intelligence.mjs";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.");

const supabase = createClient(url, key);
const { data, error } = await supabase
  .from("idea_radar_ideas")
  .select("id,title,description,insight,analysis")
  .order("created_at", { ascending: true });
if (error) throw error;

let updated = 0;
for (const idea of data ?? []) {
  const categoryIntelligence = classifyIdea(idea);
  const topicIntelligence = classifyTopics(idea);
  const analysis = idea.analysis && typeof idea.analysis === "object" ? idea.analysis : {};
  const nextAnalysis = {
    ...analysis,
    category_intelligence: categoryIntelligence,
    topic_intelligence: topicIntelligence,
  };

  const result = await supabase
    .from("idea_radar_ideas")
    .update({
      category: categoryIntelligence.primaryCategory,
      analysis: nextAnalysis,
      updated_at: new Date().toISOString(),
    })
    .eq("id", idea.id);
  if (result.error) throw result.error;
  updated += 1;
}

console.log(JSON.stringify({ total: data?.length ?? 0, updated }, null, 2));

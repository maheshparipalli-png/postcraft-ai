import { createClient } from "@supabase/supabase-js";
import { classifyTopics } from "../lib/idea-radar/topic-intelligence.mjs";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
if (!url || !key) throw new Error("Set NEXT_PUBLIC_SUPABASE_URL and a Supabase key.");

const supabase = createClient(url, key);
const { data, error } = await supabase
  .from("idea_radar_ideas")
  .select("title,description,insight,category")
  .order("created_at", { ascending: false });
if (error) throw error;

const rows = data.map((item) => {
  const result = classifyTopics(item);
  return {
    title: item.title,
    category: item.category,
    primaryTopic: result.primaryTopic,
    primaryTopicName: result.primaryTopicName,
    confidence: result.confidence,
    confidenceBand: result.confidenceBand,
    topics: result.topics,
  };
});

const withTopic = rows.filter((row) => row.primaryTopic);
const topicCounts = withTopic.reduce((acc,row) => {
  acc[row.primaryTopic] = (acc[row.primaryTopic] || 0) + 1;
  return acc;
}, {});

console.log(JSON.stringify({
  total: rows.length,
  classified: withTopic.length,
  unclassified: rows.length - withTopic.length,
  classificationRate: Number((withTopic.length / Math.max(rows.length,1)).toFixed(3)),
  highConfidence: rows.filter((r)=>r.confidenceBand==="high").length,
  mediumConfidence: rows.filter((r)=>r.confidenceBand==="medium").length,
  lowConfidence: rows.filter((r)=>r.confidenceBand==="low").length,
  topicCounts: Object.fromEntries(Object.entries(topicCounts).sort((a,b)=>b[1]-a[1])),
  unclassifiedTitles: rows.filter((r)=>!r.primaryTopic).map((r)=>r.title).slice(0,50),
}, null, 2));

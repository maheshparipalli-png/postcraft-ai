import { createClient } from "@supabase/supabase-js";
import { classifyIdea } from "../lib/idea-radar/category-intelligence.mjs";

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
  const result = classifyIdea(item);
  return {
    existingCategory: item.category,
    predictedCategory: result.primaryCategory,
    confidence: result.confidence,
    confidenceBand: result.confidenceBand,
    secondaryThemes: result.secondaryThemes,
    title: item.title,
  };
});

const comparable = rows.filter((r) => !["Business", "AI & Technology"].includes(r.existingCategory));
const matches = comparable.filter((r) => r.existingCategory === r.predictedCategory).length;
const accuracy = comparable.length ? matches / comparable.length : 0;

const confusion = {};
for (const row of comparable) {
  const key = row.existingCategory + " -> " + row.predictedCategory;
  confusion[key] = (confusion[key] || 0) + 1;
}

const legacy = rows.filter((r) => ["Business", "AI & Technology"].includes(r.existingCategory));

console.log(JSON.stringify({
  total: rows.length,
  comparable: comparable.length,
  excludedLegacyCategories: legacy.length,
  matches,
  accuracy: Number(accuracy.toFixed(3)),
  confusion,
  lowConfidence: rows.filter((r) => r.confidenceBand === "low").length,
  mediumConfidence: rows.filter((r) => r.confidenceBand === "medium").length,
  highConfidence: rows.filter((r) => r.confidenceBand === "high").length,
  legacyCategoryBreakdown: legacy.reduce((acc, r) => {
    acc[r.existingCategory] = (acc[r.existingCategory] || 0) + 1;
    return acc;
  }, {}),
  disagreements: comparable.filter((r) => r.existingCategory !== r.predictedCategory).slice(0, 50),
}, null, 2));

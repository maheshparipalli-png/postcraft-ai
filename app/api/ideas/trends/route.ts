import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getBillingAccess } from "@/lib/billing/access";
import { buildTrendIntelligence } from "@/lib/idea-radar/trend-intelligence";
import { classifyTopics } from "@/lib/idea-radar/topic-intelligence";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  const billing = await getBillingAccess();
  if (!billing.authenticated) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (!billing.allowed) return NextResponse.json({ error: "Start your free trial or subscribe to continue." }, { status: 402 });

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  const params = new URL(request.url).searchParams;
  const limit = Math.min(50, Math.max(1, Number(params.get("limit") || 20)));
  const admin = createAdminClient();

  const { data: ideas, error } = await admin
    .from("idea_radar_ideas")
    .select("id,title,category,source_name,published_at,created_at,analysis")
    .contains("analysis", { content_type: "evergreen" })
    .order("created_at", { ascending: false })
    .limit(500);

  if (error) {
    console.error("Idea Radar trends GET failed:", error);
    return NextResponse.json({ error: "Unable to load trend data." }, { status: 500 });
  }

  const stories = (ideas ?? []).map((idea) => {
    const storedTopicIntelligence = (idea.analysis && typeof idea.analysis === "object")
      ? (idea.analysis as { topic_intelligence?: unknown }).topic_intelligence
      : null;
    return {
      ...idea,
      topic_intelligence: storedTopicIntelligence || classifyTopics({
        title: idea.title,
        description: "",
        insight: "",
      }),
    };
  });

  const trends = buildTrendIntelligence(stories, { minStories: 1 }).slice(0, limit);

  return NextResponse.json({
    trends,
    meta: {
      storyCount: stories.length,
      trendCount: trends.length,
      generatedAt: new Date().toISOString(),
      mode: "evergreen",
      note: "Trend velocity is most meaningful once multiple dated sources are available; the current Evergreen Library is a baseline rather than live news momentum.",
      generatedFor: user.id,
    },
  });
}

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

  const { data: stories, error } = await admin
    .from("idea_radar_feed_items")
    .select("id,title,description,category,source_name,source_url,published_at,created_at,category_intelligence,topic_intelligence,source_key,source_domain,story_cluster_key,story_cluster_confidence,event_key,event_confidence,event_entities")
    .order("published_at", { ascending: false, nullsFirst: false })
    .limit(1000);

  if (error) {
    console.error("Idea Radar trends GET failed:", error);
    return NextResponse.json({ error: "Unable to load trend data." }, { status: 500 });
  }

  const temporalStories = (stories ?? []).map((story) => ({
    ...story,
    topic_intelligence: story.topic_intelligence || classifyTopics({
      title: story.title,
      description: story.description || "",
      insight: "",
    }),
  }));

  const trends = buildTrendIntelligence(temporalStories, { minStories: 2 }).slice(0, limit);

  return NextResponse.json({
    trends,
    meta: {
      storyCount: temporalStories.length,
      trendCount: trends.length,
      generatedAt: new Date().toISOString(),
      mode: "temporal-v3",
      intelligence: {
        hierarchy: "article → story cluster → event → topic → category → trend",
        eventAware: true,
        crossSourceCorroboration: true,
      },
      note: "Trend intelligence is computed from the shared Discover temporal story layer using event-aware, source-attributed stories. Syndicated articles are deduplicated at story-cluster level before event-level trend scoring.",
      generatedFor: user.id,
    },
  });
}

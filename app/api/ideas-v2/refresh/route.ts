import { NextResponse } from "next/server";
import { getBillingAccess } from "@/lib/billing/access";
import { createAdminClient } from "@/lib/supabase/admin";
import { CONTENT_INTERESTS } from "@/lib/content-interests";
import { classifyIdea } from "@/lib/idea-radar/category-intelligence";
import { classifyTopics } from "@/lib/idea-radar/topic-intelligence";
import { discoverAcrossInterests, selectInterestAwareCandidates } from "@/lib/research/discovery";
import { filterLinkedInEligible } from "@/lib/ai/linkedin-suitability";
import { ingestTemporalStories } from "@/lib/idea-radar/temporal-story-layer";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST() {
  const access = await getBillingAccess();
  if (!access.authenticated) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (!access.allowed) return NextResponse.json({ error: "Start your free trial or subscribe to continue." }, { status: 402 });

  try {
    const interests = CONTENT_INTERESTS.map(({ id }) => id);
    const discovery = await discoverAcrossInterests(interests);
    const selected = selectInterestAwareCandidates(discovery.candidates, 12);
    const evidenceReady = selected.filter(item => item.title.trim() && item.url && item.snippet.trim().length >= 80);
    const suitability = await filterLinkedInEligible(evidenceReady.map(item => ({ item, title: item.title, source: item.source, url: item.url, summary: item.snippet, publishedAt: item.publishedAt })));
    const usable = suitability.eligible.map(({ item }) => item);
    const admin = createAdminClient();

    if (!usable.length) return NextResponse.json({ ok: true, candidatesDiscovered: discovery.candidates.length, selected: selected.length, added: 0, sourceHealth: discovery.sourceHealth });

    const temporal = await ingestTemporalStories(admin, usable.map(item => ({ title: item.title, snippet: item.snippet, source: item.source, url: item.url, publishedAt: item.publishedAt })));
    const rows = (temporal.rows ?? []) as Array<{ id: string; canonical_url?: string; source_url?: string; title: string; description?: string; category?: string; source_name?: string; published_at?: string | null }>;
    const ids = rows.map(row => row.id).filter(Boolean);
    const existing = ids.length ? await admin.from("idea_radar_ideas").select("feed_item_id").in("feed_item_id", ids) : { data: [], error: null };
    if (existing.error) throw existing.error;
    const existingIds = new Set((existing.data ?? []).map(row => row.feed_item_id));
    const sourceByUrl = new Map(usable.map(item => [item.url, item]));
    const additions = rows.filter(row => !existingIds.has(row.id)).map(row => {
      const sourceItem = sourceByUrl.get(row.canonical_url || row.source_url || "");
      const description = row.description || sourceItem?.snippet || "";
      const category = classifyIdea({ title: row.title, description, insight: "" });
      return {
        feed_item_id: row.id,
        title: row.title,
        description,
        why_interesting: "A recent, source-backed development with enough detail to assess its professional implications.",
        insight: "",
        category: row.category || category.primaryCategory,
        source_name: row.source_name || sourceItem?.source || "Unknown source",
        source_url: row.source_url || row.canonical_url || "",
        published_at: row.published_at || sourceItem?.publishedAt || null,
        analysis: { generated_by: "idea-radar-v2-refresh", content_type: "current", category_intelligence: category, topic_intelligence: classifyTopics({ title: row.title, description, insight: "" }), interest: sourceItem?.interest || null },
      };
    });
    if (additions.length) {
      const { error } = await admin.from("idea_radar_ideas").insert(additions);
      if (error) throw error;
    }
    return NextResponse.json({ ok: true, candidatesDiscovered: discovery.candidates.length, selected: selected.length, suitable: usable.length, added: additions.length, sourceHealth: discovery.sourceHealth, failedSources: discovery.failedSources });
  } catch (error) {
    console.error("Idea Radar V2 refresh failed:", error);
    return NextResponse.json({ error: "Could not refresh discovery sources. The existing feed is unchanged; please retry." }, { status: 503 });
  }
}

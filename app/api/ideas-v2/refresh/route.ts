import { NextResponse } from "next/server";
import { getBillingAccess } from "@/lib/billing/access";
import { createAdminClient } from "@/lib/supabase/admin";
import { CONTENT_INTERESTS } from "@/lib/content-interests";
import { classifyIdea } from "@/lib/idea-radar/category-intelligence";
import { classifyTopics } from "@/lib/idea-radar/topic-intelligence";
import { discoverAcrossInterests } from "@/lib/research/discovery";
import { filterLinkedInEligible } from "@/lib/ai/linkedin-suitability";
import { ingestTemporalStories } from "@/lib/idea-radar/temporal-story-layer";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

type RefreshCandidate = { source: string; url: string; score?: number; interest?: string };

function selectSourceDiverseCandidates<T extends RefreshCandidate>(candidates: T[], limit = 24): T[] {
  const sorted = [...candidates].sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
  const selected: T[] = [];
  const sourceCounts = new Map<string, number>();
  const coveredInterests = new Set<string>();
  const add = (candidate: T) => {
    if (selected.length >= limit || selected.some(item => item.url === candidate.url)) return;
    selected.push(candidate);
    const source = candidate.source.trim().toLowerCase();
    sourceCounts.set(source, (sourceCounts.get(source) ?? 0) + 1);
    if (candidate.interest) coveredInterests.add(candidate.interest);
  };

  // Reserve the first pass for one strong current story from each publisher.
  const publishers = [...new Set(sorted.map(item => item.source.trim().toLowerCase()))];
  for (const publisher of publishers) {
    const candidate = sorted.find(item => item.source.trim().toLowerCase() === publisher);
    if (candidate) add(candidate);
  }

  // Fill uncovered topics next, while keeping each publisher to two stories.
  for (const candidate of sorted) {
    if (candidate.interest && !coveredInterests.has(candidate.interest) && (sourceCounts.get(candidate.source.trim().toLowerCase()) ?? 0) < 2) add(candidate);
  }

  // Use remaining capacity with a three-story publisher cap, then fill any
  // final slots if the available candidates come from fewer publishers.
  for (const cap of [3, Infinity]) {
    for (const candidate of sorted) {
      if ((sourceCounts.get(candidate.source.trim().toLowerCase()) ?? 0) < cap) add(candidate);
    }
  }
  return selected.sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
}

function countBySource(items: Array<{ source: string }>) {
  return items.reduce<Record<string, number>>((counts, item) => {
    counts[item.source] = (counts[item.source] ?? 0) + 1;
    return counts;
  }, {});
}

export async function POST() {
  const access = await getBillingAccess();
  if (!access.authenticated) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (!access.allowed) return NextResponse.json({ error: "Start your free trial or subscribe to continue." }, { status: 402 });

  try {
    const interests = CONTENT_INTERESTS.map(({ id }) => id);
    const discovery = await discoverAcrossInterests(interests);
    const selected = selectSourceDiverseCandidates(discovery.candidates, 24);
    const evidenceReady = selected.filter(item => item.title.trim() && item.url && item.snippet.trim().length >= 80);
    const suitability = await filterLinkedInEligible(evidenceReady.map(item => ({ item, title: item.title, source: item.source, url: item.url, summary: item.snippet, publishedAt: item.publishedAt })));
    const usable = suitability.eligible.map(({ item }) => item);
    const admin = createAdminClient();

    if (!usable.length) return NextResponse.json({ ok: true, candidatesDiscovered: discovery.candidates.length, selected: selected.length, suitable: 0, added: 0, sourceCoverage: { selected: countBySource(selected), suitable: {}, added: {} }, sourceHealth: discovery.sourceHealth, failedSources: discovery.failedSources });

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
    return NextResponse.json({ ok: true, candidatesDiscovered: discovery.candidates.length, selected: selected.length, suitable: usable.length, added: additions.length, sourceCoverage: { selected: countBySource(selected), suitable: countBySource(usable), added: countBySource(additions.map(item => ({ source: item.source_name }))) }, sourceHealth: discovery.sourceHealth, failedSources: discovery.failedSources });
  } catch (error) {
    console.error("Idea Radar V2 refresh failed:", error);
    return NextResponse.json({ error: "Could not refresh discovery sources. The existing feed is unchanged; please retry." }, { status: 503 });
  }
}

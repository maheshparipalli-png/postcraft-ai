import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getBillingAccess } from "@/lib/billing/access";
import { fetchFeed, normalizeTitle } from "@/lib/idea-radar/feed";
import { analyzeIdea } from "@/lib/idea-radar/ai";
import { rankTrendSignals } from "@/lib/idea-radar/ranking";
import { DEFAULT_IDEA_SOURCES } from "@/lib/idea-radar/sources";
import { rankCategoryCandidates, normalizeIdeaCategory } from "@/lib/idea-radar/categories";
import { EVERGREEN_IDEAS } from "@/lib/idea-radar/evergreen";
import { externalTrendMetadata, fetchGoogleTrends, isProfessionalTrend, matchExternalTrend, type ExternalTrend } from "@/lib/idea-radar/trending";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const MAX_ITEMS_PER_SOURCE = 12;
const MAX_NEW_ANALYSES = 10;
const MAX_TREND_ANALYSES = 4;
const CURRENT_WINDOW_HOURS = 24 * 14;

function fallbackAngles(title: string, description: string) {
  return [
    { angle: `What people usually miss about: ${title}`, why: "Look past the obvious interpretation and identify the less visible idea underneath the story.", evidence: description || title },
    { angle: `The practical lesson from: ${title}`, why: "Turn the story into a specific lesson a professional can apply.", evidence: description || title },
    { angle: `Why this matters more than it seems: ${title}`, why: "Explore the second-order effect or consequence that is easy to overlook.", evidence: description || title },
  ];
}

async function addAngles(admin: ReturnType<typeof createAdminClient>, ideaId: string, angles: Array<{ angle: string; why: string; evidence: string }>) {
  if (!angles.length) return;
  await admin.from("idea_radar_angles").upsert(
    angles.slice(0, 5).map((angle) => ({ idea_id: ideaId, angle: angle.angle, why: angle.why, evidence: angle.evidence })),
    { onConflict: "idea_id,angle" },
  );
}

function contentHash(title: string, summary: string) {
  return createHash("sha256").update(title + "\n" + summary).digest("hex");
}

function normalizeCategory(value: string, fallback: string) {
  const allowed = new Set([
    "Business","Leadership","Entrepreneurship","Career","Psychology","Productivity",
    "Personal Growth","Motivation","Marketing","Management","Innovation","Interesting Stories","AI & Technology",
  ]);
  return allowed.has(value) ? value : fallback;
}

async function ensureDefaultSources(admin: ReturnType<typeof createAdminClient>) {
  await admin.from("idea_radar_sources").upsert(
    DEFAULT_IDEA_SOURCES.map((source) => ({ ...source, type: "rss", enabled: true })),
    { onConflict: "url" },
  );
  await admin.from("idea_radar_sources").update({ enabled: false }).in("name", ["Harvard Business Review", "Psychology Today"]);
  const retry = await admin.from("idea_radar_sources").select("name,url,category,type,enabled").eq("enabled", true);
  return retry.data ?? [];
}

async function refreshCurrentIdeas(admin: ReturnType<typeof createAdminClient>) {
  const sources = await ensureDefaultSources(admin);
  const sourceResults: { source: string; fetched: number; error?: string }[] = [];
  const rawItems: Array<{ sourceId: string | null; sourceName: string; sourceCategory: string; sourceUrl: string; title: string; link: string; summary: string; publishedAt: string | null; externalTrend?: ExternalTrend }> = [];

  for (const source of sources) {
    try {
      const items = (await fetchFeed(source.url)).slice(0, MAX_ITEMS_PER_SOURCE);
      sourceResults.push({ source: source.name, fetched: items.length });
      for (const item of items) {
        const publishedAt = item.publishedAt;
        if (publishedAt && Date.now() - new Date(publishedAt).getTime() > CURRENT_WINDOW_HOURS * 3_600_000) continue;
        const isGoogleNews = source.name.startsWith("Google News");
        const derivedSource = item.sourceName || (isGoogleNews ? /\s+-\s+([^-]{2,80})$/.exec(item.title)?.[1]?.trim() : undefined);
        const cleanTitle = isGoogleNews ? item.title.replace(/\s+-\s+[^-]{2,80}$/, "").trim() : item.title;
        rawItems.push({
          sourceId: null,
          sourceName: derivedSource || source.name,
          sourceCategory: source.category,
          sourceUrl: source.url,
          title: cleanTitle,
          link: item.link,
          summary: item.summary,
          publishedAt,
        });
      }
    } catch (error) {
      sourceResults.push({ source: source.name, fetched: 0, error: error instanceof Error ? error.message : String(error) });
    }
  }

  let externalTrends: ExternalTrend[] = [];
  try {
    externalTrends = await fetchGoogleTrends("IN");
    const selectedTrends = externalTrends.filter(isProfessionalTrend).sort((a, b) => externalTrendMetadata(b).score - externalTrendMetadata(a).score).slice(0, MAX_TREND_ANALYSES);
    sourceResults.push({ source: "Google Trends India", fetched: selectedTrends.length });
    for (const trend of selectedTrends) {
      const topCategory = rankCategoryCandidates({ title: trend.newsTitle || trend.query, summary: trend.newsSnippet })[0]?.category ?? "Interesting Stories";
      rawItems.push({ sourceId: null, sourceName: trend.sourceName || "Google Trends India", sourceCategory: topCategory, sourceUrl: "https://trends.google.com/trending?geo=IN", title: trend.newsTitle || trend.query, link: trend.newsUrl, summary: trend.newsSnippet || `Search interest is rising for ${trend.query}.`, publishedAt: trend.publishedAt, externalTrend: trend });
    }
  } catch (error) {
    sourceResults.push({ source: "Google Trends India", fetched: 0, error: error instanceof Error ? error.message : String(error) });
  }

  const unique = new Map<string, typeof rawItems[number]>();
  for (const item of rawItems) {
    const key = item.link || normalizeTitle(item.title);
    if (!unique.has(key)) unique.set(key, item);
  }

  const items = [...unique.values()].sort((a, b) =>
    new Date(b.publishedAt || 0).getTime() - new Date(a.publishedAt || 0).getTime(),
  );

  if (!items.length) {
    return { currentIdeasCreated: 0, sourceResults, ideaErrors: [{ title: "Idea Radar", error: "No recent feed items were available." }] };
  }

  const links = items.map((item) => item.link).filter(Boolean);
  const { data: existingFeedItems } = await admin
    .from("idea_radar_feed_items")
    .select("id,canonical_url,title")
    .in("canonical_url", links);

  const existingByUrl = new Map((existingFeedItems ?? []).map((item) => [item.canonical_url, item]));

  for (const item of items) {
    if (existingByUrl.has(item.link)) continue;
    const { data } = await admin.from("idea_radar_feed_items").insert({
      canonical_url: item.link,
      normalized_title: normalizeTitle(item.title),
      title: item.title,
      description: item.summary,
      source_name: item.sourceName,
      source_url: item.sourceUrl,
      published_at: item.publishedAt,
      category: item.sourceCategory,
      content_hash: contentHash(item.title, item.summary),
    }).select("id,canonical_url,title").single();
    if (data) existingByUrl.set(data.canonical_url, data);
  }

  const feedIds = [...existingByUrl.values()].map((item) => item.id);
  const { data: existingIdeas } = await admin
    .from("idea_radar_ideas")
    .select("feed_item_id")
    .in("feed_item_id", feedIds);

  const existingIdeaIds = new Set((existingIdeas ?? []).map((idea) => idea.feed_item_id).filter(Boolean));
  const candidates = items
    .map((item) => ({ ...item, feedItemId: existingByUrl.get(item.link)?.id || null }))
    .filter((item) => item.feedItemId && !existingIdeaIds.has(item.feedItemId));
  const categoryBuckets = new Map<string, typeof candidates>();
  for (const item of candidates) {
    const topCategory = rankCategoryCandidates({ title: item.title, summary: item.summary, sourceCategory: item.sourceCategory })[0]?.category ?? item.sourceCategory;
    const bucket = categoryBuckets.get(topCategory) ?? [];
    bucket.push(item);
    categoryBuckets.set(topCategory, bucket);
  }
  for (const bucket of categoryBuckets.values()) {
    bucket.sort((a,b) => Number(Boolean(b.externalTrend)) - Number(Boolean(a.externalTrend)) || new Date(b.publishedAt || 0).getTime()-new Date(a.publishedAt || 0).getTime());
  }
  const diverseCandidates: typeof candidates = [];
  while (diverseCandidates.length < MAX_NEW_ANALYSES && categoryBuckets.size) {
    for (const [category, bucket] of [...categoryBuckets.entries()]) {
      const item = bucket.shift();
      if (item) diverseCandidates.push(item);
      if (!bucket.length) categoryBuckets.delete(category);
      if (diverseCandidates.length >= MAX_NEW_ANALYSES) break;
    }
  }
  const selectedCandidates = diverseCandidates;

  const trends = rankTrendSignals(items.map((item) => ({
    title: item.title,
    summary: item.summary,
    sourceName: item.sourceName,
    publishedAt: item.publishedAt,
  })));
  const trendByUrl = new Map(items.map((item, index) => [item.link, trends[index].trend]));
  for (const item of items) {
    const external = matchExternalTrend(item.title, item.summary, externalTrends);
    if (!external) continue;
    const metadata = externalTrendMetadata(external);
    const base = trendByUrl.get(item.link);
    if (!base || metadata.score > base.score) {
      trendByUrl.set(item.link, { score: metadata.score, label: metadata.label as "Trending" | "Rising" | "Fresh", sourceCount: Math.max(base?.sourceCount ?? 1, 2), relatedStoryCount: Math.max(base?.relatedStoryCount ?? 1, 2), reason: metadata.reason, topic: external.query });
    }
  }

  const { data: recentIdeas } = await admin.from("idea_radar_ideas").select("id,title,description,category,source_url,published_at,analysis").gte("published_at", new Date(Date.now() - CURRENT_WINDOW_HOURS * 3_600_000).toISOString()).neq("status", "hidden").limit(100);
  for (const existing of recentIdeas ?? []) {
    const existingAnalysis = existing.analysis as { content_type?: string; source_category?: string; [key: string]: unknown } | null;
    if (existingAnalysis?.content_type !== "current") continue;
    const existingCandidates = rankCategoryCandidates({ title: existing.title, summary: existing.description || "", sourceCategory: existingAnalysis.source_category || null });
    const best = existingCandidates[0];
    const nextCategory = best && (best.contentScore >= 5 || best.sourceFallback) ? best.category : existing.category;
    const trend = trendByUrl.get(existing.source_url || "");
    const nextAnalysis = trend ? { ...(existingAnalysis ?? {}), is_trending: trend.score >= 60, trend_score: trend.score, trend_label: trend.label, trend_reason: trend.reason, trend_source_count: trend.sourceCount, trend_related_story_count: trend.relatedStoryCount, trend_topic: trend.topic } : existingAnalysis;
    if (nextCategory !== existing.category || trend) {
      await admin.from("idea_radar_ideas").update({ category: nextCategory, analysis: nextAnalysis }).eq("id", existing.id);
    }
  }

  let currentIdeasCreated = 0;
  const ideaErrors: { title: string; error: string }[] = [];

  for (const candidate of selectedCandidates) {
    try {
      const analysis = await analyzeIdea({
        title: candidate.title,
        summary: candidate.summary,
        source: candidate.sourceName,
        url: candidate.link,
        category: candidate.sourceCategory,
      });

      if (!analysis.keep) {
        await admin.from("idea_radar_ideas").insert({
          feed_item_id: candidate.feedItemId,
          title: candidate.title,
          description: candidate.summary || candidate.title,
          why_interesting: "Not selected by Idea Radar relevance analysis.",
          insight: "",
          category: candidate.sourceCategory,
          source_name: candidate.sourceName,
          source_url: candidate.link,
          published_at: candidate.publishedAt,
          status: "hidden",
          analysis: { generated_by: "idea-radar", keep: false, content_type: "current", analyzed_at: new Date().toISOString() },
        });
        continue;
      }

      const externalTrend = candidate.externalTrend;
      const externalMetadata = externalTrend ? externalTrendMetadata(externalTrend) : null;
      const trend = trendByUrl.get(candidate.link) ?? (externalMetadata ? { score: externalMetadata.score, label: externalMetadata.label, sourceCount: 2, relatedStoryCount: 2, reason: externalMetadata.reason, topic: externalMetadata.topic } : undefined);
      const categoryCandidates = rankCategoryCandidates({ title: candidate.title, summary: candidate.summary, sourceCategory: candidate.sourceCategory });
      const deterministicCategory = categoryCandidates[0]?.category ?? normalizeIdeaCategory(candidate.sourceCategory, "Interesting Stories");
      const aiCategoryRank = categoryCandidates.findIndex((item) => item.category === analysis.category);
      const category = analysis.categoryConfidence >= 0.8 && aiCategoryRank >= 0 && aiCategoryRank <= 1
        ? normalizeIdeaCategory(analysis.category, deterministicCategory)
        : deterministicCategory;
      const { data: idea, error } = await admin.from("idea_radar_ideas").insert({
        feed_item_id: candidate.feedItemId,
        title: analysis.title || candidate.title,
        description: analysis.description || candidate.summary,
        why_interesting: analysis.whyInteresting || "This story contains a potentially useful professional insight.",
        insight: analysis.insight || "Look for the practical implication beneath the reported development.",
        category,
        source_name: candidate.sourceName,
        source_url: candidate.link,
        published_at: candidate.publishedAt,
        analysis: {
          generated_by: "idea-radar",
          keep: true,
          content_type: "current",
          is_trending: (trend?.score ?? 0) >= 60,
          trend_score: trend?.score ?? 0,
          trend_label: trend?.label ?? "Fresh",
          trend_reason: trend?.reason ?? "",
          trend_source_count: trend?.sourceCount ?? 1,
          trend_related_story_count: trend?.relatedStoryCount ?? 1,
          trend_topic: trend?.topic ?? candidate.title,
          trend_signal: externalTrend ? "google_trends" : "publisher_cluster",
          source_category: candidate.sourceCategory,
          category_confidence: analysis.categoryConfidence,
          category_candidates: categoryCandidates,
          analyzed_at: new Date().toISOString(),
        },
      }).select("id").single();

      if (error) {
        ideaErrors.push({ title: candidate.title, error: error.message });
        continue;
      }

      if (idea) {
        await addAngles(admin, idea.id, analysis.angles.length ? analysis.angles : fallbackAngles(candidate.title, candidate.summary));
        currentIdeasCreated += 1;
      }
    } catch (error) {
      ideaErrors.push({ title: candidate.title, error: error instanceof Error ? error.message : String(error) });
    }
  }

  return { currentIdeasCreated, sourceResults, ideaErrors };
}

async function seedEvergreen(admin: ReturnType<typeof createAdminClient>) {
  const { data: existing } = await admin.from("idea_radar_ideas").select("analysis").is("feed_item_id", null);
  const existingKeys = new Set(
    (existing ?? [])
      .map((row) => row.analysis as { evergreen_key?: string; content_type?: string } | null)
      .filter((analysis) => analysis?.content_type === "evergreen")
      .map((analysis) => analysis?.evergreen_key)
      .filter((key): key is string => Boolean(key)),
  );

  let created = 0;
  for (const evergreen of EVERGREEN_IDEAS) {
    if (existingKeys.has(evergreen.key)) continue;
    const { data: idea } = await admin.from("idea_radar_ideas").insert({
      feed_item_id: null,
      title: evergreen.title,
      description: evergreen.description,
      why_interesting: evergreen.whyInteresting,
      insight: evergreen.insight,
      category: evergreen.category,
      source_name: "PostCraft Evergreen Library",
      source_url: "",
      published_at: null,
      analysis: { generated_by: "idea-radar", keep: true, content_type: "evergreen", evergreen_key: evergreen.key },
    }).select("id").single();
    if (idea) {
      await addAngles(admin, idea.id, evergreen.angles);
      created += 1;
    }
  }
  return created;
}

export async function POST() {
  const billing = await getBillingAccess();
  if (!billing.authenticated) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (!billing.allowed) return NextResponse.json({ error: "Start your free trial or subscribe to continue." }, { status: 402 });

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  const admin = createAdminClient();
  const evergreenIdeasCreated = await seedEvergreen(admin);
  const current = await refreshCurrentIdeas(admin);

  return NextResponse.json({
    ok: true,
    mode: "dynamic",
    currentIdeasCreated: current.currentIdeasCreated,
    evergreenIdeasCreated,
    ideasCreated: current.currentIdeasCreated + evergreenIdeasCreated,
    sourceResults: current.sourceResults,
    ideaErrors: current.ideaErrors,
    refreshedBy: user.id,
  });
}

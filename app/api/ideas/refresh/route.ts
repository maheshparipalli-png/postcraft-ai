import { NextResponse } from "next/server";
import { getBillingAccess } from "@/lib/billing/access";
import { createAdminClient } from "@/lib/supabase/admin";
import { EVERGREEN_IDEAS } from "@/lib/idea-radar/evergreen";
import { classifyIdea } from "@/lib/idea-radar/category-intelligence";
import { classifyTopics } from "@/lib/idea-radar/topic-intelligence";
import { discoverAcrossInterests, selectInterestAwareCandidates } from "@/lib/research/discovery";
import { CONTENT_INTERESTS } from "@/lib/content-interests";
import { createRefreshGuard, isIdeaRadarJob } from "@/lib/idea-radar/refresh-job";
import { ingestTemporalStories, sourceIdentity } from "@/lib/idea-radar/temporal-story-layer";
import { filterLinkedInEligible } from "@/lib/ai/linkedin-suitability";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

async function addAngles(admin: ReturnType<typeof createAdminClient>, ideaId: string, angles: Array<{ angle: string; why: string; evidence: string }>) {
  if (!angles.length) return;
  const { error } = await admin.from("idea_radar_angles").upsert(
    angles.map((angle) => ({
      idea_id: ideaId,
      angle: angle.angle,
      why: angle.why,
      evidence: angle.evidence,
    })),
    { onConflict: "idea_id,angle", ignoreDuplicates: true },
  );
  if (error) throw error;
}

const runRefresh = createRefreshGuard();

async function refreshWithDatabaseLease() {
  const admin = createAdminClient();
  const owner = crypto.randomUUID();
  const { data: acquired, error } = await admin.rpc("acquire_idea_radar_refresh_lease", {
    p_owner: owner,
    p_lease_seconds: 330,
  });

  if (error) {
    console.error("Idea Radar refresh lease unavailable:", error.code || "database_error");
    if (error.code === "PGRST202" || error.code === "42883") {
      if (process.env.NODE_ENV !== "production") {
        console.warn("Using the local single-process Idea Radar refresh guard; apply the lease migration before production use.");
        return refresh();
      }
      throw new Error("Idea Radar refresh requires the latest database migration before it can run.");
    }
    throw new Error("Unable to reserve the Idea Radar refresh job. Please retry.");
  }
  if (acquired !== true) return null;

  try {
    return await refresh();
  } finally {
    const { error: releaseError } = await admin.rpc("release_idea_radar_refresh_lease", {
      p_owner: owner,
    });
    if (releaseError) {
      console.error("Idea Radar refresh lease release failed:", releaseError.code || "database_error");
    }
  }
}

async function handleRefresh(request: Request, mode: "job" | "user") {
  if (mode === "job") {
    if (!isIdeaRadarJob(request)) {
      return NextResponse.json({ error: "Idea Radar maintenance requires job authorization." }, { status: 403 });
    }
  } else {
    const access = await getBillingAccess();
    if (!access.authenticated) {
      return NextResponse.json({ error: "Sign in to refresh Idea Radar." }, { status: 401 });
    }
    if (!access.allowed) {
      return NextResponse.json({ error: "An active subscription is required to refresh Idea Radar." }, { status: 402 });
    }
  }

  try {
    return await runRefresh(refreshWithDatabaseLease) ?? NextResponse.json({ error: "Idea Radar discovery is already running. Please wait for it to finish." }, { status: 409 });
  } catch (error) {
    console.error("Idea Radar maintenance failed:", error instanceof Error ? error.message : "Unknown error");
    const message = error instanceof Error && error.message.includes("requires the latest database migration")
      ? error.message
      : "Idea Radar discovery failed. Please retry shortly.";
    return NextResponse.json({ error: message }, { status: 503 });
  }
}

export async function GET(request: Request) {
  return handleRefresh(request, "job");
}

export async function POST(request: Request) {
  return handleRefresh(request, "user");
}

async function refresh() {
  const admin = createAdminClient();
  const interests = CONTENT_INTERESTS.map(({ id }) => id);

  const { candidates, failedInterests, failedSources, sourceHealth } = await discoverAcrossInterests(interests);
  const selected = selectInterestAwareCandidates(candidates, 12);
  const evidenceReadyStories = selected.filter((item) =>
    typeof item.title === "string" && item.title.trim() &&
    typeof item.source === "string" && item.source.trim() &&
    typeof item.url === "string" && item.url.trim() &&
    typeof item.snippet === "string" && item.snippet.trim().length >= 80
  );
  const suitability = await filterLinkedInEligible(evidenceReadyStories.map((item) => ({
    item,
    title: item.title,
    source: item.source,
    url: item.url,
    summary: item.snippet,
    publishedAt: item.publishedAt,
  })));
  const usableStories = suitability.eligible.map(({ item }) => item);

  let currentIdeasCreated = 0;
  let currentIdeasReclassified = 0;
  let currentIdeasReclassificationFailed = 0;
  let temporalIngested = 0;
  if (usableStories.length) {
    const temporal = await ingestTemporalStories(admin, usableStories.map((item) => ({
      title: item.title, snippet: item.snippet, source: item.source, url: item.url, publishedAt: item.publishedAt,
    })));
    temporalIngested = temporal.ingested;

    const feedRows = (temporal.rows ?? []) as Array<{ id: string; canonical_url?: string; source_url?: string; title: string; description?: string; category?: string; category_intelligence?: ReturnType<typeof classifyIdea>; topic_intelligence?: ReturnType<typeof classifyTopics>; source_name?: string; published_at?: string | null }>;
    const feedIds = feedRows.map((row) => row.id).filter(Boolean);
    const { data: existingLinked, error: existingLinkedError } = feedIds.length
      ? await admin.from("idea_radar_ideas").select("id,feed_item_id,category,analysis").in("feed_item_id", feedIds)
      : { error: null, data: [] as Array<{ id: string; feed_item_id: string | null; category: string; analysis: Record<string, unknown> | null }> };
    if (existingLinkedError) throw existingLinkedError;
    const existingByFeedId = new Map((existingLinked ?? []).map((row) => [row.feed_item_id, row]));
    const existingFeedIds = new Set(existingByFeedId.keys());

    const storiesByUrl = new Map(usableStories.map((item) => [item.url, item]));
    const newIdeas = feedRows.filter((row) => !existingFeedIds.has(row.id)).map((row) => {
      const original = storiesByUrl.get(row.canonical_url || row.source_url || "");
      const description = row.description || original?.snippet || "";
      const categoryIntelligence = row.category_intelligence || classifyIdea({ title: row.title, description, insight: "" });
      const topicIntelligence = row.topic_intelligence || classifyTopics({ title: row.title, description, insight: "" });
      return {
        feed_item_id: row.id, title: row.title, description,
        why_interesting: "",
        insight: "",
        category: row.category || categoryIntelligence.primaryCategory,
        source_name: row.source_name || original?.source || "Unknown source",
        source_url: row.source_url || row.canonical_url, published_at: row.published_at || original?.publishedAt || null,
        analysis: { generated_by: "idea-radar-live-discovery", content_type: "current", category_intelligence: categoryIntelligence, topic_intelligence: topicIntelligence, interest: original?.interest || null },
      };
    });

    if (newIdeas.length) {
      const { data: inserted, error: insertError } = await admin.from("idea_radar_ideas").insert(newIdeas).select("id");
      if (insertError) throw insertError;
      else currentIdeasCreated = inserted?.length ?? 0;
    }
  }

  // Reclassify every existing current-story card, not just the 12 stories
  // selected by this refresh. Selection is for discovery; it must not limit
  // persistence of updated category/topic intelligence.
  const PAGE_SIZE = 500;
  let currentOffset = 0;
  while (true) {
    const { data: currentIdeas, error: currentIdeasError } = await admin
      .from("idea_radar_ideas")
      .select("id,feed_item_id,title,description,insight,analysis")
      .not("feed_item_id", "is", null)
      .order("id", { ascending: true })
      .range(currentOffset, currentOffset + PAGE_SIZE - 1);

    if (currentIdeasError) {
      console.error("Idea Radar current-story selection failed:", currentIdeasError);
      currentIdeasReclassificationFailed += 1;
      break;
    }
    if (!currentIdeas?.length) break;

    const feedIds = currentIdeas.map((idea) => idea.feed_item_id).filter(Boolean);
    const { data: feedRows, error: feedReadError } = await admin
      .from("idea_radar_feed_items")
      .select("id,title,description,source_name,source_url,published_at,source_key,source_domain")
      .in("id", feedIds);

    if (feedReadError) {
      console.error("Idea Radar feed selection failed:", feedReadError);
      currentIdeasReclassificationFailed += currentIdeas.length;
      currentOffset += PAGE_SIZE;
      if (currentIdeas.length < PAGE_SIZE) break;
      continue;
    }

    const feedById = new Map((feedRows ?? []).map((feed) => [feed.id, feed]));
    const updates = currentIdeas.map((idea) => async () => {
      const feed = feedById.get(idea.feed_item_id);
      if (!feed) {
        console.error("Idea Radar linked feed row missing:", idea.id, idea.feed_item_id);
        return { ok: false as const, ideaId: idea.id, reason: "linked_feed_missing" };
      }

      const storyInput = {
        title: feed.title || idea.title,
        description: feed.description || idea.description || "",
        insight: idea.insight || "",
      };
      const categoryIntelligence = classifyIdea(storyInput);
      const topicIntelligence = classifyTopics(storyInput);
      const classifiedAt = new Date().toISOString();
      const publisherIdentity = sourceIdentity(feed.source_name, feed.source_url);
      const currentAnalysis = idea.analysis && typeof idea.analysis === "object"
        ? idea.analysis as Record<string, unknown>
        : {};

      const [feedResult, ideaResult] = await Promise.all([
        admin.from("idea_radar_feed_items").update({
          category: categoryIntelligence.primaryCategory,
          category_intelligence: categoryIntelligence,
          topic_intelligence: topicIntelligence,
          intelligence_version: "v3",
          classified_at: classifiedAt,
          source_key: publisherIdentity.sourceKey,
          source_domain: publisherIdentity.sourceDomain,
        }).eq("id", feed.id),
        admin.from("idea_radar_ideas").update({
          category: categoryIntelligence.primaryCategory,
          analysis: {
            ...currentAnalysis,
            category_intelligence: categoryIntelligence,
            topic_intelligence: topicIntelligence,
          },
          updated_at: classifiedAt,
        }).eq("id", idea.id),
      ]);

      if (feedResult.error || ideaResult.error) {
        console.error("Idea Radar intelligence persistence failed:", {
          ideaId: idea.id,
          feedError: feedResult.error,
          ideaError: ideaResult.error,
        });
        return { ok: false as const, ideaId: idea.id, reason: "persistence_failed" };
      }
      return { ok: true as const, ideaId: idea.id };
    });

    // Bound concurrency to avoid overwhelming Supabase on large libraries.
    for (let batchStart = 0; batchStart < updates.length; batchStart += 25) {
      const results = await Promise.all(updates.slice(batchStart, batchStart + 25).map((update) => update()));
      currentIdeasReclassified += results.filter((result) => result.ok).length;
      currentIdeasReclassificationFailed += results.filter((result) => !result.ok).length;
    }

    currentOffset += PAGE_SIZE;
    if (currentIdeas.length < PAGE_SIZE) break;
  }

  // Repair publisher identity for every feed row, including orphaned feed
  // records that do not yet have an Idea Radar card.
  let feedSourceIdentityRepaired = 0;
  let feedSourceIdentityFailed = 0;
  let feedOffset = 0;
  while (true) {
    const { data: feedPage, error: feedPageError } = await admin
      .from("idea_radar_feed_items")
      .select("id,source_name,source_url,source_key,source_domain")
      .order("id", { ascending: true })
      .range(feedOffset, feedOffset + PAGE_SIZE - 1);

    if (feedPageError) {
      console.error("Idea Radar feed source identity scan failed:", feedPageError);
      feedSourceIdentityFailed += 1;
      break;
    }
    if (!feedPage?.length) break;

    const repairs = feedPage.flatMap((feed) => {
      const identity = sourceIdentity(feed.source_name, feed.source_url);
      if (feed.source_key === identity.sourceKey && feed.source_domain === identity.sourceDomain) return [];
      return [admin.from("idea_radar_feed_items").update({
        source_key: identity.sourceKey,
        source_domain: identity.sourceDomain,
      }).eq("id", feed.id)];
    });

    for (let batchStart = 0; batchStart < repairs.length; batchStart += 25) {
      const results = await Promise.all(repairs.slice(batchStart, batchStart + 25));
      for (const result of results) {
        if (result.error) feedSourceIdentityFailed += 1;
        else feedSourceIdentityRepaired += 1;
      }
    }

    feedOffset += PAGE_SIZE;
    if (feedPage.length < PAGE_SIZE) break;
  }

  const { data: existingEvergreen, error: existingError } = await admin
    .from("idea_radar_ideas")
    .select("id,title,description,insight,category,analysis")
    .is("feed_item_id", null);

  if (existingError) {
    return NextResponse.json({ error: "Unable to load existing evergreen ideas." }, { status: 500 });
  }

  let topicBackfilled = 0;
  let topicBackfillFailed = 0;
  for (const row of existingEvergreen ?? []) {
    const analysis = row.analysis && typeof row.analysis === "object" ? row.analysis as Record<string, unknown> : {};
    if (analysis.content_type !== "evergreen" || analysis.topic_intelligence) continue;

    const categoryIntelligence = classifyIdea({
      title: row.title,
      description: row.description,
      insight: row.insight,
    });
    const topicIntelligence = classifyTopics({
      title: row.title,
      description: row.description,
      insight: row.insight,
    });

    const { error: backfillError } = await admin
      .from("idea_radar_ideas")
      .update({
        analysis: {
          ...analysis,
          category_intelligence: categoryIntelligence,
          topic_intelligence: topicIntelligence,
        },
        updated_at: new Date().toISOString(),
      })
      .eq("id", row.id);

    if (!backfillError) topicBackfilled += 1;
    else topicBackfillFailed += 1;
  }

  const existingByKey = new Map<string, string>();
  for (const row of existingEvergreen ?? []) {
    const analysis = row.analysis as { evergreen_key?: string; content_type?: string } | null;
    if (analysis?.content_type === "evergreen" && analysis.evergreen_key) {
      existingByKey.set(analysis.evergreen_key, row.id);
    }
  }

  let evergreenCreated = 0;
  const ideaErrors: { title: string; error: string }[] = [];

  for (const evergreen of EVERGREEN_IDEAS) {
    const existingId = existingByKey.get(evergreen.key);
    if (existingId) {
      await addAngles(admin, existingId, evergreen.angles);
      continue;
    }

    const categoryIntelligence = classifyIdea({ title: evergreen.title, description: evergreen.description, insight: evergreen.insight });
    const topicIntelligence = classifyTopics({ title: evergreen.title, description: evergreen.description, insight: evergreen.insight });

    const { data: idea, error: ideaError } = await admin.from("idea_radar_ideas").insert({
      feed_item_id: null,
      title: evergreen.title,
      description: evergreen.description,
      why_interesting: evergreen.whyInteresting,
      insight: evergreen.insight,
      category: evergreen.category,
      source_name: "PostCraft Evergreen Library",
      source_url: "",
      published_at: null,
      analysis: {
        generated_by: "idea-radar",
        keep: true,
        content_type: "evergreen",
        evergreen_key: evergreen.key,
        original_category: evergreen.category,
        category_intelligence: categoryIntelligence,
        topic_intelligence: topicIntelligence,
      },
    }).select("id").single();

    if (ideaError) {
      ideaErrors.push({ title: evergreen.title, error: ideaError.message });
      continue;
    }

    if (idea) {
      await addAngles(admin, idea.id, evergreen.angles);
      evergreenCreated += 1;
    }
  }

  const partial = Boolean(ideaErrors.length || currentIdeasReclassificationFailed || feedSourceIdentityFailed || topicBackfillFailed);
  return NextResponse.json({
    ok: !partial,
    mode: "current-and-evergreen",
    evergreenIdeasCreated: evergreenCreated,
    currentIdeasCreated,
    currentIdeasReclassified,
    currentIdeasReclassificationFailed,
    currentIdeasScanned: currentIdeasReclassified + currentIdeasReclassificationFailed,
    feedSourceIdentityRepaired,
    feedSourceIdentityFailed,
    temporalStoriesIngested: temporalIngested,
    failedInterests,
    failedSources,
    sourceHealth,
    candidatesDiscovered: candidates.length,
    selectedStories: selected.length,
    usableStories: usableStories.length,
    suitabilityRejected: suitability.rejected,
    ideasCreated: evergreenCreated + currentIdeasCreated,
    topicBackfilled,
    topicBackfillFailed,
    ideaErrors,
  }, { status: partial ? 503 : 200 });
}

import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getBillingAccess } from "@/lib/billing/access";
import { buildTrendIntelligence } from "@/lib/idea-radar/trend-intelligence";
import { classifyTopics } from "@/lib/idea-radar/topic-intelligence";
import { generateEditorialPost, generateEditorialDraft } from "@/lib/ai/editorial";
import { rankStories } from "@/lib/idea-radar/opportunity";
import { resolveIdeaSourceContext } from "@/lib/idea-radar/source-context";
import { isYouTubeUrl } from "@/lib/research/youtube-transcript";
import { assessLinkedInSuitability } from "@/lib/ai/linkedin-suitability";
import { sourceEditorialExclusion } from "@/lib/ai/linkedin-suitability-output.mjs";
import { verifySourceUrl } from "@/lib/research/verify-source";
import { IDEA_RADAR_CURRENT_MAX_AGE_DAYS } from "@/lib/idea-radar/freshness";
import { decodeHtmlEntities } from "@/lib/text/decode-html";
import { sourceIdentity } from "@/lib/idea-radar/temporal-story-layer";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
const freshnessCutoff = () => Date.now() - IDEA_RADAR_CURRENT_MAX_AGE_DAYS * 24 * 60 * 60 * 1000;

function isEligibleTrendStory(story: { title: string; description: string | null; published_at: string | null }) {
  const publishedAt = Date.parse(story.published_at || "");
  return Number.isFinite(publishedAt) && publishedAt >= freshnessCutoff()
    && publishedAt <= Date.now() + 24 * 60 * 60 * 1000
    && !sourceEditorialExclusion({ title: story.title, summary: story.description });
}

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
    .gte("published_at", new Date(freshnessCutoff()).toISOString())
    .order("published_at", { ascending: false, nullsFirst: false })
    .limit(1000);

  if (error) {
    console.error("Idea Radar trends GET failed:", error);
    return NextResponse.json({ error: "Unable to load trend data." }, { status: 500 });
  }

  const freshStories = (stories ?? []).filter(isEligibleTrendStory);
  // Recompute with the active taxonomy: persisted topic_intelligence can be stale
  // after taxonomy updates and otherwise permanently suppress valid trends.
  const temporalStories = freshStories.map((story) => ({
    ...story,
    topic_intelligence: classifyTopics({
      title: story.title,
      description: story.description || "",
      insight: "",
    }),
  }));

  const trends = buildTrendIntelligence(temporalStories, { minStories: 2 }).slice(0, limit);

  const storyById = new Map(temporalStories.map((story) => [story.id, story]));
  const trendsWithStories = trends.map((trend) => ({
    ...trend,
    stories: rankStories(trend.storyIds.flatMap((id) => {
      const story = storyById.get(id);
      return story ? [{
        id: story.id, title: decodeHtmlEntities(story.title), description: decodeHtmlEntities(story.description || ""),
        sourceName: story.source_name || story.source_domain || "Unknown publisher",
        sourceUrl: story.source_url || "", publishedAt: story.published_at || story.created_at || null,
      }] : [];
    })).slice(0, 12),
  }));

  return NextResponse.json({
    trends: trendsWithStories,
    meta: {
      storyCount: temporalStories.length,
      trendCount: trends.length,
      generatedAt: new Date().toISOString(),
      mode: "temporal-v3",
      intelligence: {
        hierarchy: "article > story cluster > event > topic > category > trend",
        eventAware: true,
        crossSourceCorroboration: true,
      },
      note: "Trend intelligence is computed from the shared Discover temporal story layer using event-aware, source-attributed stories. Syndicated articles are deduplicated at story-cluster level before event-level trend scoring.",
      generatedFor: user.id,
    },
  });
}


export async function POST(request: Request) {
  const billing = await getBillingAccess();
  if (!billing.authenticated) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (!billing.allowed) return NextResponse.json({ error: "Start your free trial or subscribe to continue." }, { status: 402 });
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  const body = await request.json().catch(() => ({}));
  const topicId = typeof body.topicId === "string" ? body.topicId.slice(0, 160) : "";
  const topicName = typeof body.topicName === "string" ? body.topicName.slice(0, 160) : "";
  const storyIds: string[] = Array.isArray(body.storyIds) ? [...new Set<string>(body.storyIds.filter((id: unknown): id is string => typeof id === "string").slice(0, 12))] : [];
  if (!topicId || !topicName || storyIds.length === 0) return NextResponse.json({ error: "Select a trend with supporting stories first." }, { status: 400 });

  const admin = createAdminClient();
  const { data: stories, error } = await admin.from("idea_radar_feed_items")
    .select("id,title,description,source_name,source_url,published_at,created_at,story_cluster_key").in("id", storyIds);
  if (error) {
    console.error("Trend post source lookup failed:", error);
    return NextResponse.json({ error: "Unable to load the trend's supporting stories." }, { status: 500 });
  }
  if (!stories?.length) return NextResponse.json({ error: "The supporting stories are no longer available. Refresh trends and try again." }, { status: 404 });

  const ordered = storyIds.flatMap((id) => {
    const story = stories.find((item) => item.id === id);
    return story ? [story] : [];
  });
  // A cached client must not generate from outdated or newly excluded sources.
  if (ordered.length !== storyIds.length || !ordered.every(isEligibleTrendStory)) {
    return NextResponse.json({ error: "The supporting stories no longer meet the current freshness and professional discovery policy. Refresh trends and choose another story." }, { status: 422 });
  }
  if (body.mode === "story") {
    if (ordered.length !== 1) return NextResponse.json({ error: "Choose exactly one story." }, { status: 400 });
    try {
      const story = ordered[0];
      const context = await resolveIdeaSourceContext(story);
      const suitability = await assessLinkedInSuitability({
        title: context.title,
        source: context.source,
        url: context.url,
        summary: context.summary,
        content: context.content,
      });
      if (!suitability.eligible) {
        return NextResponse.json({ error: "This story does not meet the LinkedIn editorial suitability check.", suitability: suitability.reason }, { status: 422 });
      }
      const editorial = await generateEditorialDraft({ topic: topicName, headline: context.title, source: context.source, summary: context.summary, content: context.content, url: context.url });
      return NextResponse.json({ post: editorial.post, angle: editorial.selectedAngle.angle, sourceVerified: context.verified,
        sources: [{ title: context.title, publisher: context.source, url: context.url, summary: context.summary, contentSource: context.contentSource }],
      });
    } catch {
      return NextResponse.json({ error: "This story could not be verified or did not produce a reliable editorial draft. Try another supporting story or open the original source." }, { status: 422 });
    }
  }
  const publisherIdentities = ordered.map((story) => sourceIdentity(story.source_name, story.source_url));
  const independentPublishers = new Set(publisherIdentities.map((identity) => identity.sourceKey).filter((sourceKey) => sourceKey !== "unknown-source"));
  const independentDomains = new Set(publisherIdentities.map((identity) => identity.sourceDomain).filter(Boolean));
  const independentClusters = new Set(ordered.map((story) => story.story_cluster_key || story.id));
  if (independentPublishers.size < 2 || independentDomains.size < 2 || independentClusters.size < 2) {
    return NextResponse.json({ error: "A combined trend post requires at least two distinct, current stories from separate publishers. Choose an individual story instead." }, { status: 422 });
  }
  const sourceEvidence = await Promise.all(ordered.map(async (story) => {
    const item = {
      title: story.title, publisher: story.source_name || "Unknown publisher",
      published: story.published_at || story.created_at || "date unavailable",
      url: story.source_url || "", summary: story.description || "",
      content: "", contentSource: "article" as "article" | "youtube_transcript" | "youtube_description" | "youtube_metadata",
      transcriptStatus: "not_applicable" as string,
      transcriptMethod: "none" as string,
    };
    if (item.url && isYouTubeUrl(item.url)) {
      try {
        const verified = await verifySourceUrl(item.url);
        item.title = verified.title || item.title;
        item.publisher = "YouTube";
        item.summary = verified.summary || item.summary;
        item.content = verified.content || "";
        item.contentSource = verified.contentSource;
        item.transcriptStatus = verified.transcriptStatus || "unavailable";
        item.transcriptMethod = verified.transcriptMethod || "none";
      } catch (error) {
        item.transcriptStatus = "failed";
        console.warn("[PostCraft] Trend video transcript lookup failed:", error instanceof Error ? error.message : String(error));
      }
    }
    return item;
  }));
  if (sourceEvidence.some((item) => sourceEditorialExclusion(item))) {
    return NextResponse.json({ error: "A trend source does not meet the current professional discovery policy. Refresh trends and choose another story." }, { status: 422 });
  }
  const combinedSummary = sourceEvidence.map((item, index) =>
    "[" + (index + 1) + "] " + item.title + "\nPublisher: " + item.publisher +
    "\nPublished: " + item.published + "\nURL: " + (item.url || "not available") +
    "\nSource summary: " + item.summary +
    (item.content ? "\nVerified video transcript/content: " + item.content.slice(0, 7000) : "")
  ).join("\n\n").slice(0, 24000);
  const angle = "What the growing activity around " + topicName + " reveals about the underlying shift, and what professionals should pay attention to.";
  const angleWhy = "Connect multiple independently published developments into one evidence-led explanation. Distinguish confirmed facts from interpretation; article volume alone does not prove a trend.";

  try {
    const suitability = await assessLinkedInSuitability({
      title: "Trend: " + topicName,
      source: sourceEvidence.map((item) => item.publisher).join(", "),
      url: sourceEvidence.find((item) => item.url)?.url || "",
      summary: combinedSummary,
      content: combinedSummary,
    });
    if (!suitability.eligible) {
      return NextResponse.json({ error: "These supporting sources do not establish a sufficiently clear professional insight for a LinkedIn trend post.", suitability: suitability.reason }, { status: 422 });
    }
    const generated = await generateEditorialPost(
      { topic: topicName, headline: "Trend: " + topicName,
        source: sourceEvidence.map((item) => item.publisher).join(", "),
        summary: combinedSummary, content: combinedSummary,
        url: sourceEvidence.find((item) => item.url)?.url || "" },
      angle, angleWhy,
      "Create a LinkedIn post specifically about this selected Idea Radar trend. Synthesize only the supplied supporting stories. Do not invent statistics, dates, events, quotes, or personal experiences. Separate verified developments from interpretation. Do not create a generic motivational post. Mention uncertainty where sources do not establish a conclusion. Use a natural professional voice and finish cleanly.",
      sourceEvidence.slice(0, 3).map((item) => ({ claim: item.title, support: (item.publisher + ". " + (item.content || item.summary)).slice(0, 2400), type: "fact" as const })),
    );
    return NextResponse.json({ post: generated.post, quality: generated.quality || [], topicId, topicName, sources: sourceEvidence.map((item) => ({ title: item.title, publisher: item.publisher, published: item.published, url: item.url, summary: item.summary, contentSource: item.contentSource, transcriptStatus: item.transcriptStatus, transcriptMethod: item.transcriptMethod, transcriptUsed: item.contentSource === "youtube_transcript" })), sourceVerified: sourceEvidence.some((item) => Boolean(item.url)), videoTranscriptCount: sourceEvidence.filter((item) => item.contentSource === "youtube_transcript").length });
  } catch (error) {
    console.error("[PostCraft] Trend LinkedIn generation failed", { topicId, error: error instanceof Error ? error.message : String(error) });
    return NextResponse.json({ error: error instanceof Error ? error.message : "Trend post generation failed." }, { status: 500 });
  }
}

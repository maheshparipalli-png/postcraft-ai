import { NextRequest, NextResponse } from "next/server";
import { getBillingAccess } from "@/lib/billing/access";
import { createClient } from "@/lib/supabase/server";
import { getStudioAIProvider } from "@/lib/ai/orchestrator";
import { parseJsonObject } from "@/lib/ai/json";
import { isMissingRelationError } from "@/lib/ai/usage";
import {
  aggregateAnalyticsSnapshots,
  buildAnalyticsRecommendationsPrompt,
  normalizeAnalyticsSnapshotInput,
  parseAnalyticsRecommendations,
  parseLinkedinMetricsCsv,
  type AnalyticsSnapshotRow,
  type AnalyticsSnapshotInput,
} from "@/lib/studio/analyse/domain";

export const dynamic = "force-dynamic";

const SNAPSHOT_SELECT =
  "id, publication_id, deliverable_id, project_id, title, format, topic, hook_style, source, impressions, reactions, comments, reposts, clicks, audience_notes, captured_at, created_at";

async function loadAnalyticsPayload(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
) {
  const [snapshotsRes, pubsRes, postsRes, videoPubsRes, delivsRes, projectsRes, publishedRes] = await Promise.all([
    supabase
      .from("analytics_snapshots")
      .select(SNAPSHOT_SELECT, { count: "exact" })
      .eq("user_id", userId)
      .order("captured_at", { ascending: false })
      .limit(100),
    supabase
      .from("postcraft_publications")
      .select("id, source_title, publish_status, published_at, deliverable_id")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(50),
    supabase
      .from("posts")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId).eq("status", "draft"),
    supabase
      .from("video_publications")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId).eq("status", "published"),
    supabase
      .from("content_deliverables")
      .select("id, project_id, format, title, status", { count: "exact" })
      .eq("user_id", userId)
      .limit(100),
    supabase
      .from("content_projects")
      .select("id, title, topic")
      .eq("user_id", userId)
      .limit(100),
    supabase.from("postcraft_publications").select("id", { count: "exact", head: true })
      .eq("user_id", userId).eq("publish_status", "published"),
  ]);

  const migrationPending = isMissingRelationError(snapshotsRes.error);
  if (snapshotsRes.error && !migrationPending) {
    throw snapshotsRes.error;
  }

  const snapshots = (migrationPending ? [] : (snapshotsRes.data ?? [])) as AnalyticsSnapshotRow[];
  for (const result of [pubsRes, postsRes, videoPubsRes, delivsRes, projectsRes, publishedRes]) {
    if (result.error) throw result.error;
  }
  const pubs = pubsRes.data ?? [];
  const deliverables = delivsRes.data ?? [];
  const projects = projectsRes.data ?? [];

  const inventoryStats = {
    publishedPosts: publishedRes.count ?? 0,
    publishedVideos: videoPubsRes.count ?? 0,
    activeDrafts: postsRes.count ?? 0,
    studioDeliverables: delivsRes.count ?? 0,
  };

  const formatDistribution: Record<string, number> = {};
  for (const d of deliverables) {
    formatDistribution[d.format] = (formatDistribution[d.format] ?? 0) + 1;
  }

  return {
    migrationPending,
    snapshots,
    totalSnapshotCount: snapshotsRes.count ?? 0,
    summary: aggregateAnalyticsSnapshots(snapshots),
    inventoryStats,
    formatDistribution,
    recentPublications: pubs.slice(0, 20),
    projects,
    deliverables: deliverables.slice(0, 30),
  };
}

async function validateSnapshotOwnership(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  item: AnalyticsSnapshotInput,
) {
  const links = [
    ["postcraft_publications", item.publicationId],
    ["content_deliverables", item.deliverableId],
    ["content_projects", item.projectId],
  ] as const;
  for (const [table, id] of links) {
    if (!id) continue;
    const { data, error } = await supabase.from(table).select("id")
      .eq("id", id).eq("user_id", userId).maybeSingle();
    if (error) throw error;
    if (!data) throw new Error("Linked record is unavailable.");
  }
}

export async function GET() {
  const access = await getBillingAccess();
  if (!access.authenticated || !access.user) {
    return NextResponse.json({ error: "Please sign in to access Analytics." }, { status: 401 });
  }
  if (!access.allowed) {
    return NextResponse.json({ error: "Start your free trial or subscribe to continue." }, { status: 402 });
  }

  try {
    const supabase = await createClient();
    const payload = await loadAnalyticsPayload(supabase, access.user.id);
    return NextResponse.json(payload);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not load analytics data." },
      { status: 500 },
    );
  }
}

export async function POST(request: NextRequest) {
  const access = await getBillingAccess();
  if (!access.authenticated || !access.user) {
    return NextResponse.json({ error: "Please sign in to use Analytics." }, { status: 401 });
  }
  if (!access.allowed) {
    return NextResponse.json({ error: "Start your free trial or subscribe to continue." }, { status: 402 });
  }

  try {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const action = typeof body.action === "string" ? body.action : "record_snapshot";
    const supabase = await createClient();

    if (action === "generate_recommendations") {
      const payload = await loadAnalyticsPayload(supabase, access.user.id);
      const provider = await getStudioAIProvider({
        userId: access.user.id,
        feature: "analyse_recommendations",
        modality: "text",
      });
      const prompt = buildAnalyticsRecommendationsPrompt({
        summary: payload.summary,
        inventoryStats: payload.inventoryStats,
        focusGoal: typeof body.focusGoal === "string" ? body.focusGoal : "",
      });
      const rawOutput = await provider.generateText(prompt, {
        format: "json",
        temperature: 0.35,
        numPredict: 1200,
        timeoutMs: 25000,
      });
      const parsed = parseJsonObject(rawOutput, "Analytics Recommendations");
      const recommendations = parseAnalyticsRecommendations(
        parsed,
        payload.snapshots.length > 0,
      );
      return NextResponse.json({
        recommendations,
        groundedInSnapshotCount: payload.snapshots.length,
      });
    }

    if (action === "import_csv") {
      const csvText = typeof body.csvText === "string" ? body.csvText : "";
      const parsedRows = parseLinkedinMetricsCsv(csvText);
      const insertRows = parsedRows.map((item) => ({
        user_id: access.user.id,
        publication_id: item.publicationId,
        deliverable_id: item.deliverableId,
        project_id: item.projectId,
        title: item.title,
        format: item.format,
        topic: item.topic,
        hook_style: item.hookStyle,
        source: item.source,
        impressions: item.impressions,
        reactions: item.reactions,
        comments: item.comments,
        reposts: item.reposts,
        clicks: item.clicks,
        audience_notes: item.audienceNotes,
        captured_at: item.capturedAt,
      }));

      const { data, error } = await supabase
        .from("analytics_snapshots")
        .insert(insertRows)
        .select(SNAPSHOT_SELECT);

      if (error) {
        if (isMissingRelationError(error)) {
          return NextResponse.json(
            { error: "Stage 7 analytics migration (20261218180000_analytics_snapshots.sql) is awaiting approval." },
            { status: 503 },
          );
        }
        throw error;
      }

      return NextResponse.json({ insertedCount: data?.length ?? 0, items: data ?? [] }, { status: 201 });
    }

    if (action !== "record_snapshot") throw new Error("Unsupported analytics action.");
    const item = normalizeAnalyticsSnapshotInput(body);
    if (item.source === "linkedin_api") throw new Error("LinkedIn API metrics require an authorized integration.");
    await validateSnapshotOwnership(supabase, access.user.id, item);
    const { data, error } = await supabase
      .from("analytics_snapshots")
      .insert({
        user_id: access.user.id,
        publication_id: item.publicationId,
        deliverable_id: item.deliverableId,
        project_id: item.projectId,
        title: item.title,
        format: item.format,
        topic: item.topic,
        hook_style: item.hookStyle,
        source: item.source,
        impressions: item.impressions,
        reactions: item.reactions,
        comments: item.comments,
        reposts: item.reposts,
        clicks: item.clicks,
        audience_notes: item.audienceNotes,
        captured_at: item.capturedAt,
      })
      .select(SNAPSHOT_SELECT)
      .single();

    if (error) {
      if (isMissingRelationError(error)) {
        return NextResponse.json(
          { error: "Stage 7 analytics migration (20261218180000_analytics_snapshots.sql) is awaiting approval." },
          { status: 503 },
        );
      }
      throw error;
    }

    return NextResponse.json({ snapshot: data }, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Analytics request failed." },
      { status: 400 },
    );
  }
}

export async function DELETE(request: NextRequest) {
  const access = await getBillingAccess();
  if (!access.authenticated || !access.user) {
    return NextResponse.json({ error: "Please sign in to delete analytics snapshots." }, { status: 401 });
  }
  if (!access.allowed) {
    return NextResponse.json({ error: "Start your free trial or subscribe to continue." }, { status: 402 });
  }

  try {
    const id = request.nextUrl.searchParams.get("id")?.trim() ?? "";
    if (!id) {
      return NextResponse.json({ error: "Snapshot id is required." }, { status: 400 });
    }

    const supabase = await createClient();
    const { error } = await supabase
      .from("analytics_snapshots")
      .delete()
      .eq("id", id)
      .eq("user_id", access.user.id);

    if (error && !isMissingRelationError(error)) {
      throw error;
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not delete analytics snapshot." },
      { status: 500 },
    );
  }
}

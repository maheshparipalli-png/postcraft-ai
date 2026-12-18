import { NextRequest, NextResponse } from "next/server";
import { getBillingAccess } from "@/lib/billing/access";
import { createClient } from "@/lib/supabase/server";
import { decryptLinkedInSession, linkedinCookieName } from "@/lib/linkedin";
import { findPublicationDuplicate, normalizedPublicationUrl, publicationHash } from "@/lib/linkedin/duplicate-check";
import { failedReservationStatus, linkedinResponseIsUncertain, publicationDuplicateMessage } from "@/lib/linkedin/publication-state";
import { normalizePublicationText, POST_LIMIT, safeSourceUrl } from "@/lib/postcard/composer";
import { publicationTextQualityIssues } from "@/lib/postcard/publication-quality";
import { sanitizeLinkedInPost } from "@/lib/ai/editorial";
import { isMissingRelationError } from "@/lib/ai/usage";
import {
  buildDeliverablePublishSnapshot,
  isSupportedDirectPublishFormat,
} from "@/lib/studio/publish/domain";

export const dynamic = "force-dynamic";

const linkedinHeaders = (accessToken: string) => ({
  Authorization: `Bearer ${accessToken}`,
  "Content-Type": "application/json",
  "Linkedin-Version": process.env.LINKEDIN_VERSION || "202601",
  "X-Restli-Protocol-Version": "2.0.0",
});

function isMissingColumnError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  return error.code === "42703" || /deliverable_id/i.test(error.message ?? "");
}

export async function GET(request: NextRequest) {
  const access = await getBillingAccess();
  if (!access.authenticated || !access.user) {
    return NextResponse.json({ error: "Please sign in to open Publish Hub." }, { status: 401 });
  }
  if (!access.allowed) {
    return NextResponse.json({ error: "Start your free trial or subscribe to continue." }, { status: 402 });
  }

  try {
    const supabase = await createClient();
    const userId = access.user.id;
    const cookieVal = request.cookies.get(linkedinCookieName())?.value;
    const session = cookieVal ? decryptLinkedInSession(cookieVal) : null;
    const linkedinConnected = Boolean(session && session.userId === userId);

    const [
      deliverablesRes,
      projectsRes,
      publicationsRes,
      videoPubsRes,
      draftsRes,
      calendarRes,
    ] = await Promise.all([
      supabase
        .from("content_deliverables")
        .select("id, project_id, format, title, current_revision_id, status, updated_at")
        .eq("user_id", userId)
        .order("updated_at", { ascending: false })
        .limit(50),
      supabase
        .from("content_projects")
        .select("id, title, source_idea_id, status")
        .eq("user_id", userId)
        .limit(100),
      supabase
        .from("postcraft_publications")
        .select("id, source_title, source_url, post_text, linkedin_post_id, publish_status, published_at, created_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(30),
      supabase
        .from("video_publications")
        .select("id, title, caption, export_format, file_size_bytes, created_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(15),
      supabase
        .from("posts")
        .select("id, title, content, source_url, status, updated_at")
        .eq("user_id", userId)
        .order("updated_at", { ascending: false })
        .limit(20),
      supabase
        .from("studio_calendar_items")
        .select("id, project_id, deliverable_id, title, format, scheduled_date, scheduled_time, timezone, status, notes, created_at, updated_at")
        .eq("user_id", userId)
        .order("scheduled_date", { ascending: true })
        .order("scheduled_time", { ascending: true }),
    ]);

    const deliverables = isMissingRelationError(deliverablesRes.error) ? [] : (deliverablesRes.data ?? []);
    const projects = isMissingRelationError(projectsRes.error) ? [] : (projectsRes.data ?? []);
    const projectMap = new Map(projects.map((p) => [p.id, p]));

    const revIds = deliverables
      .map((d) => d.current_revision_id)
      .filter((id): id is string => typeof id === "string" && id.length > 0);

    const revisionMap = new Map<string, Record<string, unknown>>();
    if (revIds.length > 0) {
      const revsRes = await supabase
        .from("content_revisions")
        .select("id, payload")
        .eq("user_id", userId)
        .in("id", revIds);
      if (!revsRes.error && revsRes.data) {
        for (const rev of revsRes.data) {
          if (rev.payload && typeof rev.payload === "object") {
            revisionMap.set(rev.id, rev.payload as Record<string, unknown>);
          }
        }
      }
    }

    const queue = deliverables.map((d) => {
      const project = projectMap.get(d.project_id);
      const payload = d.current_revision_id ? revisionMap.get(d.current_revision_id) : undefined;
      const snapshot = buildDeliverablePublishSnapshot(d.format, payload, {
        projectTitle: project?.title ?? d.title,
        projectId: d.project_id,
        deliverableId: d.id,
      });
      return {
        id: d.id,
        projectId: d.project_id,
        projectTitle: project?.title ?? "Untitled project",
        format: d.format,
        title: d.title,
        status: d.status,
        updatedAt: d.updated_at,
        payload: payload ?? null,
        snapshot,
      };
    });

    return NextResponse.json({
      linkedinConnected,
      queue,
      publications: publicationsRes.error ? [] : (publicationsRes.data ?? []),
      videoExports: isMissingRelationError(videoPubsRes.error) ? [] : (videoPubsRes.data ?? []),
      drafts: draftsRes.error ? [] : (draftsRes.data ?? []),
      calendarItems: isMissingRelationError(calendarRes.error) ? [] : (calendarRes.data ?? []),
      calendarMigrationPending: isMissingRelationError(calendarRes.error),
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not load Publish Hub." },
      { status: 500 },
    );
  }
}

export async function POST(request: NextRequest) {
  let dbClient: Awaited<ReturnType<typeof createClient>> | null = null;
  let reservationId: string | null = null;
  let postRequestStarted = false;
  let authUserId: string | null = null;

  try {
    const access = await getBillingAccess();
    if (!access.authenticated || !access.user) {
      return NextResponse.json({ error: "Please sign in before publishing to LinkedIn." }, { status: 401 });
    }
    if (!access.allowed) {
      return NextResponse.json({ error: "Start your free trial or subscribe to publish." }, { status: 402 });
    }
    authUserId = access.user.id;

    const cookieValue = request.cookies.get(linkedinCookieName())?.value;
    const session = cookieValue ? decryptLinkedInSession(cookieValue) : null;
    if (!session || session.userId !== access.user.id) {
      return NextResponse.json(
        { error: "LinkedIn account is not connected. Connect LinkedIn before publishing." },
        { status: 401 },
      );
    }

    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const deliverableId = typeof body.deliverableId === "string" ? body.deliverableId.trim() : "";
    if (!deliverableId) {
      return NextResponse.json({ error: "deliverableId is required." }, { status: 400 });
    }
    if (body.approved !== true) {
      return NextResponse.json(
        { error: "Explicit human approval is required before publishing to LinkedIn." },
        { status: 400 },
      );
    }

    const supabase = await createClient();
    dbClient = supabase;

    const { data: deliverable, error: delivError } = await supabase
      .from("content_deliverables")
      .select("id, project_id, format, title, current_revision_id, status")
      .eq("id", deliverableId)
      .eq("user_id", access.user.id)
      .maybeSingle();

    if (delivError) throw delivError;
    if (!deliverable) {
      return NextResponse.json({ error: "Deliverable not found." }, { status: 404 });
    }

    if (!isSupportedDirectPublishFormat(deliverable.format)) {
      const handoff = buildDeliverablePublishSnapshot(deliverable.format, undefined, {
        projectId: deliverable.project_id,
        deliverableId: deliverable.id,
      });
      return NextResponse.json(
        {
          error: !handoff.supported
            ? handoff.reason
            : "This deliverable format cannot be published directly as a text post.",
        },
        { status: 400 },
      );
    }

    if (deliverable.status === "published") {
      return NextResponse.json(
        { error: "This deliverable is already marked published. Check your LinkedIn profile before creating another post." },
        { status: 409 },
      );
    }
    if (deliverable.status !== "approved" && deliverable.status !== "scheduled") {
      return NextResponse.json(
        { error: "Approve this deliverable in Content Studio before publishing to LinkedIn." },
        { status: 409 },
      );
    }

    const [{ data: project }, revisionRes] = await Promise.all([
      supabase
        .from("content_projects")
        .select("id, title, source_idea_id")
        .eq("id", deliverable.project_id)
        .eq("user_id", access.user.id)
        .maybeSingle(),
      deliverable.current_revision_id
        ? supabase
            .from("content_revisions")
            .select("payload")
            .eq("id", deliverable.current_revision_id)
            .eq("user_id", access.user.id)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
    ]);

    const snapshot = buildDeliverablePublishSnapshot(
      deliverable.format,
      (revisionRes.data?.payload as Record<string, unknown> | undefined) ?? undefined,
      {
        projectTitle: project?.title ?? deliverable.title,
        projectId: deliverable.project_id,
        deliverableId: deliverable.id,
      },
    );

    const overrideText = typeof body.commentary === "string" ? body.commentary : "";
    const rawCommentary = overrideText.trim()
      ? overrideText
      : snapshot.supported
        ? snapshot.commentary
        : "";
    const commentary = normalizePublicationText(sanitizeLinkedInPost(rawCommentary));

    if (!commentary) {
      return NextResponse.json({ error: "Deliverable post text cannot be empty." }, { status: 400 });
    }
    if (commentary.length > POST_LIMIT) {
      return NextResponse.json(
        { error: `LinkedIn text is ${commentary.length} characters. Keep it under ${POST_LIMIT}.` },
        { status: 400 },
      );
    }

    const normalizedSourceUrl = normalizedPublicationUrl(safeSourceUrl(typeof body.sourceUrl === "string" ? body.sourceUrl : ""));
    const qualityIssues = publicationTextQualityIssues(commentary, Boolean(normalizedSourceUrl));
    if (qualityIssues.length > 0) {
      return NextResponse.json({ error: qualityIssues[0] }, { status: 400 });
    }

    const duplicate = await findPublicationDuplicate(supabase, access.user.id, commentary, normalizedSourceUrl);
    if (duplicate) {
      return NextResponse.json(
        { error: publicationDuplicateMessage(duplicate.publish_status) },
        { status: 409 },
      );
    }

    const sourceTitle = deliverable.title || project?.title || "PostCraft Studio post";
    const contentHash = publicationHash(commentary);
    const baseInsert = {
      user_id: access.user.id,
      source_url: normalizedSourceUrl,
      source_title: sourceTitle,
      post_text: commentary,
      content_hash: contentHash,
      publish_status: "publishing" as const,
      published_at: null,
    };

    let reservationAttempt = await supabase
      .from("postcraft_publications")
      .insert({ ...baseInsert, deliverable_id: deliverable.id })
      .select("id")
      .single();

    if (reservationAttempt.error && isMissingColumnError(reservationAttempt.error)) {
      reservationAttempt = await supabase
        .from("postcraft_publications")
        .insert(baseInsert)
        .select("id")
        .single();
    }

    if (reservationAttempt.error?.code === "23505") {
      return NextResponse.json(
        { error: "This post or source is already published or has an active publishing attempt. Check LinkedIn before retrying." },
        { status: 409 },
      );
    }
    if (reservationAttempt.error) throw reservationAttempt.error;
    reservationId = reservationAttempt.data.id;

    const postBody = {
      author: session.personUrn,
      commentary,
      visibility: "PUBLIC",
      distribution: { feedDistribution: "MAIN_FEED", targetEntities: [], thirdPartyDistributionChannels: [] },
      lifecycleState: "PUBLISHED",
      isReshareDisabledByAuthor: false,
    };

    postRequestStarted = true;
    const response = await fetch("https://api.linkedin.com/rest/posts", {
      method: "POST",
      headers: linkedinHeaders(session.accessToken),
      body: JSON.stringify(postBody),
    });
    const responseText = await response.text();
    if (!response.ok) {
      let detail = responseText;
      try { detail = JSON.parse(responseText)?.message || detail; } catch { /* plain text */ }
      const uncertain = linkedinResponseIsUncertain(response.status);
      await supabase
        .from("postcraft_publications")
        .update({ publish_status: uncertain ? "uncertain" : "failed" })
        .eq("id", reservationId)
        .eq("user_id", access.user.id);

      if (uncertain) {
        return NextResponse.json(
          {
            ok: false,
            status: "uncertain",
            error: "LinkedIn returned a server error, so PostCraft cannot confirm whether it published. Check LinkedIn before retrying.",
          },
          { status: 502 },
        );
      }
      return NextResponse.json({ error: `LinkedIn publishing failed: ${detail}` }, { status: response.status });
    }

    const linkedinPostId = response.headers.get("x-restli-id") || null;
    const nowIso = new Date().toISOString();

    const { error: pubUpdateError } = await supabase
      .from("postcraft_publications")
      .update({
        linkedin_post_id: linkedinPostId,
        published_at: nowIso,
        publish_status: "published",
      })
      .eq("id", reservationId)
      .eq("user_id", access.user.id);

    let warning: string | null = null;
    if (pubUpdateError) {
      warning = "LinkedIn accepted the post, but publication history could not be updated. Do not retry.";
    } else if (!linkedinPostId) {
      warning = "LinkedIn accepted the post without returning a post ID. Verify on LinkedIn before reposting.";
    }

    const { error: delivUpdateError } = await supabase
      .from("content_deliverables")
      .update({ status: "published", updated_at: nowIso })
      .eq("id", deliverable.id)
      .eq("user_id", access.user.id);
    if (delivUpdateError) {
      warning = warning || "Published to LinkedIn, but deliverable status could not be marked published.";
    }

    // Best-effort sync of matching calendar slots.
    await supabase
      .from("studio_calendar_items")
      .update({ status: "published", updated_at: nowIso })
      .eq("deliverable_id", deliverable.id)
      .eq("user_id", access.user.id);

    let ideaMarkedUsed = false;
    if (project?.source_idea_id) {
      const { error: ideaError } = await supabase.from("idea_radar_user_actions").upsert(
        {
          user_id: access.user.id,
          idea_id: project.source_idea_id,
          action: "used",
          updated_at: nowIso,
        },
        { onConflict: "user_id,idea_id,action" },
      );
      if (!ideaError) ideaMarkedUsed = true;
    }

    return NextResponse.json({
      ok: true,
      id: linkedinPostId,
      deliverableId: deliverable.id,
      ideaMarkedUsed,
      warning,
    });
  } catch (error) {
    if (dbClient && reservationId) {
      const publishStatus = failedReservationStatus(postRequestStarted);
      let query = dbClient.from("postcraft_publications").update({ publish_status: publishStatus }).eq("id", reservationId);
      if (authUserId) query = query.eq("user_id", authUserId);
      await query;
    }
    const message = postRequestStarted
      ? "PostCraft could not confirm LinkedIn's response. Check your LinkedIn profile before retrying."
      : error instanceof Error
        ? error.message
        : "Could not publish Studio deliverable.";
    return NextResponse.json({ error: message, status: postRequestStarted ? "uncertain" : undefined }, { status: 500 });
  }
}

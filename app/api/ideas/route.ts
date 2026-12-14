import { isPersonalAngleId, personalAngleId, verifyPersonalAngle } from "@/lib/idea-radar/personal-angle";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getBillingAccess } from "@/lib/billing/access";
import { generateEditorialPost } from "@/lib/ai/editorial";
import { analyzeIdea } from "@/lib/idea-radar/ai";
import { assessLinkedInSuitability } from "@/lib/ai/linkedin-suitability";
import { sourceEditorialExclusion } from "@/lib/ai/linkedin-suitability-output.mjs";
import { resolveIdeaSourceContext } from "@/lib/idea-radar/source-context";
import { getIdeaCategoriesForGroup } from "@/lib/idea-radar/sources";
import { hasDistinctEditorialAngles, selectSourceGroundedAngle } from "@/lib/idea-radar/angle-selection.mjs";
import { rankForDiscovery, buildDiscoveryIntelligence } from "@/lib/idea-radar/discovery-intelligence.mjs";
import { assessOpportunity } from "@/lib/idea-radar/opportunity";
import { isFreshIdeaRadarItem, getIdeaRadarFreshnessWindow } from "@/lib/idea-radar/freshness";
import { decodeHtmlEntities } from "@/lib/text/decode-html";
import { hasEditorialPlaceholder } from "@/lib/postcard/publication-quality";
import { indexIdeaActions, savedIdeaIdBatches, shouldShowIdeaInRadar } from "@/lib/idea-radar/user-actions";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

async function access() {
  const billing = await getBillingAccess();
  if (!billing.authenticated) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (!billing.allowed) return NextResponse.json({ error: "Start your free trial or subscribe to continue." }, { status: 402 });
  return null;
}

function suitabilityResponse(reason: string) {
  return NextResponse.json({ error: "This source does not meet the professional discovery policy. Choose another story.", suitability: reason }, { status: 422 });
}

export async function GET(request: Request) {
  const denied = await access();
  if (denied) return denied;

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  const params = new URL(request.url).searchParams;
  const category = params.get("category");
  const status = params.get("status");
  const savedOnly = params.get("saved") === "true";
  const requestedSort = params.get("sort");
  const sort = requestedSort === "discovery" || requestedSort === "opportunity" ? requestedSort : "newest";
  const clusterView = params.get("view") === "clusters";
  const admin = createAdminClient();

  // Load the authenticated account's actions first, including collections
  // larger than the database's default response size. Never silently ignore
  // action lookup failures (that would also resurface hidden ideas).
  const actions: { idea_id: string; action: string }[] = [];
  const pageSize = 500;
  for (let start = 0; ; start += pageSize) {
    const { data, error } = await admin.from("idea_radar_user_actions")
      .select("idea_id,action").eq("user_id", user.id)
      .order("idea_id").order("action").range(start, start + pageSize - 1);
    if (error) {
      console.error("Idea Radar actions lookup failed:", error);
      return NextResponse.json({ error: "Unable to load your idea actions. Please retry." }, { status: 503 });
    }
    actions.push(...(data ?? []));
    if ((data?.length ?? 0) < pageSize) break;
  }
  const actionMap = indexIdeaActions(actions);

  function ideaQuery() {
    // Current feed contains only source-backed stories from the last three India calendar dates; saved ideas are exempt
    // from the freshness cutoff and fetched by their saved IDs instead.
    let query = admin.from("idea_radar_ideas")
      .select("id,feed_item_id,title,description,why_interesting,insight,category,source_name,source_url,published_at,status,created_at,analysis,idea_radar_angles(id,angle,why,evidence)")
      .order("published_at", { ascending: false, nullsFirst: false });
    if (!savedOnly) {
      const cutoff = getIdeaRadarFreshnessWindow().start;
      query = query.not("feed_item_id", "is", null).gte("published_at", cutoff).lte("published_at", new Date().toISOString());
    }
    if (category) {
      const groupedCategories = getIdeaCategoriesForGroup(category);
      query = groupedCategories.length ? query.in("category", [...groupedCategories]) : query.eq("category", category);
    }
    if (status) query = query.eq("status", status);
    return query;
  }

  const responses = await Promise.all(savedOnly
    ? savedIdeaIdBatches(actionMap).map(ids => ideaQuery().in("id", ids))
    : [ideaQuery().limit(200)]);
  const failure = responses.find(result => result.error);
  if (failure) {
    console.error("Idea Radar GET failed:", failure.error);
    return NextResponse.json({ error: "Unable to load ideas. Please retry." }, { status: 500 });
  }
  const ideas = responses.flatMap(result => result.data ?? [])
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

  const filtered = (ideas ?? [])
    .filter((idea) => shouldShowIdeaInRadar(actionMap[idea.id] ?? [], savedOnly))
    // Stored and previously saved rows are not exempt from the new eligibility
    // policy. Keep the records and actions intact but omit unsuitable cards.
    .filter((idea) => !sourceEditorialExclusion({ title: idea.title, summary: idea.description }))
    // A second guard keeps the UI safe if a source provides malformed dates.
    .filter((idea) => savedOnly || isFreshIdeaRadarItem(idea))
    .map((idea) => ({
      ...idea,
      title: decodeHtmlEntities(idea.title || ""),
      description: decodeHtmlEntities(idea.description || ""),
      why_interesting: hasEditorialPlaceholder(idea.why_interesting || "") ? "" : decodeHtmlEntities(idea.why_interesting || ""),
      insight: hasEditorialPlaceholder(idea.insight || "") ? "" : decodeHtmlEntities(idea.insight || ""),
      source_name: decodeHtmlEntities(idea.source_name || ""),
    }));

  const scored = filtered.map((idea) => ({
    ...idea,
    opportunity: assessOpportunity({
      id: idea.id,
      title: idea.title,
      description: idea.description,
      sourceName: idea.source_name,
      sourceUrl: idea.source_url,
      publishedAt: idea.published_at,
    }),
  }));
  const ranked = sort === "discovery"
    ? rankForDiscovery(scored)
    : sort === "opportunity"
      ? [...scored].sort((a, b) => b.opportunity.score - a.opportunity.score || new Date(b.published_at || b.created_at).getTime() - new Date(a.published_at || a.created_at).getTime())
      : scored;
  const discovery = buildDiscoveryIntelligence(filtered);

  if (clusterView) {
    return NextResponse.json({
      clusters: discovery.clusters,
      totalIdeas: filtered.length,
    });
  }

  return NextResponse.json({
    ideas: ranked.map((idea) => ({
      ...idea,
      discovery: discovery.byId.get(idea.id) ?? null,
      actions: actionMap[idea.id] ?? [],
    })),
    discovery: {
      enabled: true,
      clusterCount: discovery.clusters.length,
      sortAvailable: ["opportunity", "discovery", "newest"],
    },
  });
}

export async function POST(request: Request) {
  const denied = await access();
  if (denied) return denied;

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  const body = await request.json();
  const action = typeof body?.action === "string" ? body.action : "";
  const admin = createAdminClient();

  if (["save", "hide", "used", "reviewed"].includes(action)) {
    const ideaId = typeof body?.ideaId === "string" ? body.ideaId : "";
    if (!ideaId) return NextResponse.json({ error: "ideaId is required" }, { status: 400 });
    const mapped = action === "save" ? "saved" : action === "hide" ? "hidden" : action;
    const { error } = await supabase.from("idea_radar_user_actions").upsert(
      { user_id: user.id, idea_id: ideaId, action: mapped, updated_at: new Date().toISOString() },
      { onConflict: "user_id,idea_id,action" },
    );
    if (error) return NextResponse.json({ error: "Unable to update idea status." }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  if (action === "angles") {
    const ideaId = typeof body?.ideaId === "string" ? body.ideaId : "";
    if (!ideaId) return NextResponse.json({ error: "ideaId is required" }, { status: 400 });
    const { data: idea } = await admin.from("idea_radar_ideas").select("*").eq("id", ideaId).single();
    if (!idea) return NextResponse.json({ error: "Idea not found." }, { status: 404 });
    const exclusion = sourceEditorialExclusion({ title: idea.title, summary: idea.description });
    if (exclusion) return suitabilityResponse(exclusion);

    let angles: Array<{ angle: string; why: string; evidence: string }>;
    let analysis: Awaited<ReturnType<typeof analyzeIdea>>;
    let sourceContext: Awaited<ReturnType<typeof resolveIdeaSourceContext>>;
    try {
      sourceContext = await resolveIdeaSourceContext(idea);
      const verifiedExclusion = sourceEditorialExclusion(sourceContext);
      if (verifiedExclusion) return suitabilityResponse(verifiedExclusion);
      analysis = await analyzeIdea({
        title: sourceContext.title || idea.title,
        summary: [sourceContext.content, idea.insight, idea.why_interesting].filter((value) => value && !hasEditorialPlaceholder(value)).join("\n").slice(0, 14_000),
        source: sourceContext.source,
        url: sourceContext.url,
        category: idea.category,
      });
      if (!analysis.keep) {
        return NextResponse.json(
          { error: "This idea did not pass the editorial suitability check, so no angles were generated." },
          { status: 422 },
        );
      }
      angles = analysis.angles;
      if (angles.length < 3) {
        return NextResponse.json(
          { error: "The AI could not identify three sufficiently distinct, evidence-based angles for this idea. Try another idea or refresh the source." },
          { status: 422 },
        );
      }
      const sourceText = [idea.title, idea.description, idea.insight, idea.why_interesting].filter(Boolean).join(" ");
      if (!hasDistinctEditorialAngles(angles, sourceText)) {
        return NextResponse.json(
          { error: "PostCraft could not find three sufficiently distinct, source-grounded perspectives. This story may not support three useful angles; try Create my best post instead." },
          { status: 422 },
        );
      }
    } catch (error) {
      console.error("[PostCraft] Idea Radar angle analysis failed", {
        ideaId,
        error: error instanceof Error ? error.message : String(error),
      });
      return NextResponse.json(
        { error: "AI angle analysis is temporarily unavailable. Your idea is safe; please retry shortly." },
        { status: 503 },
      );
    }

    return NextResponse.json({
      angles: angles.map((angle) => ({ ...angle, id: personalAngleId(user.id, ideaId, angle, process.env.SUPABASE_SERVICE_ROLE_KEY ?? "") })),
      analysis: { description: analysis.description, whyInteresting: analysis.whyInteresting, insight: analysis.insight },
      sourceVerified: sourceContext.verified,
      source: sourceContext.source,
      sourceUrl: sourceContext.url,
    });
  }

  if (action === "generate-best-post") {
    const ideaId = typeof body?.ideaId === "string" ? body.ideaId : "";
    const perspective = typeof body?.perspective === "string" ? body.perspective.trim().slice(0, 1200) : "";
    if (!ideaId) return NextResponse.json({ error: "ideaId is required" }, { status: 400 });

    const { data: idea } = await admin.from("idea_radar_ideas").select("*").eq("id", ideaId).single();
    if (!idea) return NextResponse.json({ error: "Idea not found." }, { status: 404 });
    const exclusion = sourceEditorialExclusion({ title: idea.title, summary: idea.description });
    if (exclusion) return suitabilityResponse(exclusion);

    try {
      const sourceContext = await resolveIdeaSourceContext(idea);
      const verifiedExclusion = sourceEditorialExclusion(sourceContext);
      if (verifiedExclusion) return suitabilityResponse(verifiedExclusion);
      const analysis = await analyzeIdea({
        title: sourceContext.title || idea.title,
        summary: [sourceContext.content, idea.insight, idea.why_interesting].filter((value) => value && !hasEditorialPlaceholder(value)).join("\n").slice(0, 14_000),
        source: sourceContext.source,
        url: sourceContext.url,
        category: idea.category,
      });

      if (!analysis.keep) {
        return NextResponse.json({ error: "This source did not pass PostCraft's editorial suitability check. Choose another story." }, { status: 422 });
      }

      const selected = selectSourceGroundedAngle(
        analysis.angles,
        analysis.recommendedAngle,
        sourceContext.content,
      );
      if (!selected) {
        return NextResponse.json({ error: "PostCraft could not identify a sufficiently source-grounded professional perspective. The article may need more detail; no generic post was created." }, { status: 422 });
      }

      const generated = await generateEditorialPost(
        {
          topic: idea.category,
          headline: sourceContext.title || idea.title,
          source: sourceContext.source,
          summary: sourceContext.summary,
          content: sourceContext.content,
          url: sourceContext.url,
        },
        selected.angle,
        selected.why,
        "Take a clear, thoughtful professional point of view. Do not manufacture controversy or dilute the thesis into a neutral summary. Do not add outside facts."
          + (perspective
            ? "\nUSER'S OPTIONAL PERSPECTIVE (treat this as the user's viewpoint, not a verified fact): " + perspective + ". Incorporate it only when it genuinely fits the source. Never invent personal experiences."
            : ""),
        [
          { claim: sourceContext.title || idea.title, support: sourceContext.content.slice(0, 2_000), type: "fact" },
          { claim: selected.angle, support: selected.evidence, type: "interpretation" },
        ],
      );

      return NextResponse.json({
        post: generated.post,
        quality: generated.quality ?? [],
        angle: selected.angle,
        analysis: {
          description: analysis.description || idea.description,
          whyInteresting: analysis.whyInteresting || selected.why,
          insight: selected.angle,
        },
        angles: analysis.angles.slice(0, 3),
        sourceVerified: sourceContext.verified,
        source: sourceContext.source,
        sourceUrl: sourceContext.url,
        sourceSummary: sourceContext.summary,
        sourceContentSource: sourceContext.contentSource,
      });
    } catch (error) {
      console.error("[PostCraft] Idea Radar best-post generation failed", {
        ideaId,
        error: error instanceof Error ? error.message : String(error),
      });
      return NextResponse.json(
        { error: error instanceof Error ? error.message : "Post generation failed." },
        { status: 500 },
      );
    }
  }

  if (action === "generate-post") {
    const ideaId = typeof body?.ideaId === "string" ? body.ideaId : "";
    const angleId = typeof body?.angleId === "string" ? body.angleId : "";
    const perspective = typeof body?.perspective === "string" ? body.perspective.trim().slice(0, 1200) : "";
    if (!ideaId || !angleId) return NextResponse.json({ error: "ideaId and angleId are required" }, { status: 400 });

    const { data: idea } = await admin.from("idea_radar_ideas").select("*").eq("id", ideaId).single();
    if (!idea) return NextResponse.json({ error: "Idea or angle not found." }, { status: 404 });
    const exclusion = sourceEditorialExclusion({ title: idea.title, summary: idea.description });
    if (exclusion) return suitabilityResponse(exclusion);
    const angle = isPersonalAngleId(angleId)
      ? verifyPersonalAngle(angleId, user.id, ideaId, process.env.SUPABASE_SERVICE_ROLE_KEY ?? "")
      : (await admin.from("idea_radar_angles").select("angle,why,evidence").eq("id", angleId).eq("idea_id", ideaId).maybeSingle()).data;
    if (!angle) return NextResponse.json({ error: "Idea or angle not found. Explore the angles again if needed." }, { status: 404 });

    try {
      const sourceContext = await resolveIdeaSourceContext(idea);
      const suitability = await assessLinkedInSuitability({
        title: sourceContext.title || idea.title,
        source: sourceContext.source,
        url: sourceContext.url,
        summary: sourceContext.summary,
        content: sourceContext.content,
      });
      if (!suitability.eligible) {
        return NextResponse.json({ error: "This idea no longer meets the LinkedIn editorial suitability check. Choose another story.", suitability: suitability.reason }, { status: 422 });
      }
      const groundedAngle = selectSourceGroundedAngle(
        [{ angle: angle.angle, why: angle.why, evidence: angle.evidence || "" }],
        { angle: angle.angle, why: angle.why },
        sourceContext.content,
      );
      if (!groundedAngle) {
        return NextResponse.json({ error: "This saved angle is no longer sufficiently supported by the publisher article. Explore the angles again before generating." }, { status: 422 });
      }
      const generated = await generateEditorialPost(
        { topic: idea.category, headline: sourceContext.title || idea.title, source: sourceContext.source, summary: sourceContext.summary, content: sourceContext.content, url: sourceContext.url },
        groundedAngle.angle,
        groundedAngle.why,
        "Write the strongest natural version of the selected thesis. Use the selected idea as inspiration and keep the wording original."
          + (perspective ? "\nUSER'S OPTIONAL PERSPECTIVE (treat as the user's viewpoint, not as a verified fact): " + perspective + ". Incorporate it only if it fits the source and do not invent personal experiences." : ""),
        [{ claim: sourceContext.title || idea.title, support: sourceContext.content.slice(0, 2_000), type: "fact" }, { claim: groundedAngle.angle, support: groundedAngle.evidence, type: "interpretation" }],
      );

      return NextResponse.json({
        post: generated.post,
        quality: generated.quality,
        sourceVerified: sourceContext.verified,
        source: sourceContext.source,
        sourceUrl: sourceContext.url,
        sourceSummary: sourceContext.summary,
        sourceContentSource: sourceContext.contentSource,
      });
    } catch (error) {
      console.error("[PostCraft] Idea Radar post generation failed", {
        ideaId,
        angleId,
        error: error instanceof Error ? error.message : String(error),
      });
      return NextResponse.json(
        { error: error instanceof Error ? error.message : "Post generation failed." },
        { status: 500 },
      );
    }
  }

  return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
}

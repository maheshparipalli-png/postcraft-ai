import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getBillingAccess } from "@/lib/billing/access";
import { generateEditorialPost } from "@/lib/ai/editorial";
import { analyzeIdea } from "@/lib/idea-radar/ai";
import { rankForDiscovery, buildDiscoveryIntelligence } from "@/lib/idea-radar/discovery-intelligence.mjs";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

async function access() {
  const billing = await getBillingAccess();
  if (!billing.authenticated) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (!billing.allowed) return NextResponse.json({ error: "Start your free trial or subscribe to continue." }, { status: 402 });
  return null;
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
  const discoverySort = params.get("sort") === "discovery";
  const clusterView = params.get("view") === "clusters";
  const admin = createAdminClient();

  // Idea Radar is intentionally evergreen-only. Current news belongs in Discover.
  let query = admin.from("idea_radar_ideas")
    .select("id,title,description,why_interesting,insight,category,source_name,source_url,published_at,status,created_at,analysis,idea_radar_angles(id,angle,why,evidence)")
    .contains("analysis", { content_type: "evergreen" })
    .order("created_at", { ascending: false })
    .limit(200);

  if (category) query = query.eq("category", category);
  if (status) query = query.eq("status", status);

  const { data: ideas, error } = await query;
  if (error) {
    console.error("Idea Radar GET failed:", error);
    return NextResponse.json({ error: "Unable to load ideas. Apply the Idea Radar database migration first." }, { status: 500 });
  }

  const { data: actions } = await admin
    .from("idea_radar_user_actions")
    .select("idea_id,action")
    .eq("user_id", user.id);

  const actionMap: Record<string, string[]> = {};
  for (const action of actions ?? []) {
    actionMap[action.idea_id] ??= [];
    actionMap[action.idea_id].push(action.action);
  }

  const filtered = (ideas ?? [])
    .filter((idea) => !actionMap[idea.id]?.includes("hidden"))
    .filter((idea) => !savedOnly || actionMap[idea.id]?.includes("saved"));

  const ranked = discoverySort ? rankForDiscovery(filtered) : filtered;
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
      sortAvailable: "discovery",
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
    const mapped = action === "save" ? "saved" : action;
    const { error } = await admin.from("idea_radar_user_actions").upsert(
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

    let angles: Array<{ angle: string; why: string; evidence: string }>;
    try {
      const analysis = await analyzeIdea({
        title: idea.title,
        summary: [idea.description, idea.insight, idea.why_interesting].filter(Boolean).join("\n"),
        source: idea.source_name,
        url: idea.source_url,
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
      const uniqueAngles = new Set(angles.map((item) => item.angle.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()));
      if (uniqueAngles.size < 3 || angles.some((item) => !item.evidence.trim())) {
        return NextResponse.json(
          { error: "The generated angles were repetitive or lacked supporting evidence. Please try again." },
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

    const { error: deleteError } = await admin.from("idea_radar_angles").delete().eq("idea_id", ideaId);
    if (deleteError) {
      console.error("Idea Radar previous angles could not be cleared", deleteError);
      return NextResponse.json({ error: "Unable to update idea angles. Please retry." }, { status: 500 });
    }
    if (angles.length) {
      const { error: insertError } = await admin.from("idea_radar_angles").insert(
        angles.map((a) => ({ idea_id: ideaId, angle: a.angle, why: a.why, evidence: a.evidence })),
      );
      if (insertError) {
        console.error("Idea Radar generated angles could not be saved", insertError);
        return NextResponse.json({ error: "The angles were generated but could not be saved. Please retry." }, { status: 500 });
      }
    }
    return NextResponse.json({ angles });
  }

  if (action === "generate-post") {
    const ideaId = typeof body?.ideaId === "string" ? body.ideaId : "";
    const angleId = typeof body?.angleId === "string" ? body.angleId : "";
    if (!ideaId || !angleId) return NextResponse.json({ error: "ideaId and angleId are required" }, { status: 400 });

    const [{ data: idea }, { data: angle }] = await Promise.all([
      admin.from("idea_radar_ideas").select("*").eq("id", ideaId).single(),
      admin.from("idea_radar_angles").select("*").eq("id", angleId).single(),
    ]);
    if (!idea || !angle || angle.idea_id !== idea.id) return NextResponse.json({ error: "Idea or angle not found." }, { status: 404 });

    try {
      const generated = await generateEditorialPost(
        { topic: idea.category, headline: idea.title, source: idea.source_name, summary: idea.description + "\n" + idea.insight, url: idea.source_url },
        angle.angle,
        angle.why,
        "Write the strongest natural version of the selected thesis. Use the selected idea as inspiration and keep the wording original.",
        [{ claim: idea.title, support: idea.description, type: "fact" }, { claim: idea.insight, support: idea.why_interesting, type: "interpretation" }],
      );

      await admin.from("idea_radar_ideas").update({ status: "post_generated", updated_at: new Date().toISOString() }).eq("id", idea.id);
      return NextResponse.json({ post: generated.post, quality: generated.quality });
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
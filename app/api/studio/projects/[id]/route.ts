import { NextResponse } from "next/server";
import { getBillingAccess } from "@/lib/billing/access";
import { createClient } from "@/lib/supabase/server";
import { STUDIO_PROJECT_STATUSES, type StudioProjectStatus } from "@/lib/studio/projects-domain";
import { getStudioProjectDetail } from "@/lib/studio/studio-store";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const access = await getBillingAccess();
  if (!access.authenticated || !access.user) {
    return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
  }
  if (!access.allowed) {
    return NextResponse.json({ error: "Start your free trial or subscribe to continue." }, { status: 402 });
  }

  const { id } = await context.params;
  try {
    const supabase = await createClient();
    const result = await getStudioProjectDetail(supabase, access.user.id, id);
    if (result.migrationPending) {
      return NextResponse.json({ error: "Studio foundation migration is pending." }, { status: 503 });
    }
    if (!result.project) {
      return NextResponse.json({ error: "Project not found." }, { status: 404 });
    }
    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not load Studio project." },
      { status: 500 },
    );
  }
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const access = await getBillingAccess();
  if (!access.authenticated || !access.user) {
    return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
  }
  if (!access.allowed) {
    return NextResponse.json({ error: "Start your free trial or subscribe to continue." }, { status: 402 });
  }

  const { id } = await context.params;
  try {
    const body = await request.json() as Record<string, unknown>;
    const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (typeof body?.title === "string" && body.title.trim()) {
      updates.title = body.title.trim().slice(0, 240);
    }
    if (typeof body?.topic === "string") {
      updates.topic = body.topic.trim().slice(0, 500);
    }
    if (typeof body?.summary === "string") {
      updates.summary = body.summary.trim().slice(0, 8000);
    }
    if (typeof body?.status === "string") {
      if (!STUDIO_PROJECT_STATUSES.includes(body.status as StudioProjectStatus)) {
        return NextResponse.json({ error: "Invalid project status." }, { status: 400 });
      }
      updates.status = body.status;
    }

    const supabase = await createClient();
    const { data, error } = await supabase
      .from("content_projects")
      .update(updates)
      .eq("id", id)
      .eq("user_id", access.user.id)
      .select("id,title,topic,source_kind,source_idea_id,status,summary,created_at,updated_at")
      .maybeSingle();

    if (error) throw error;
    if (!data) return NextResponse.json({ error: "Project not found." }, { status: 404 });
    return NextResponse.json({ project: data });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not update project." },
      { status: 400 },
    );
  }
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const access = await getBillingAccess();
  if (!access.authenticated || !access.user) {
    return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
  }
  if (!access.allowed) {
    return NextResponse.json({ error: "Start your free trial or subscribe to continue." }, { status: 402 });
  }

  const { id } = await context.params;
  try {
    const supabase = await createClient();
    const { error } = await supabase
      .from("content_projects")
      .delete()
      .eq("id", id)
      .eq("user_id", access.user.id);
    if (error) throw error;
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not delete project." },
      { status: 500 },
    );
  }
}

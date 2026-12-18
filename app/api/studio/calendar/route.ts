import { NextRequest, NextResponse } from "next/server";
import { getBillingAccess } from "@/lib/billing/access";
import { createClient } from "@/lib/supabase/server";
import { isMissingRelationError } from "@/lib/ai/usage";
import { normalizeCalendarInput } from "@/lib/studio/publish/domain";

export const dynamic = "force-dynamic";

const CALENDAR_SELECT =
  "id, user_id, project_id, deliverable_id, title, format, scheduled_date, scheduled_time, timezone, status, notes, created_at, updated_at";

export async function GET() {
  const access = await getBillingAccess();
  if (!access.authenticated || !access.user) {
    return NextResponse.json({ error: "Please sign in to view the content calendar." }, { status: 401 });
  }
  if (!access.allowed) {
    return NextResponse.json({ error: "Start your free trial or subscribe to continue." }, { status: 402 });
  }

  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("studio_calendar_items")
      .select(CALENDAR_SELECT)
      .eq("user_id", access.user.id)
      .order("scheduled_date", { ascending: true })
      .order("scheduled_time", { ascending: true });

    if (error) {
      if (isMissingRelationError(error)) {
        return NextResponse.json({ items: [], migrationPending: true });
      }
      throw error;
    }

    return NextResponse.json({ items: data ?? [], migrationPending: false });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not load Studio calendar." },
      { status: 500 },
    );
  }
}

export async function POST(request: NextRequest) {
  const access = await getBillingAccess();
  if (!access.authenticated || !access.user) {
    return NextResponse.json({ error: "Please sign in to schedule items." }, { status: 401 });
  }
  if (!access.allowed) {
    return NextResponse.json({ error: "Start your free trial or subscribe to continue." }, { status: 402 });
  }

  try {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const normalized = normalizeCalendarInput(body);
    const supabase = await createClient();

    const { data, error } = await supabase
      .from("studio_calendar_items")
      .insert({
        user_id: access.user.id,
        project_id: normalized.projectId,
        deliverable_id: normalized.deliverableId,
        title: normalized.title,
        format: normalized.format,
        scheduled_date: normalized.scheduledDate,
        scheduled_time: normalized.scheduledTime,
        timezone: normalized.timezone,
        status: normalized.status,
        notes: normalized.notes,
      })
      .select(CALENDAR_SELECT)
      .single();

    if (error) {
      if (isMissingRelationError(error)) {
        return NextResponse.json(
          { error: "Stage 6 calendar migration (20261218160000_publishing_and_engagement.sql) has not been applied yet." },
          { status: 503 },
        );
      }
      throw error;
    }

    return NextResponse.json({ item: data }, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not create calendar item." },
      { status: 400 },
    );
  }
}

export async function PATCH(request: NextRequest) {
  const access = await getBillingAccess();
  if (!access.authenticated || !access.user) {
    return NextResponse.json({ error: "Please sign in to update calendar items." }, { status: 401 });
  }
  if (!access.allowed) {
    return NextResponse.json({ error: "Start your free trial or subscribe to continue." }, { status: 402 });
  }

  try {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const id = typeof body.id === "string" ? body.id.trim() : "";
    if (!id) {
      return NextResponse.json({ error: "Calendar item id is required." }, { status: 400 });
    }

    const supabase = await createClient();
    const { data: existing, error: fetchError } = await supabase
      .from("studio_calendar_items")
      .select(CALENDAR_SELECT)
      .eq("id", id)
      .eq("user_id", access.user.id)
      .maybeSingle();

    if (fetchError) {
      if (isMissingRelationError(fetchError)) {
        return NextResponse.json(
          { error: "Stage 6 calendar migration has not been applied yet." },
          { status: 503 },
        );
      }
      throw fetchError;
    }
    if (!existing) {
      return NextResponse.json({ error: "Calendar item not found." }, { status: 404 });
    }

    const merged = normalizeCalendarInput({
      projectId: body.projectId !== undefined ? body.projectId : existing.project_id,
      deliverableId: body.deliverableId !== undefined ? body.deliverableId : existing.deliverable_id,
      title: body.title !== undefined ? body.title : existing.title,
      format: body.format !== undefined ? body.format : existing.format,
      scheduledDate: body.scheduledDate !== undefined ? body.scheduledDate : existing.scheduled_date,
      scheduledTime: body.scheduledTime !== undefined ? body.scheduledTime : existing.scheduled_time,
      timezone: body.timezone !== undefined ? body.timezone : existing.timezone,
      status: body.status !== undefined ? body.status : existing.status,
      notes: body.notes !== undefined ? body.notes : existing.notes,
    });

    const { data, error } = await supabase
      .from("studio_calendar_items")
      .update({
        project_id: merged.projectId,
        deliverable_id: merged.deliverableId,
        title: merged.title,
        format: merged.format,
        scheduled_date: merged.scheduledDate,
        scheduled_time: merged.scheduledTime,
        timezone: merged.timezone,
        status: merged.status,
        notes: merged.notes,
        updated_at: new Date().toISOString(),
      })
      .eq("id", id)
      .eq("user_id", access.user.id)
      .select(CALENDAR_SELECT)
      .single();

    if (error) throw error;
    return NextResponse.json({ item: data });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not update calendar item." },
      { status: 400 },
    );
  }
}

export async function DELETE(request: NextRequest) {
  const access = await getBillingAccess();
  if (!access.authenticated || !access.user) {
    return NextResponse.json({ error: "Please sign in to delete calendar items." }, { status: 401 });
  }
  if (!access.allowed) {
    return NextResponse.json({ error: "Start your free trial or subscribe to continue." }, { status: 402 });
  }

  try {
    const idFromQuery = request.nextUrl.searchParams.get("id")?.trim() ?? "";
    const id =
      idFromQuery ||
      (await request.json().then((b) => (typeof b?.id === "string" ? b.id.trim() : "")).catch(() => ""));
    if (!id) {
      return NextResponse.json({ error: "Calendar item id is required." }, { status: 400 });
    }

    const supabase = await createClient();
    const { error } = await supabase
      .from("studio_calendar_items")
      .delete()
      .eq("id", id)
      .eq("user_id", access.user.id);

    if (error) {
      if (isMissingRelationError(error)) {
        return NextResponse.json({ ok: true, migrationPending: true });
      }
      throw error;
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not delete calendar item." },
      { status: 500 },
    );
  }
}

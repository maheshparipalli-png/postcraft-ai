import { NextResponse } from "next/server";
import { getBillingAccess } from "@/lib/billing/access";
import { createClient } from "@/lib/supabase/server";
import { listDeliverablesWithHistory, updateDeliverableWithRevision } from "@/lib/studio/creation/store";

export const dynamic = "force-dynamic";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string; deliverableId: string }> },
) {
  const access = await getBillingAccess();
  if (!access.authenticated || !access.user) {
    return NextResponse.json({ error: "Please sign in to save revisions." }, { status: 401 });
  }
  if (!access.allowed) {
    return NextResponse.json({ error: "Start your free trial or subscribe to continue." }, { status: 402 });
  }

  const { id, deliverableId } = await context.params;
  try {
    const body = (await request.json()) as {
      payload?: unknown;
      title?: unknown;
      status?: unknown;
      restoreRevisionId?: unknown;
    };

    const status =
      body?.status === "draft" || body?.status === "approved"
        ? body.status
        : undefined;

    const supabase = await createClient();
    await updateDeliverableWithRevision({
      supabase,
      userId: access.user.id,
      projectId: id,
      deliverableId,
      payload: body?.payload,
      title: typeof body?.title === "string" ? body.title : undefined,
      status,
      restoreRevisionId: typeof body?.restoreRevisionId === "string" ? body.restoreRevisionId : undefined,
    });

    const deliverables = await listDeliverablesWithHistory(supabase, access.user.id, id);
    return NextResponse.json({ deliverables });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not update deliverable.";
    return NextResponse.json({ error: message }, { status: /not found/i.test(message) ? 404 : 400 });
  }
}

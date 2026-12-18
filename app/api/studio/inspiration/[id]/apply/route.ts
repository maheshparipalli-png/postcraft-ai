import { NextResponse } from "next/server";
import { getBillingAccess } from "@/lib/billing/access";
import { createClient } from "@/lib/supabase/server";
import { applyInspirationToStudioProject } from "@/lib/studio/inspiration/store";

export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const access = await getBillingAccess();
  if (!access.authenticated || !access.user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }
  if (!access.allowed) {
    return NextResponse.json({ error: "Start your free trial or subscribe to continue." }, { status: 402 });
  }

  const { id } = await context.params;
  try {
    const body = (await request.json()) as { topic?: unknown; notes?: unknown };
    const supabase = await createClient();
    const project = await applyInspirationToStudioProject({
      supabase,
      userId: access.user.id,
      itemId: id,
      userTopic: typeof body?.topic === "string" ? body.topic : "",
      userNotes: typeof body?.notes === "string" ? body.notes : "",
    });
    return NextResponse.json({ project }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not apply inspiration pattern.";
    return NextResponse.json({ error: message }, { status: /not found/i.test(message) ? 404 : 400 });
  }
}

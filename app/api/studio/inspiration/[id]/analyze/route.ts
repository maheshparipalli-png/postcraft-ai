import { NextResponse } from "next/server";
import { getBillingAccess } from "@/lib/billing/access";
import { createClient } from "@/lib/supabase/server";
import { analyzeInspirationItem } from "@/lib/studio/inspiration/store";

export const dynamic = "force-dynamic";
export const maxDuration = 90;

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  const access = await getBillingAccess();
  if (!access.authenticated || !access.user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }
  if (!access.allowed) {
    return NextResponse.json({ error: "Start your free trial or subscribe to continue." }, { status: 402 });
  }

  const { id } = await context.params;
  try {
    const supabase = await createClient();
    const item = await analyzeInspirationItem(supabase, access.user.id, id);
    return NextResponse.json({ item });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not analyze inspiration item.";
    return NextResponse.json({ error: message }, { status: /not found/i.test(message) ? 404 : 502 });
  }
}

import { NextResponse } from "next/server";
import { getBillingAccess } from "@/lib/billing/access";
import { createClient } from "@/lib/supabase/server";
import { normalizeBrandProfileInput } from "@/lib/studio/projects-domain";
import { getBrandProfile, upsertBrandProfile } from "@/lib/studio/studio-store";

export const dynamic = "force-dynamic";

export async function GET() {
  const access = await getBillingAccess();
  if (!access.authenticated || !access.user) {
    return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
  }
  if (!access.allowed) {
    return NextResponse.json({ error: "Start your free trial or subscribe to continue." }, { status: 402 });
  }

  try {
    const supabase = await createClient();
    const result = await getBrandProfile(supabase, access.user.id);
    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not load Brand & Voice profile." },
      { status: 500 },
    );
  }
}

export async function PUT(request: Request) {
  const access = await getBillingAccess();
  if (!access.authenticated || !access.user) {
    return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
  }
  if (!access.allowed) {
    return NextResponse.json({ error: "Start your free trial or subscribe to continue." }, { status: 402 });
  }

  try {
    const body = await request.json();
    const input = normalizeBrandProfileInput(body);
    const supabase = await createClient();
    const profile = await upsertBrandProfile(supabase, access.user.id, input);
    return NextResponse.json({ profile });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not save Brand & Voice profile.";
    const status = /migration/i.test(message) ? 503 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}

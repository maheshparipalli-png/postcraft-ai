import { NextResponse } from "next/server";
import { getBillingAccess } from "@/lib/billing/access";
import { createClient } from "@/lib/supabase/server";
import { createStudioProject, listStudioProjects } from "@/lib/studio/studio-store";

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
    const result = await listStudioProjects(supabase, access.user.id);
    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not load Studio projects." },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  const access = await getBillingAccess();
  if (!access.authenticated || !access.user) {
    return NextResponse.json({ error: "Please sign in to create a project." }, { status: 401 });
  }
  if (!access.allowed) {
    return NextResponse.json({ error: "Start your free trial or subscribe to continue." }, { status: 402 });
  }

  try {
    const body = await request.json();
    const supabase = await createClient();
    const project = await createStudioProject(supabase, access.user.id, body);
    return NextResponse.json({ project }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not create Studio project.";
    const status = /migration/i.test(message) ? 503 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}

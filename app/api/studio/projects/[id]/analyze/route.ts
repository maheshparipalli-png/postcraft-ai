import { NextResponse } from "next/server";
import { getBillingAccess } from "@/lib/billing/access";
import { httpStatusForAIError, userFacingAIError } from "@/lib/ai/errors";
import { createClient } from "@/lib/supabase/server";
import { analyzeStudioProject, approveStudioStrategy } from "@/lib/studio/intelligence/analyze-project";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const access = await getBillingAccess();
  if (!access.authenticated || !access.user) {
    return NextResponse.json({ error: "Please sign in to run Content Intelligence." }, { status: 401 });
  }
  if (!access.allowed) {
    return NextResponse.json({ error: "Start your free trial or subscribe to continue." }, { status: 402 });
  }

  const { id } = await context.params;
  try {
    const body = await request.json().catch(() => ({})) as { verifySources?: unknown };
    const supabase = await createClient();
    const result = await analyzeStudioProject({
      supabase,
      userId: access.user.id,
      projectId: id,
      verifySources: body?.verifySources !== false,
    });
    return NextResponse.json(result);
  } catch (error) {
    const status = /not found/i.test(error instanceof Error ? error.message : "")
      ? 404
      : httpStatusForAIError(error);
    return NextResponse.json({ error: userFacingAIError(error) }, { status });
  }
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const access = await getBillingAccess();
  if (!access.authenticated || !access.user) {
    return NextResponse.json({ error: "Please sign in to approve strategy." }, { status: 401 });
  }
  if (!access.allowed) {
    return NextResponse.json({ error: "Start your free trial or subscribe to continue." }, { status: 402 });
  }

  const { id } = await context.params;
  try {
    const body = await request.json() as {
      selectedAngle?: unknown;
      recommendedFormats?: unknown;
      userPerspective?: unknown;
    };
    const supabase = await createClient();
    const result = await approveStudioStrategy({
      supabase,
      userId: access.user.id,
      projectId: id,
      selectedAngle: typeof body?.selectedAngle === "string" ? body.selectedAngle : "",
      recommendedFormats: Array.isArray(body?.recommendedFormats) ? body.recommendedFormats.map(String) : [],
      userPerspective: typeof body?.userPerspective === "string" ? body.userPerspective : undefined,
    });
    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not approve project strategy." },
      { status: 400 },
    );
  }
}

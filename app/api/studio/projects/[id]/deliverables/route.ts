import { NextResponse } from "next/server";
import { getBillingAccess } from "@/lib/billing/access";
import { httpStatusForAIError, userFacingAIError } from "@/lib/ai/errors";
import { createClient } from "@/lib/supabase/server";
import { isValidDeliverableFormat } from "@/lib/studio/creation/domain";
import { generateDeliverableForProject, listDeliverablesWithHistory } from "@/lib/studio/creation/store";
import type { StudioDeliverableFormat } from "@/lib/studio/projects-domain";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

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
    const deliverables = await listDeliverablesWithHistory(supabase, access.user.id, id);
    return NextResponse.json({ deliverables });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not load project deliverables." },
      { status: 500 },
    );
  }
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const access = await getBillingAccess();
  if (!access.authenticated || !access.user) {
    return NextResponse.json({ error: "Please sign in to generate deliverables." }, { status: 401 });
  }
  if (!access.allowed) {
    return NextResponse.json({ error: "Start your free trial or subscribe to continue." }, { status: 402 });
  }

  const { id } = await context.params;
  try {
    const body = (await request.json()) as {
      format?: unknown;
      formats?: unknown;
      customInstruction?: unknown;
    };

    const requestedFormats: StudioDeliverableFormat[] = Array.isArray(body?.formats)
      ? [...new Set(body.formats.filter(isValidDeliverableFormat))].slice(0, 6)
      : isValidDeliverableFormat(body?.format)
        ? [body.format]
        : [];

    if (!requestedFormats.length) {
      return NextResponse.json({ error: "Specify at least one valid deliverable format." }, { status: 400 });
    }

    const customInstruction = typeof body?.customInstruction === "string" ? body.customInstruction.trim() : undefined;
    const supabase = await createClient();

    const results: Array<{ format: StudioDeliverableFormat; ok: boolean; error?: string }> = [];
    for (const format of requestedFormats) {
      try {
        await generateDeliverableForProject({
          supabase,
          userId: access.user.id,
          projectId: id,
          format,
          customInstruction,
        });
        results.push({ format, ok: true });
      } catch (err) {
        if (requestedFormats.length === 1) {
          const message = userFacingAIError(err);
          const status = /not found/i.test(message) ? 404 : httpStatusForAIError(err);
          return NextResponse.json({ error: message }, { status });
        }
        results.push({ format, ok: false, error: userFacingAIError(err) });
      }
    }

    const deliverables = await listDeliverablesWithHistory(supabase, access.user.id, id);
    const anyOk = results.some((r) => r.ok);
    return NextResponse.json({ results, deliverables }, { status: anyOk ? 200 : 502 });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not generate deliverables." },
      { status: 400 },
    );
  }
}

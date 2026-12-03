import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getBillingAccess } from "@/lib/billing/access";
import { generateEditorialDraft } from "@/lib/ai/editorial";
import { resolvePostCardSource } from "@/lib/postcard-v2/source";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

    const billing = await getBillingAccess();
    if (!billing.allowed) return NextResponse.json({ error: "Start your free trial or subscribe to continue." }, { status: 402 });

    const body = await request.json();
    const source = await resolvePostCardSource({
      url: typeof body?.url === "string" ? body.url : "",
      text: typeof body?.text === "string" ? body.text : "",
      title: typeof body?.title === "string" ? body.title : "",
    });

    const requestedFormat = typeof body?.format === "string" ? body.format : "auto";
    const formatHint = requestedFormat === "auto"
      ? "Choose the strongest LinkedIn format from the source. Prefer a specific insight when the source supports one."
      : `Use this LinkedIn format as the editorial direction: ${requestedFormat}.`;

    const story = {
      topic: "Source-derived LinkedIn content",
      headline: source.title,
      source: source.source,
      summary: source.content.slice(0, 2200),
      content: source.content,
      url: source.url,
    };

    const editorial = await generateEditorialDraft(
      story,
      undefined,
      undefined,
      { maxRepairPasses: 1, maxRegenerations: 0 },
    );

    return NextResponse.json({
      source: {
        type: source.type,
        title: source.title,
        source: source.source,
        url: source.url || null,
      },
      format: requestedFormat === "auto" ? "insight" : requestedFormat,
      formatHint,
      post: editorial.post,
      selectedAngle: editorial.selectedAngle,
      angles: editorial.angles.slice(0, 3),
    });
  } catch (error) {
    console.error("[PostCraft] postcard_v2_generation_failed", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "PostCard V2 could not create the LinkedIn post." },
      { status: 500 },
    );
  }
}

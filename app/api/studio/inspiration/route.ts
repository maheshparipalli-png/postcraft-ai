import { NextResponse } from "next/server";
import { getBillingAccess } from "@/lib/billing/access";
import { createClient } from "@/lib/supabase/server";
import { createInspirationItem, listInspirationItems } from "@/lib/studio/inspiration/store";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function GET(request: Request) {
  const access = await getBillingAccess();
  if (!access.authenticated || !access.user) {
    return NextResponse.json({ error: "Please sign in to access Inspiration Library." }, { status: 401 });
  }
  if (!access.allowed) {
    return NextResponse.json({ error: "Start your free trial or subscribe to continue." }, { status: 402 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const q = searchParams.get("q") ?? "";
    const format = searchParams.get("format") ?? "all";
    const supabase = await createClient();
    const result = await listInspirationItems(supabase, access.user.id, { q, format });
    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not load inspiration library." },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  const access = await getBillingAccess();
  if (!access.authenticated || !access.user) {
    return NextResponse.json({ error: "Please sign in to save inspiration." }, { status: 401 });
  }
  if (!access.allowed) {
    return NextResponse.json({ error: "Start your free trial or subscribe to continue." }, { status: 402 });
  }

  try {
    const contentType = request.headers.get("content-type") || "";
    let body: Record<string, unknown> = {};
    let fileBytes: Buffer | null = null;
    let fileMime: string | undefined;
    let analyzeWithAI = true;

    if (contentType.includes("multipart/form-data")) {
      const form = await request.formData();
      const rawTags = String(form.get("tags") ?? "");
      body = {
        title: String(form.get("title") ?? ""),
        authorLabel: String(form.get("authorLabel") ?? ""),
        sourceMethod: String(form.get("sourceMethod") ?? "screenshot"),
        sourceUrl: String(form.get("sourceUrl") ?? ""),
        rawText: String(form.get("rawText") ?? ""),
        formatDetected: String(form.get("formatDetected") ?? ""),
        notes: String(form.get("notes") ?? ""),
        tags: rawTags ? rawTags.split(",").map((t) => t.trim()).filter(Boolean) : [],
      };
      analyzeWithAI = form.get("analyze") !== "false";
      const file = form.get("file");
      if (file instanceof File && file.size > 0) {
        if (file.size > 15 * 1024 * 1024) {
          return NextResponse.json({ error: "Uploaded file must be 15 MB or smaller." }, { status: 400 });
        }
        fileBytes = Buffer.from(await file.arrayBuffer());
        fileMime = file.type;
      }
    } else {
      const json = (await request.json()) as Record<string, unknown>;
      body = json;
      analyzeWithAI = json.analyze !== false;
    }

    const supabase = await createClient();
    const result = await createInspirationItem({
      supabase,
      userId: access.user.id,
      body,
      fileBytes,
      fileMime,
      analyzeWithAI,
    });
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not save inspiration item.";
    const status = /migration/i.test(message) ? 503 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}

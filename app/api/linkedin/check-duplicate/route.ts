import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { publicationDuplicateMessage } from "@/lib/linkedin/publication-state";
import { findPublicationDuplicate, normalizedPublicationUrl } from "@/lib/linkedin/duplicate-check";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const commentary = typeof body?.commentary === "string" ? body.commentary.trim() : "";
    const sourceUrl = typeof body?.sourceUrl === "string" ? body.sourceUrl.trim() : null;
    if (!commentary) return NextResponse.json({ duplicate: false, message: "Nothing to check yet." });

    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });

    const duplicate = await findPublicationDuplicate(supabase, user.id, commentary, normalizedPublicationUrl(sourceUrl));
    if (duplicate) return NextResponse.json({ duplicate: true, message: publicationDuplicateMessage(duplicate.publish_status) });
    return NextResponse.json({ duplicate: false, message: "No matching published article or near-identical recent post was found." });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not complete the originality check." }, { status: 500 });
  }
}

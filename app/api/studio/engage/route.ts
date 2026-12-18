import { NextRequest, NextResponse } from "next/server";
import { getBillingAccess } from "@/lib/billing/access";
import { createClient } from "@/lib/supabase/server";
import { getStudioAIProvider } from "@/lib/ai/orchestrator";
import { parseJsonObject } from "@/lib/ai/json";
import { isMissingRelationError } from "@/lib/ai/usage";
import {
  buildDiscussionIntelligencePrompt,
  parseDiscussionIntelligence,
} from "@/lib/studio/engage/domain";

export const dynamic = "force-dynamic";

const RECORD_SELECT =
  "id, user_id, source_url, post_excerpt, intent, style, discussion_summary, follow_up_questions, suggestions, selected_comment, created_at";

export async function GET() {
  const access = await getBillingAccess();
  if (!access.authenticated || !access.user) {
    return NextResponse.json({ error: "Please sign in to access Engage Intelligence." }, { status: 401 });
  }
  if (!access.allowed) {
    return NextResponse.json({ error: "Start your free trial or subscribe to continue." }, { status: 402 });
  }

  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("engagement_records")
      .select(RECORD_SELECT)
      .eq("user_id", access.user.id)
      .order("created_at", { ascending: false })
      .limit(25);

    if (error) {
      if (isMissingRelationError(error)) {
        return NextResponse.json({ records: [], migrationPending: true });
      }
      throw error;
    }

    return NextResponse.json({ records: data ?? [], migrationPending: false });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not load engagement records." },
      { status: 500 },
    );
  }
}

export async function POST(request: NextRequest) {
  const access = await getBillingAccess();
  if (!access.authenticated || !access.user) {
    return NextResponse.json({ error: "Please sign in to analyze discussions." }, { status: 401 });
  }
  if (!access.allowed) {
    return NextResponse.json({ error: "Start your free trial or subscribe to continue." }, { status: 402 });
  }

  try {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const postExcerpt = typeof body.postExcerpt === "string" ? body.postExcerpt.trim() : "";
    if (postExcerpt.length < 10) {
      return NextResponse.json(
        { error: "Paste at least 10 characters from a LinkedIn post or comment thread." },
        { status: 400 },
      );
    }
    if (postExcerpt.length > 12000) {
      return NextResponse.json(
        { error: "Post excerpt exceeds 12,000 characters." },
        { status: 400 },
      );
    }

    const sourceUrl = typeof body.sourceUrl === "string" && body.sourceUrl.trim() ? body.sourceUrl.trim().slice(0, 500) : null;
    const intent = typeof body.intent === "string" && body.intent.trim() ? body.intent.trim().slice(0, 80) : "thoughtful_dialogue";
    const style = typeof body.style === "string" && body.style.trim() ? body.style.trim().slice(0, 80) : "Natural";
    const focusQuestion = typeof body.focusQuestion === "string" ? body.focusQuestion.trim().slice(0, 400) : "";

    const supabase = await createClient();
    const { data: brandProfile } = await supabase
      .from("brand_profiles")
      .select("display_name, headline, audience, tone_rules")
      .eq("user_id", access.user.id)
      .order("is_default", { ascending: false })
      .limit(1)
      .maybeSingle();

    const brandVoice = brandProfile
      ? [brandProfile.display_name, brandProfile.headline, brandProfile.audience].filter(Boolean).join(" — ")
      : null;

    const provider = await getStudioAIProvider({
      userId: access.user.id,
      feature: "engage_discussion_intelligence",
      modality: "text",
    });

    const prompt = buildDiscussionIntelligencePrompt({
      postExcerpt,
      sourceUrl,
      intent,
      style,
      focusQuestion,
      brandVoice,
    });

    const rawOutput = await provider.generateText(prompt, {
      format: "json",
      temperature: 0.4,
      numPredict: 1400,
      timeoutMs: 25000,
    });

    const parsedJson = parseJsonObject(rawOutput, "Discussion Intelligence");
    const intelligence = parseDiscussionIntelligence(parsedJson, postExcerpt);

    const { data: inserted, error: insertError } = await supabase
      .from("engagement_records")
      .insert({
        user_id: access.user.id,
        source_url: sourceUrl,
        post_excerpt: postExcerpt,
        intent,
        style,
        discussion_summary: intelligence.discussionSummary,
        follow_up_questions: intelligence.followUpQuestions,
        suggestions: intelligence.suggestions,
      })
      .select(RECORD_SELECT)
      .single();

    if (insertError) {
      if (isMissingRelationError(insertError)) {
        return NextResponse.json({
          intelligence,
          record: null,
          migrationPending: true,
        });
      }
      throw insertError;
    }

    return NextResponse.json({
      intelligence,
      record: inserted,
      migrationPending: false,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not analyze discussion." },
      { status: 500 },
    );
  }
}

export async function PATCH(request: NextRequest) {
  const access = await getBillingAccess();
  if (!access.authenticated || !access.user) {
    return NextResponse.json({ error: "Please sign in to save your reply draft." }, { status: 401 });
  }
  if (!access.allowed) {
    return NextResponse.json({ error: "Start your free trial or subscribe to continue." }, { status: 402 });
  }

  try {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const id = typeof body.id === "string" ? body.id.trim() : "";
    const selectedComment = typeof body.selectedComment === "string" ? body.selectedComment.trim().slice(0, 3000) : "";
    if (!id) {
      return NextResponse.json({ error: "Record id is required." }, { status: 400 });
    }

    const supabase = await createClient();
    const { data, error } = await supabase
      .from("engagement_records")
      .update({ selected_comment: selectedComment || null })
      .eq("id", id)
      .eq("user_id", access.user.id)
      .select(RECORD_SELECT)
      .single();

    if (error) {
      if (isMissingRelationError(error)) {
        return NextResponse.json({ error: "Stage 6 engagement migration is not applied yet." }, { status: 503 });
      }
      throw error;
    }

    return NextResponse.json({ record: data });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not update engagement record." },
      { status: 400 },
    );
  }
}

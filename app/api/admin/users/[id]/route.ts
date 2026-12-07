import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAdminAccess } from "@/lib/admin/access";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const access = await getAdminAccess();
  if (!access.authenticated) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (!access.allowed) return NextResponse.json({ error: "Admin access required" }, { status: 403 });

  const { id } = await params;
  const admin = createAdminClient();
  const isSuperAdmin = access.role === "super_admin";

  const [profileResult, subscriptionResult] = await Promise.all([
    admin.from("profiles")
      .select("user_id,display_name,role,account_status,created_at,updated_at")
      .eq("user_id", id)
      .maybeSingle(),
    isSuperAdmin
      ? admin.from("billing_subscriptions")
          .select("status,plan_key,trial_started_at,trial_ends_at,grace_ends_at,current_period_start,current_period_end,razorpay_customer_id,razorpay_subscription_id,razorpay_payment_id,payment_verified_at,trial_reset_count,last_trial_reset_at,last_trial_reset_reason,updated_at")
          .eq("user_id", id)
          .maybeSingle()
      : admin.from("billing_subscriptions")
          .select("status,plan_key,trial_started_at,trial_ends_at,grace_ends_at,current_period_start,current_period_end,trial_reset_count,last_trial_reset_at,last_trial_reset_reason,updated_at")
          .eq("user_id", id)
          .maybeSingle(),
  ]);

  if (profileResult.error) return NextResponse.json({ error: profileResult.error.message }, { status: 500 });
  if (!profileResult.data) return NextResponse.json({ error: "User not found" }, { status: 404 });
  if (subscriptionResult.error) return NextResponse.json({ error: subscriptionResult.error.message }, { status: 500 });

  const sensitive = isSuperAdmin
    ? await loadSuperAdminDetails(admin, id)
    : {
        email: "",
        emailConfirmedAt: null,
        lastSignInAt: null,
        schedule: null,
        publications: [],
        drafts: [],
        comments: [],
        audit: [],
        razorpayDetailsVisible: false,
      };

  if (sensitive instanceof NextResponse) return sensitive;

  return NextResponse.json({
    isSuperAdmin,
    profile: profileResult.data,
    subscription: subscriptionResult.data,
    ...sensitive,
  });
}

async function loadSuperAdminDetails(admin: ReturnType<typeof createAdminClient>, id: string) {
  const [scheduleResult, publicationsResult, draftsResult, commentPostsResult, auditResult, authUserResult] = await Promise.all([
    admin.from("postcraft_schedules").select("enabled,publish_time,timezone,mode,created_at,updated_at").eq("user_id", id).maybeSingle(),
    admin.from("postcraft_publications").select("id,linkedin_post_id,source_title,source_url,published_at").eq("user_id", id).eq("publish_status", "published").order("published_at", { ascending: false }).limit(20),
    admin.from("postcraft_daily_drafts").select("id,draft_date,status,source_title,verification_status,published_at,created_at").eq("user_id", id).order("draft_date", { ascending: false }).limit(20),
    admin.from("commentcraft_posts").select("id,source_url,author_name,status,created_at").eq("user_id", id).order("created_at", { ascending: false }).limit(20),
    admin.from("admin_audit_logs").select("id,admin_user_id,action,reason,metadata,created_at").eq("target_user_id", id).order("created_at", { ascending: false }).limit(50),
    admin.auth.admin.getUserById(id),
  ]);

  const failed = [scheduleResult, publicationsResult, draftsResult, commentPostsResult, auditResult]
    .find((result) => result.error);
  if (failed?.error) return NextResponse.json({ error: failed.error.message }, { status: 500 });
  if (authUserResult.error) return NextResponse.json({ error: authUserResult.error.message }, { status: 500 });

  const commentPostIds = (commentPostsResult.data ?? []).map((post) => post.id);
  const { data: comments, error: commentsError } = commentPostIds.length
    ? await admin.from("commentcraft_comments")
        .select("id,status,preset,published_at,created_at,post_id")
        .in("post_id", commentPostIds)
        .order("created_at", { ascending: false })
        .limit(20)
    : { data: [], error: null };

  if (commentsError) return NextResponse.json({ error: commentsError.message }, { status: 500 });

  return {
    email: authUserResult.data.user?.email ?? "",
    emailConfirmedAt: authUserResult.data.user?.email_confirmed_at ?? null,
    lastSignInAt: authUserResult.data.user?.last_sign_in_at ?? null,
    schedule: scheduleResult.data,
    publications: publicationsResult.data ?? [],
    drafts: draftsResult.data ?? [],
    comments: comments ?? [],
    audit: auditResult.data ?? [],
    razorpayDetailsVisible: true,
  };
}

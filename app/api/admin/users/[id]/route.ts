import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAdminAccess } from "@/lib/admin/access";
import { adminUserDetailErrorMessage, loadSuperAdminUserDetails } from "@/lib/admin/user-detail";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const access = await getAdminAccess();
  if (!access.authenticated) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (!access.allowed) return NextResponse.json({ error: "Admin access required" }, { status: 403 });

  const { id } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    return NextResponse.json({ error: adminUserDetailErrorMessage(400) }, { status: 400 });
  }
  const admin = createAdminClient();
  const isSuperAdmin = access.role === "super_admin";

  const [profileResult, subscriptionResult] = await Promise.all([
    admin.from("profiles")
      .select("user_id,display_name,role,account_status,created_at,updated_at,archived_at,deletion_requested_at,purge_after,purge_error")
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

  if (profileResult.error) {
    console.error("Admin user profile lookup failed", { code: profileResult.error.code });
    return NextResponse.json({ error: adminUserDetailErrorMessage(500) }, { status: 500 });
  }
  if (!profileResult.data) return NextResponse.json({ error: adminUserDetailErrorMessage(404) }, { status: 404 });
  if (subscriptionResult.error) {
    console.error("Admin user billing lookup failed", { code: subscriptionResult.error.code });
    return NextResponse.json({ error: adminUserDetailErrorMessage(500) }, { status: 500 });
  }

  const sensitive = isSuperAdmin
    ? await loadSuperAdminUserDetails(admin, id)
    : { ok: true as const, details: {
        email: "",
        emailConfirmedAt: null,
        lastSignInAt: null,
        schedule: null,
        publications: [],
        drafts: [],
        audit: [],
        razorpayDetailsVisible: false,
      } };

  if (!sensitive.ok) {
    console.error("Admin user details lookup failed", { section: sensitive.section, code: sensitive.code });
    return NextResponse.json({ error: adminUserDetailErrorMessage(500) }, { status: 500 });
  }

  return NextResponse.json({
    isSuperAdmin,
    profile: profileResult.data,
    subscription: subscriptionResult.data,
    ...sensitive.details,
  });
}

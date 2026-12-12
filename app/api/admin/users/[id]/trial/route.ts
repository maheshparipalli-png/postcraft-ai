import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAdminAccess } from "@/lib/admin/access";
import { cancelRazorpaySubscription, getRazorpaySubscription } from "@/lib/billing/razorpay";
import { sendTrialExtendedEmail } from "@/lib/email/resend";

export const dynamic = "force-dynamic";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const access = await getAdminAccess();
  if (!access.authenticated) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (access.role !== "super_admin") return NextResponse.json({ error: "Super admin access required." }, { status: 403 });

  const { id } = await params;
  if (id === access.user!.id) return NextResponse.json({ error: "You cannot reset your own trial." }, { status: 400 });

  const body = await request.json().catch(() => ({}));
  const days = Number(body?.days);
  const reason = typeof body?.reason === "string" ? body.reason.trim().slice(0, 500) : "";

  if (!Number.isInteger(days) || days < 1 || days > 365) {
    return NextResponse.json({ error: "Days must be an integer between 1 and 365." }, { status: 400 });
  }
  if (!reason) return NextResponse.json({ error: "A reason is required." }, { status: 400 });

  const admin = createAdminClient();
  const {data:profile,error:profileError} = await admin.from("profiles").select("account_status").eq("user_id",id).maybeSingle();
  if (profileError || !profile) return NextResponse.json({error:"User profile unavailable."},{status:404});
  if (profile.account_status !== "active") return NextResponse.json({error:"Restore the account before changing its trial."},{status:409});
  const now = new Date();

  const { data: existing } = await admin
    .from("billing_subscriptions")
    .select("*")
    .eq("user_id", id)
    .maybeSingle();

  if (existing) {
    const existingTrialEnd = existing.trial_ends_at ? new Date(existing.trial_ends_at) : null;
    const baseTrialEnd =
      existingTrialEnd && Number.isFinite(existingTrialEnd.getTime()) && existingTrialEnd > now
        ? existingTrialEnd
        : now;
    const trialEnds = new Date(baseTrialEnd.getTime() + days * 86400000);
    const graceEnds = new Date(trialEnds.getTime() + 3 * 86400000);

    let razorpayStatus: string | null = null;
    let cancelledRazorpaySubscription = false;

    if (existing.razorpay_subscription_id) {
      try {
        const razorpaySubscription = await getRazorpaySubscription(existing.razorpay_subscription_id);
        razorpayStatus = razorpaySubscription.status;

        if (razorpayStatus === "active" || razorpayStatus === "authenticated" || razorpayStatus === "pending" || razorpayStatus === "halted") {
          return NextResponse.json(
            {
              error:
                "Cannot reset the trial while the linked Razorpay subscription is " +
                razorpayStatus +
                ". Cancel or resolve the paid subscription first.",
            },
            { status: 409 },
          );
        }

        if (razorpayStatus === "created") {
          await cancelRazorpaySubscription(existing.razorpay_subscription_id, false);
          cancelledRazorpaySubscription = true;
        } else if (!["cancelled", "completed", "expired"].includes(razorpayStatus)) {
          return NextResponse.json(
            { error: "Cannot reset the trial while the linked Razorpay subscription is " + razorpayStatus + "." },
            { status: 409 },
          );
        }
      } catch (error) {
        return NextResponse.json(
          { error: error instanceof Error ? error.message : "Could not verify the linked Razorpay subscription." },
          { status: 502 },
        );
      }
    }

    const { data, error } = await admin
      .from("billing_subscriptions")
      .update({
        status: "trialing",
        trial_started_at: now.toISOString(),
        trial_ends_at: trialEnds.toISOString(),
        grace_ends_at: graceEnds.toISOString(),
        razorpay_subscription_id: null,
        razorpay_customer_id: null,
        razorpay_payment_id: null,
        razorpay_signature_verified_at: null,
        payment_verified_at: null,
        current_period_start: null,
        current_period_end: null,
        trial_reset_count: (existing.trial_reset_count ?? 0) + 1,
        last_trial_reset_at: now.toISOString(),
        last_trial_reset_reason: reason,
        cancel_at_cycle_end: false,
        cancellation_requested_at: null,
      })
      .eq("user_id", id)
      .select("*")
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    await admin.from("admin_audit_logs").insert({
      admin_user_id: access.user!.id,
      target_user_id: id,
      action: "trial_reset",
      reason,
      metadata: {
        days,
        previous_status: existing.status,
        previous_trial_ends_at: existing.trial_ends_at,
        previous_razorpay_subscription_id: existing.razorpay_subscription_id,
        razorpay_status: razorpayStatus,
        cancelled_razorpay_subscription: cancelledRazorpaySubscription,
      },
    });

    let emailSent = false;
    let emailError: string | null = null;
    const { data: targetUser } = await admin.auth.admin.getUserById(id);

    if (targetUser?.user?.email) {
      try {
        await sendTrialExtendedEmail({
          to: targetUser.user.email,
          name:
            targetUser.user.user_metadata?.full_name ??
            targetUser.user.user_metadata?.name ??
            targetUser.user.email.split("@")[0],
          trialEndsAt: data.trial_ends_at,
        });
        emailSent = true;
      } catch (error) {
        emailError = error instanceof Error ? error.message : "Trial extension email failed.";
        console.error("Trial extension email failed:", error);
      }
    } else {
      emailError = "The user does not have an email address.";
    }

    return NextResponse.json({ subscription: data, emailSent, emailError });
  }

  const trialEnds = new Date(now.getTime() + days * 86400000);
  const { data, error } = await admin
    .from("billing_subscriptions")
    .insert({
      user_id: id,
      plan_key: "pro_monthly",
      status: "trialing",
      trial_started_at: now.toISOString(),
      trial_ends_at: trialEnds.toISOString(),
      grace_ends_at: new Date(now.getTime() + (days + 3) * 86400000).toISOString(),
      cancel_at_cycle_end: false,
      cancellation_requested_at: null,
      trial_reset_count: 1,
      last_trial_reset_at: now.toISOString(),
      last_trial_reset_reason: reason,
    })
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await admin.from("admin_audit_logs").insert({
    admin_user_id: access.user!.id,
    target_user_id: id,
    action: "trial_started_by_admin",
    reason,
    metadata: { days },
  });

  let emailSent = false;
  let emailError: string | null = null;
  const { data: targetUser } = await admin.auth.admin.getUserById(id);

  if (targetUser?.user?.email) {
    try {
      await sendTrialExtendedEmail({
        to: targetUser.user.email,
        name:
          targetUser.user.user_metadata?.full_name ??
          targetUser.user.user_metadata?.name ??
          targetUser.user.email.split("@")[0],
        trialEndsAt: data.trial_ends_at,
      });
      emailSent = true;
    } catch (error) {
      emailError = error instanceof Error ? error.message : "Trial extension email failed.";
      console.error("Trial extension email failed:", error);
    }
  } else {
    emailError = "The user does not have an email address.";
  }

  return NextResponse.json({ subscription: data, emailSent, emailError });
}

import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { cancelRazorpaySubscription, createRazorpaySubscription, getRazorpayPublicKey, getRazorpaySubscription, getSafeRazorpayError } from "@/lib/billing/razorpay";

export const dynamic = "force-dynamic";

export async function POST() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  const {data:profile,error:profileError} = await supabase.from("profiles").select("account_status").eq("user_id",user.id).maybeSingle();
  if (profileError || !profile) return NextResponse.json({error:"Account service unavailable"},{status:503});
  if (!["active", "archived"].includes(profile.account_status)) return NextResponse.json({error:"This account cannot perform that billing action"},{status:403});

  const { data: existing, error: lookupError } = await supabase
    .from("billing_subscriptions")
    .select("*")
    .eq("user_id", user.id)
    .maybeSingle();

  if (lookupError) return NextResponse.json({ error: "Unable to load billing status" }, { status: 500 });

  const admin = createAdminClient();

  if (!existing) {
    const { error: insertError } = await admin
      .from("billing_subscriptions")
      .insert({
        user_id: user.id,
        plan_key: "pro_monthly",
        status: "not_started",
      });

    if (insertError && insertError.code !== "23505") {
      console.error("Failed to initialize billing subscription:", insertError);
      return NextResponse.json({ error: "Unable to prepare your subscription. Please try again." }, { status: 500 });
    }
  }

  const { data: billing, error: billingError } = await admin
    .from("billing_subscriptions")
    .select("*")
    .eq("user_id", user.id)
    .maybeSingle();

  if (billingError || !billing) {
    return NextResponse.json({ error: "Unable to prepare your subscription. Please try again." }, { status: 500 });
  }

  const current = billing;
  if (current.status === "active") {
    return NextResponse.json({ error: "Your subscription is already active.", subscription: current }, { status: 409 });
  }

  const lockUntil = new Date(Date.now() + 2 * 60 * 1000).toISOString();
  const { data: lockAcquired, error: lockError } = await admin.rpc(
    "claim_billing_checkout_lock",
    { p_user_id: user.id, p_lock_until: lockUntil },
  );

  if (lockError) {
    console.error("Failed to acquire billing checkout lock:", lockError);
    return NextResponse.json(
      { error: "Unable to start checkout right now. Please try again." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  if (!lockAcquired) {
    return NextResponse.json(
      { error: "A Razorpay checkout is already being prepared for this account. Please wait a moment and try again." },
      { status: 409, headers: { "Cache-Control": "no-store" } },
    );
  }

  const releaseCheckoutLock = async () => {
    const { error } = await admin.rpc("release_billing_checkout_lock", { p_user_id: user.id });
    if (error) console.error("Failed to release billing checkout lock:", error);
  };

  // Reuse an existing Razorpay subscription while checkout is still in progress.
  // Local billing statuses do not mirror Razorpay's "created"/"authenticated" states,
  // so grace/past_due are the states in which an existing checkout can be resumed.
  if (current.razorpay_subscription_id) {
    try {
      const razorpaySubscription = await getRazorpaySubscription(current.razorpay_subscription_id);
      if (["created", "authenticated", "active"].includes(razorpaySubscription.status)) {
        await releaseCheckoutLock();
        return NextResponse.json({
          keyId: getRazorpayPublicKey(),
          subscriptionId: razorpaySubscription.id,
          shortUrl: razorpaySubscription.short_url ?? null,
        });
      }
    } catch (error) {
      console.warn("Existing Razorpay subscription could not be resumed:", error);
    }
  }

  let subscription;
  try {
    subscription = await createRazorpaySubscription({
      userId: user.id,
      email: user.email,
      name: user.user_metadata?.full_name ?? user.user_metadata?.name,
    });

    // Fetch the newly created subscription once more so the hosted authorisation
    // URL is available even if the create response omits it.
    if (!subscription.short_url) {
      subscription = await getRazorpaySubscription(subscription.id);
    }
  } catch (error) {
    const detail = getSafeRazorpayError(error);
    console.error("Razorpay subscription creation failed:", detail);
    await releaseCheckoutLock();
    return NextResponse.json(
      { error: `Razorpay checkout could not be created: ${detail}` },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }

  const { error: updateError } = await admin
    .from("billing_subscriptions")
    .update({
      razorpay_subscription_id: subscription.id,
      razorpay_customer_id: subscription.customer_id ?? null,
      razorpay_payment_id: null,
      razorpay_signature_verified_at: null,
      payment_verified_at: null,
      current_period_start: null,
      current_period_end: null,
      cancel_at_cycle_end: false,
      cancellation_requested_at: null,
      updated_at: new Date().toISOString(),
    })
    .eq("user_id", user.id);

  if (updateError) {
    console.error("Failed to persist Razorpay subscription:", updateError);
    try {
      await cancelRazorpaySubscription(subscription.id, false);
    } catch (cleanupError) {
      console.error("Failed to clean up orphaned Razorpay subscription:", cleanupError);
    }
    await releaseCheckoutLock();
    return NextResponse.json({ error: "Unable to prepare your subscription. Please try again." }, { status: 500 });
  }

  await releaseCheckoutLock();

  return NextResponse.json({
    checkoutVersion: "2026-09-23-billing-v3",
    keyId: getRazorpayPublicKey(),
    subscriptionId: subscription.id,
    shortUrl: subscription.short_url ?? null,
  });
}

import { createClient } from "@/lib/supabase/server";
import { paidSubscriptionAccess } from "./access-policy";

export type BillingAccessStatus =
  | "not_started"
  | "trialing"
  | "grace"
  | "active"
  | "admin_access"
  | "expired"
  | "cancelled"
  | "past_due"
  | "suspended"
  | "billing_unavailable"
  | "archived"
  | "recycle_bin";

export type BillingSubscription = Record<string, unknown> & {
  status: BillingAccessStatus;
  trial_ends_at?: string | null;
  grace_ends_at?: string | null;
};

export async function getBillingAccess() {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { authenticated: false, allowed: false, status: "not_started" as const, user: null, subscription: null };
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("role,account_status")
    .eq("user_id", user.id)
    .maybeSingle();
  if (profileError || !profile) {
    return { authenticated: true, allowed: false, status: "billing_unavailable" as const, user, subscription: null };
  }
  if (profile.account_status === "recycle_bin" || profile.account_status === "purging") {
    return { authenticated: true, allowed: false, status: "recycle_bin" as const, user, subscription: null };
  }
  const archived = profile.account_status === "archived";
  if (profile.account_status !== "active" && !archived) {
    return { authenticated: true, allowed: false, status: "suspended" as const, user, subscription: null };
  }

  // Active administrators receive product access regardless of subscription state.
  // Account suspension remains authoritative and is checked above.
  if (profile.role === "admin" || profile.role === "super_admin") {
    return { authenticated: true, allowed: true, status: "admin_access" as const, user, subscription: null };
  }

  const { data: subscription, error } = await supabase
    .from("billing_subscriptions")
    .select("*")
    .eq("user_id", user.id)
    .maybeSingle();

  if (error) {
    console.error("Billing access lookup error:", error);
    return { authenticated: true, allowed: false, status: "billing_unavailable" as const, user, subscription: null };
  }

  if (!subscription) {
    return { authenticated: true, allowed: false, status: archived ? "archived" as const : "not_started" as const, user, subscription: null };
  }

  if (archived) return {authenticated:true,allowed:false,status:"archived" as const,user,subscription:subscription as BillingSubscription};
  const access = paidSubscriptionAccess(subscription);
  return { authenticated: true, ...access, status: access.status as BillingAccessStatus, user, subscription: subscription as BillingSubscription };
}

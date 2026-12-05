type SubscriptionStatus = {
  status: string;
  trial_ends_at?: string | null;
  grace_ends_at?: string | null;
};

export function paidSubscriptionAccess(subscription: SubscriptionStatus, now = Date.now()) {
  if (subscription.status === "trialing" || subscription.status === "grace") {
    const end = subscription.status === "trialing" ? subscription.trial_ends_at : subscription.grace_ends_at;
    const allowed = Boolean(end && Date.parse(end) > now);
    return { allowed, status: allowed ? subscription.status : "expired" };
  }
  return { allowed: subscription.status === "active", status: subscription.status };
}

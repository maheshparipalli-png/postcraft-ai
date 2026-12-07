type SubscriptionStatus = {
  status: string;
  trial_ends_at?: string | null;
  grace_ends_at?: string | null;
};

export function paidSubscriptionAccess(subscription: SubscriptionStatus, now = Date.now()) {
  const trialEndsAt = Date.parse(subscription.trial_ends_at ?? "");
  const graceEndsAt = Date.parse(subscription.grace_ends_at ?? "");

  if (subscription.status === "trialing") {
    if (Number.isFinite(trialEndsAt) && trialEndsAt > now) {
      return { allowed: true, status: "trialing" };
    }

    // Trial rows remain "trialing" in storage; derive the grace state from its
    // persisted deadline so all callers enforce the same three-day window.
    const inGrace = Number.isFinite(trialEndsAt) &&
      trialEndsAt <= now &&
      Number.isFinite(graceEndsAt) &&
      graceEndsAt > now;
    return { allowed: inGrace, status: inGrace ? "grace" : "expired" };
  }

  if (subscription.status === "grace") {
    const inGrace = Number.isFinite(graceEndsAt) && graceEndsAt > now;
    return { allowed: inGrace, status: inGrace ? "grace" : "expired" };
  }

  return { allowed: subscription.status === "active", status: subscription.status };
}

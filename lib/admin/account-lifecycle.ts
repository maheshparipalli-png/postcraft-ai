export const ACCOUNT_LIFECYCLE_PATH = "/api/jobs/account-lifecycle";
export type AccountStatus = "active" | "suspended" | "archived" | "recycle_bin" | "purging";
export const RECOVERY_DAYS = [3, 7, 14, 30] as const;
export const DEFAULT_RECOVERY_DAYS = 30;
export const validUserId = (id: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

export function lifecycleRequest(body: unknown) {
  if (!body || typeof body !== "object") return null;
  const { action, reason, retentionDays, confirmation } = body as Record<string, unknown>;
  if (typeof action !== "string" || !["archive", "restore", "delete"].includes(action) || typeof reason !== "string" || !reason.trim() || reason.trim().length > 500) return null;
  if (action === "delete" && (confirmation !== "DELETE" || !RECOVERY_DAYS.some(days => days === retentionDays))) return null;
  return { action, reason: reason.trim(), retentionDays: action === "delete" ? Number(retentionDays) : DEFAULT_RECOVERY_DAYS };
}

export function lifecycleLabel(status: AccountStatus) {
  return ({ active: "Active", suspended: "Suspended", archived: "Archived", recycle_bin: "Recycle bin", purging: "Deletion in progress" })[status];
}

export function inactiveAccountAccess(status: string, pathname: string) {
  if (status === "active") return "normal";
  if (status === "archived") {
    if (["/billing", "/api/billing/status", "/api/billing/create-subscription", "/api/billing/verify-subscription"].includes(pathname)) return "billing";
    return "archived";
  }
  if (status === "recycle_bin" || status === "purging") {
    if (["/billing", "/api/billing/status"].includes(pathname)) return "billing";
    return "recycle";
  }
  return "blocked";
}

export function lifecycleFailure(code: string) {
  switch (code) {
    case "not_found": return { status: 404, message: "User not found." };
    case "forbidden": case "protected_account": return { status: 403, message: "Only super administrators can manage ordinary customer accounts. Administrator records are protected." };
    case "billing_protected": return { status: 409, message: "This account has paid, payment-linked or pending billing records. Resolve billing before archiving or deleting it." };
    case "purge_in_progress": return { status: 409, message: "Permanent deletion is already in progress and cannot be restored." };
    case "invalid_state": return { status: 409, message: "This action is not available for the current account state. Refresh and try again." };
    default: return { status: 400, message: "Invalid account action or confirmation." };
  }
}

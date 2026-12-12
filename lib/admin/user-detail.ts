import type { createAdminClient } from "@/lib/supabase/admin";

/** Public messages are safe to show without exposing database schema/errors. */
export function adminUserDetailErrorMessage(status?: number): string {
  switch (status) {
    case 400: return "The user ID is invalid.";
    case 401: return "Your session has expired. Please sign in again.";
    case 403: return "You do not have permission to view this user.";
    case 404: return "User not found. The account may have been removed.";
    default: return "Could not load user details. Please try again.";
  }
}

/** Only query tables used by the current admin detail page. Retired CommentCraft
 * storage is not part of this view and must not prevent account management. */
export async function loadSuperAdminUserDetails(admin: ReturnType<typeof createAdminClient>, id: string) {
  const [schedule, publications, drafts, audit, auth] = await Promise.all([
    admin.from("postcraft_schedules").select("enabled,publish_time,timezone,mode,created_at,updated_at").eq("user_id", id).maybeSingle(),
    admin.from("postcraft_publications").select("id,linkedin_post_id,source_title,source_url,published_at").eq("user_id", id).eq("publish_status", "published").order("published_at", { ascending: false }).limit(20),
    admin.from("postcraft_daily_drafts").select("id,draft_date,status,source_title,verification_status,published_at,created_at").eq("user_id", id).order("draft_date", { ascending: false }).limit(20),
    admin.from("admin_audit_logs").select("id,admin_user_id,action,reason,metadata,created_at").eq("target_user_id", id).order("created_at", { ascending: false }).limit(50),
    admin.auth.admin.getUserById(id),
  ]);

  const results = { schedule, publications, drafts, audit, auth };
  for (const [section, result] of Object.entries(results)) {
    if (result.error) {
      return { ok: false as const, section, code: result.error.code ?? "unknown" };
    }
  }

  return {
    ok: true as const,
    details: {
      email: auth.data.user?.email ?? "",
      emailConfirmedAt: auth.data.user?.email_confirmed_at ?? null,
      lastSignInAt: auth.data.user?.last_sign_in_at ?? null,
      schedule: schedule.data,
      publications: publications.data ?? [],
      drafts: drafts.data ?? [],
      audit: audit.data ?? [],
      razorpayDetailsVisible: true,
    },
  };
}

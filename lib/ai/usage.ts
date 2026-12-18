import { createAdminClient } from "@/lib/supabase/admin";
import { buildAIUsageRow, type AIUsageEvent } from "./usage-instrumentation";

export type AdminUsageRow = {
  id: string;
  feature: string;
  provider: string;
  model: string;
  modality: string;
  status: string;
  latency_ms: number | null;
  error_kind: string | null;
  created_at: string;
};

export function isMissingRelationError(error: { code?: string | null; message?: string | null } | null | undefined) {
  if (!error) return false;
  return error.code === "42P01" || error.code === "PGRST205" || /does not exist/i.test(error.message ?? "");
}

export async function getAdminUsageSnapshot(limit = 100) {
  const admin = createAdminClient();
  const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const { data, error } = await admin
    .from("ai_usage_records")
    .select("id,feature,provider,model,modality,status,latency_ms,error_kind,created_at")
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    if (isMissingRelationError(error)) {
      return {
        migrationPending: true,
        error: null as string | null,
        summary: { total7d: 0, okCount: 0, errorCount: 0, avgLatencyMs: 0, byFeature: [] as Array<{ feature: string; total: number; errors: number }> },
        recent: [] as AdminUsageRow[],
      };
    }
    return {
      migrationPending: false,
      error: error.message,
      summary: { total7d: 0, okCount: 0, errorCount: 0, avgLatencyMs: 0, byFeature: [] as Array<{ feature: string; total: number; errors: number }> },
      recent: [] as AdminUsageRow[],
    };
  }

  const rows = (data ?? []) as AdminUsageRow[];
  const okCount = rows.filter((row) => row.status === "ok" || row.status === "fallback_ok").length;
  const errorCount = rows.length - okCount;
  const avgLatencyMs = rows.length
    ? Math.round(rows.reduce((sum, row) => sum + (Number(row.latency_ms) || 0), 0) / rows.length)
    : 0;

  const featureCounts = new Map<string, { feature: string; total: number; errors: number }>();
  for (const row of rows) {
    const entry = featureCounts.get(row.feature) ?? { feature: row.feature, total: 0, errors: 0 };
    entry.total += 1;
    if (row.status === "error") entry.errors += 1;
    featureCounts.set(row.feature, entry);
  }

  return {
    migrationPending: false,
    error: null as string | null,
    summary: {
      total7d: rows.length,
      okCount,
      errorCount,
      avgLatencyMs,
      byFeature: [...featureCounts.values()].sort((a, b) => b.total - a.total),
    },
    recent: rows,
  };
}

export async function recordAIUsage(event: AIUsageEvent): Promise<{ recorded: boolean; migrationPending?: boolean }> {
  try {
    const admin = createAdminClient();
    const row = buildAIUsageRow(event);
    const { error } = await admin.from("ai_usage_records").insert(row);
    if (error) {
      if (isMissingRelationError(error)) {
        return { recorded: false, migrationPending: true };
      }
      console.warn("[PostCraft] ai_usage_record_failed", { code: error.code || "insert_error" });
      return { recorded: false };
    }
    return { recorded: true };
  } catch {
    return { recorded: false };
  }
}

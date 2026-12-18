import Link from "next/link";
import { redirect } from "next/navigation";
import { getAdminAccess } from "@/lib/admin/access";
import { getAICapabilityOverview } from "@/lib/ai/orchestrator";
import { getAdminUsageSnapshot } from "@/lib/ai/usage";
import AdminNav from "../admin-nav";

export const dynamic = "force-dynamic";

export default async function AdminUsagePage() {
  const access = await getAdminAccess();
  if (!access.authenticated) redirect("/login?next=/admin/usage");
  if (!access.allowed) redirect("/");

  const [capabilities, snapshot] = await Promise.all([
    getAICapabilityOverview(),
    getAdminUsageSnapshot(100),
  ]);
  const rows = snapshot.recent;

  return (
    <>
      <AdminNav />
      <main className="mx-auto max-w-6xl px-5 py-8 sm:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-neutral-300 pb-6">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-neutral-500">Admin · AI Orchestration</p>
            <h1 className="mt-2 font-serif text-3xl font-semibold text-neutral-950">AI Providers &amp; Usage</h1>
            <p className="mt-2 text-sm text-neutral-600">Active text/backup/image capability readiness and server-side telemetry (no prompts or keys logged).</p>
          </div>
          <Link href="/admin/ai-settings" className="rounded-full bg-neutral-900 px-4 py-2 text-xs font-medium text-white hover:bg-neutral-800">
            Configure AI Providers →
          </Link>
        </div>

        <section className="mt-6 grid gap-4 md:grid-cols-3">
          <div className="rounded-2xl border border-neutral-300 bg-white p-5">
            <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-neutral-500">Primary Text Provider</div>
            <div className="mt-2 text-lg font-semibold text-neutral-950">{capabilities.text.provider || "Not configured"}</div>
            <div className="mt-1 text-xs text-neutral-600">Model: {capabilities.text.model || "—"}</div>
            <div className="mt-2 text-xs text-neutral-500">{capabilities.text.apiKeyConfigured ? "API key configured" : "No API key stored"}</div>
          </div>

          <div className="rounded-2xl border border-neutral-300 bg-white p-5">
            <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-neutral-500">Failover Backup</div>
            <div className="mt-2 text-lg font-semibold text-neutral-950">{capabilities.backup.configured ? capabilities.backup.provider : "Standby inactive"}</div>
            <div className="mt-1 text-xs text-neutral-600">Model: {capabilities.backup.model || "—"}</div>
            <div className="mt-2 text-xs text-neutral-500">{capabilities.backup.reason}</div>
          </div>

          <div className="rounded-2xl border border-neutral-300 bg-white p-5">
            <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-neutral-500">Image Providers</div>
            <div className="mt-2 text-lg font-semibold text-neutral-950">{capabilities.image.configuredCount} enabled</div>
            <div className="mt-1 text-xs text-neutral-600">
              {capabilities.image.providers.length
                ? capabilities.image.providers.map((item) => `${item.provider}: ${item.model}`).join(", ")
                : "No enabled image providers configured"}
            </div>
          </div>
        </section>

        <section className="mt-8 rounded-2xl border border-neutral-300 bg-white p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <h2 className="font-serif text-xl font-semibold text-neutral-950">7-Day Studio Telemetry</h2>
            <div className="flex gap-4 text-xs text-neutral-600">
              <span>Total: <strong>{snapshot.summary.total7d}</strong></span>
              <span>Succeeded: <strong>{snapshot.summary.okCount}</strong></span>
              <span>Errors: <strong>{snapshot.summary.errorCount}</strong></span>
              <span>Avg latency: <strong>{snapshot.summary.avgLatencyMs} ms</strong></span>
            </div>
          </div>

          {snapshot.migrationPending ? (
            <p className="mt-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              Telemetry table <code>ai_usage_records</code> will populate after the Stage 2 migration (<code>20261218103000_studio_foundation.sql</code>) is applied.
            </p>
          ) : rows.length === 0 ? (
            <p className="mt-4 text-sm text-neutral-600">No Studio AI usage records logged in the past 7 days yet.</p>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-neutral-200 text-neutral-500">
                    <th className="py-2 pr-4">Time</th>
                    <th className="py-2 pr-4">Feature</th>
                    <th className="py-2 pr-4">Provider / Model</th>
                    <th className="py-2 pr-4">Status</th>
                    <th className="py-2 pr-4">Latency</th>
                    <th className="py-2">Error Kind</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.slice(0, 40).map((row) => (
                    <tr key={row.id} className="border-b border-neutral-100">
                      <td className="py-2 pr-4 text-neutral-500">{new Date(row.created_at).toLocaleString()}</td>
                      <td className="py-2 pr-4 font-medium text-neutral-900">{row.feature}</td>
                      <td className="py-2 pr-4 text-neutral-700">{row.provider} · {row.model}</td>
                      <td className="py-2 pr-4">{row.status}</td>
                      <td className="py-2 pr-4">{row.latency_ms ?? 0} ms</td>
                      <td className="py-2 text-neutral-500">{row.error_kind || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </>
  );
}

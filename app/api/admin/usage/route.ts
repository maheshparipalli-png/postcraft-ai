import { NextResponse } from "next/server";
import { getAdminAccess } from "@/lib/admin/access";
import { getAICapabilityOverview } from "@/lib/ai/orchestrator";
import { getAdminUsageSnapshot } from "@/lib/ai/usage";

export const dynamic = "force-dynamic";

export async function GET() {
  const access = await getAdminAccess();
  if (!access.authenticated) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (!access.allowed) return NextResponse.json({ error: "Admin access required" }, { status: 403 });

  const [capabilities, snapshot] = await Promise.all([
    getAICapabilityOverview(),
    getAdminUsageSnapshot(200),
  ]);

  if (snapshot.error) {
    return NextResponse.json({ error: snapshot.error }, { status: 500 });
  }

  return NextResponse.json({
    capabilities,
    migrationPending: snapshot.migrationPending,
    summary: snapshot.summary,
    recent: snapshot.recent.slice(0, 50),
  });
}

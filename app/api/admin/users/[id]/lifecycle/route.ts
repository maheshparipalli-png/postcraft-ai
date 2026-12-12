import { NextResponse } from "next/server";
import { getAdminAccess } from "@/lib/admin/access";
import { createAdminClient } from "@/lib/supabase/admin";
import { lifecycleRequest, lifecycleFailure, validUserId } from "@/lib/admin/account-lifecycle";

export const dynamic = "force-dynamic";

export async function POST(request: Request, { params }: { params: Promise<{id:string}> }) {
  const access = await getAdminAccess();
  if (!access.authenticated) return NextResponse.json({error:"Authentication required"},{status:401});
  if (access.role !== "super_admin" || !access.user) return NextResponse.json({error:"Super admin access required"},{status:403});
  const { id } = await params;
  if (!validUserId(id)) return NextResponse.json({error:"Invalid user ID"},{status:400});
  const input = lifecycleRequest(await request.json().catch(() => null));
  if (!input) return NextResponse.json({error:"Select an action, provide a reason and confirm any deletion."},{status:400});
  const admin = createAdminClient();
  const { data, error } = await admin.rpc("admin_manage_account_lifecycle", {
    p_actor: access.user.id, p_target: id, p_action: input.action, p_reason: input.reason, p_retention_days: input.retentionDays,
  });
  if (error || !data) {
    console.error("Account lifecycle action failed", { code: error?.code });
    return NextResponse.json({error:"Could not update the account. No action was confirmed; refresh before retrying."},{status:503});
  }
  if (!data.ok) {
    const failure = lifecycleFailure(data.error);
    return NextResponse.json({error:failure.message},{status:failure.status});
  }
  return NextResponse.json({ok:true,status:data.status});
}

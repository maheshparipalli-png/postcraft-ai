import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { isAccountLifecycleJob } from "@/lib/admin/lifecycle-job";
import { removeAccountGeneratedImages } from "@/lib/admin/purge-assets";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(request: Request) {
  if (!isAccountLifecycleJob(request)) return NextResponse.json({error:"Job authorization required"},{status:403});
  const admin = createAdminClient();
  const { data: archived, error: archiveError } = await admin.rpc("archive_expired_trials");
  if (archiveError) {
    console.error("Account archive job failed", {code:archiveError.code});
    return NextResponse.json({error:"Account archive job failed"},{status:503});
  }
  const claim = randomUUID();
  const {data: due,error: claimError} = await admin.rpc("claim_due_account_purges",{p_claim:claim,p_limit:10});
  if (claimError) {
    console.error("Account purge claim failed", {code:claimError.code});
    return NextResponse.json({error:"Account deletion claim failed",archived},{status:503});
  }
  let deleted = 0, blocked = 0;
  for (const {user_id: id} of due ?? []) {
    try {
      // The claim is exclusive; restoration and billing are blocked while purging.
      await removeAccountGeneratedImages(admin,id);
      const {error} = await admin.auth.admin.deleteUser(id, false);
      if (error) throw new Error("Auth deletion requires review");
      deleted++;
      const {error:auditError} = await admin.from("admin_audit_logs").insert({
        admin_user_id:null,target_user_id:null,target_user_ref:id,action:"account_permanently_deleted",reason:"Recycle bin retention elapsed",metadata:{claim},
      });
      if (auditError) console.error("Account purge completion audit failed", {code:auditError.code});
    } catch {
      blocked++;
      const {error} = await admin.rpc("release_account_purge",{p_target:id,p_claim:claim,p_reason:"Deletion incomplete; automatic retry or administrator review required"});
      if (error) console.error("Account purge failure record unavailable", {code:error.code});
    }
  }
  console.info("Account lifecycle maintenance", {archived,deleted,blocked});
  return NextResponse.json({archived,deleted,blocked},{status:blocked?503:200,headers:{"Cache-Control":"no-store"}});
}

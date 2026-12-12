import test from "node:test";
import assert from "node:assert/strict";
import { lifecycleRequest, inactiveAccountAccess, DEFAULT_RECOVERY_DAYS, validUserId } from "./account-lifecycle.ts";
import { isAccountLifecycleJob } from "./lifecycle-job.ts";
import { removeAccountGeneratedImages } from "./purge-assets.ts";
test("explicit delete confirmation and permitted retention period are required",()=>{
  assert.equal(DEFAULT_RECOVERY_DAYS,30);
  for(const v of [null,{}, {action:"delete",reason:"test",retentionDays:3}, {action:"delete",reason:"test",retentionDays:0,confirmation:"DELETE"}, {action:"delete",reason:"test",retentionDays:"3",confirmation:"DELETE"}, {action:"delete",reason:" ",retentionDays:30,confirmation:"DELETE"}]) assert.equal(lifecycleRequest(v),null);
  assert.deepEqual(lifecycleRequest({action:"delete",reason:" test ",retentionDays:3,confirmation:"DELETE"}),{action:"delete",reason:"test",retentionDays:3});
  assert.ok(lifecycleRequest({action:"archive",reason:"expired"}));
});
test("archived accounts can resume checkout but cannot restart trials or use product",()=>{
 for(const path of ["/billing","/api/billing/status","/api/billing/create-subscription","/api/billing/verify-subscription"]) assert.equal(inactiveAccountAccess("archived",path),"billing");
 for(const path of ["/api/billing/start-trial","/api/ideas","/admin","/api/admin/users","/workspace"]) assert.equal(inactiveAccountAccess("archived",path),"archived");
});
test("recycle and purge are read-only billing status; suspended remains blocked",()=>{
 for(const status of ["recycle_bin","purging"]) {
  assert.equal(inactiveAccountAccess(status,"/api/billing/status"),"billing");
  for(const path of ["/api/billing/create-subscription","/api/billing/verify-subscription","/api/billing/start-trial","/api/ideas"]) assert.equal(inactiveAccountAccess(status,path),"recycle");
 }
 assert.equal(inactiveAccountAccess("suspended","/billing"),"blocked");
 assert.equal(inactiveAccountAccess("active","/api/ideas"),"normal");
});
test("job requires the exact cron secret and GET",t=>{
 const original=process.env.CRON_SECRET;t.after(()=>{if(original===undefined) delete process.env.CRON_SECRET;else process.env.CRON_SECRET=original});
 process.env.CRON_SECRET="fixture-123";
 const request=(method,auth)=>({method,headers:new Headers(auth?{authorization:auth}:{})});
 assert.equal(isAccountLifecycleJob(request("GET","Bearer fixture-123")),true);
 for(const r of [request("POST","Bearer fixture-123"),request("GET"),request("GET","Bearer wrong")]) assert.equal(isAccountLifecycleJob(r),false);
 delete process.env.CRON_SECRET;assert.equal(isAccountLifecycleJob(request("GET","Bearer fixture-123")),false);
});
test("purge deletes only verified generated image paths for the selected user",async()=>{
 const id="00000000-0000-0000-0000-000000000001",removed=[];
 const admin={storage:{from(bucket){assert.equal(bucket,"postcraft-images");return {async list(path){if(path===id)return {data:[{id:null,name:"2026-12-12"}],error:null};assert.equal(path,id+"/2026-12-12");return {data:[{id:"asset",name:"image.png"}],error:null}},async remove(paths){removed.push(...paths);return {error:null}}}}}};
 assert.equal(await removeAccountGeneratedImages(admin,id),1);
 assert.deepEqual(removed,[id+"/2026-12-12/image.png"]);
 assert.equal(validUserId("../other-user"),false);
 await assert.rejects(removeAccountGeneratedImages(admin,"../other-user"),/Invalid storage owner/);
});

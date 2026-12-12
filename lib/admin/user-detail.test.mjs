import test from "node:test";
import assert from "node:assert/strict";
import { adminUserDetailErrorMessage, loadSuperAdminUserDetails } from "./user-detail.ts";

function fixture(failingTable) {
  const tables = [];
  const predicates = [];
  const allowed = ["postcraft_schedules", "postcraft_publications", "postcraft_daily_drafts", "admin_audit_logs"];
  const id = "test-user";
  const client = {
    from(table) {
      tables.push(table);
      assert.ok(allowed.includes(table), `Unexpected retired table: ${table}`);
      const result = { data: table === "postcraft_schedules" ? null : [], error: table === failingTable ? { code: "PGRST205" } : null };
      const query = {
        select() { return this; },
        eq(field, value) { predicates.push([table, field, value]); return this; },
        order() { return this; },
        maybeSingle() { return Promise.resolve(result); },
        limit() { return Promise.resolve(result); },
      };
      return query;
    },
    auth: { admin: { getUserById(userId) { assert.equal(userId, id); return Promise.resolve({ data: { user: { email: "example@example.invalid" } }, error: null }); } } },
  };
  return { client, id, tables, predicates, allowed };
}

test("admin user detail does not depend on retired CommentCraft tables", async () => {
  const f = fixture();
  const result = await loadSuperAdminUserDetails(f.client, f.id);
  assert.equal(result.ok, true);
  assert.deepEqual(f.tables, f.allowed);
  assert.equal(result.details.email, "example@example.invalid");
  assert.deepEqual(result.details.publications, []);
  assert.ok(f.predicates.some(([table, field, value]) => table === "admin_audit_logs" && field === "target_user_id" && value === f.id));
  assert.ok(f.predicates.some(([table, field, value]) => table === "postcraft_publications" && field === "publish_status" && value === "published"));
  for (const table of f.allowed.filter(t => t !== "admin_audit_logs")) assert.ok(f.predicates.some(([name, field, value]) => name === table && field === "user_id" && value === f.id));
});

test("a failed current detail query is reported as a server lookup failure", async () => {
  const f = fixture("postcraft_daily_drafts");
  assert.deepEqual(await loadSuperAdminUserDetails(f.client, f.id), { ok: false, section: "drafts", code: "PGRST205" });
  assert.match(adminUserDetailErrorMessage(500), /Could not load/);
  assert.doesNotMatch(adminUserDetailErrorMessage(500), /not found/i);
});

test("only an actual 404 is shown as user not found", () => {
  assert.match(adminUserDetailErrorMessage(404), /User not found/);
  assert.match(adminUserDetailErrorMessage(401), /sign in again/);
  assert.match(adminUserDetailErrorMessage(403), /permission/);
  assert.match(adminUserDetailErrorMessage(400), /invalid/);
  assert.match(adminUserDetailErrorMessage(), /try again/);
});

import test from "node:test";
import assert from "node:assert/strict";
import { personalAngleId, verifyPersonalAngle } from "./personal-angle.ts";
import { createRefreshGuard, isIdeaRadarJob } from "./refresh-job.ts";

const key = "fixture-only";
const previousRefreshSecret = process.env.IDEA_RADAR_REFRESH_SECRET;
process.env.IDEA_RADAR_REFRESH_SECRET = key;

const angle = { angle: "Scoped creative output", why: "Fixture", evidence: "Fixture source" };

test("two users cannot use each other's generated angle IDs", () => {
  const first = personalAngleId("user-1", "idea", angle, key, 0);
  const second = personalAngleId("user-2", "idea", { ...angle, angle: "Second user" }, key, 0);
  assert.deepEqual(verifyPersonalAngle(first, "user-1", "idea", key, 1), angle);
  assert.equal(verifyPersonalAngle(first, "user-2", "idea", key, 1), null);
  assert.equal(verifyPersonalAngle(second, "user-1", "idea", key, 1), null);
  assert.equal(verifyPersonalAngle(first, "user-1", "different-idea", key, 1), null);
  assert.equal(verifyPersonalAngle(first, "user-1", "idea", key, 30 * 60_000), null);
  assert.equal(verifyPersonalAngle(first.replace(/^personal\../, "personal.X"), "user-1", "idea", key, 1), null);
});

test("subscriber, wrong credentials, and wrong HTTP method cannot authorize maintenance", () => {
  const request = (method, authorization) => ({ method, headers: new Headers(authorization ? { authorization } : {}) });
  try {
    delete process.env.IDEA_RADAR_REFRESH_SECRET;
    assert.equal(isIdeaRadarJob(request("POST")), false);
    assert.equal(isIdeaRadarJob(request("POST", "Bearer wrong")), false);
    assert.equal(isIdeaRadarJob(request("GET", "Bearer " + key)), false);
    process.env.IDEA_RADAR_REFRESH_SECRET = key;
    assert.equal(isIdeaRadarJob(request("POST", "Bearer " + key)), true);
  } finally {
    if (previousRefreshSecret === undefined) delete process.env.IDEA_RADAR_REFRESH_SECRET;
    else process.env.IDEA_RADAR_REFRESH_SECRET = previousRefreshSecret;
  }
});

test("concurrent maintenance is skipped and a failed run can be retried", async () => {
  const run = createRefreshGuard();
  const barrier = Promise.withResolvers();
  let attempts = 0;
  const first = run(async () => {
    attempts += 1;
    await barrier.promise;
    throw new Error("partial failure");
  });
  assert.equal(await run(async () => { attempts += 1; }), null);
  barrier.resolve();
  await assert.rejects(first, /partial failure/);
  assert.equal(await run(async () => { attempts += 1; return "recovered"; }), "recovered");
  assert.equal(attempts, 2);
});

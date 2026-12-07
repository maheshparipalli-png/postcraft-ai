import test from "node:test";
import assert from "node:assert/strict";
import { isIdeaRadarJob } from "./refresh-job.ts";

const previous = process.env.CRON_SECRET;
process.env.CRON_SECRET = "test-cron-secret";

test("Idea Radar cron accepts only an authenticated GET or POST request", () => {
  const cronGet = new Request("https://example.test/api/ideas/refresh", {
    method: "GET",
    headers: { authorization: "Bearer test-cron-secret" },
  });
  const cronPost = new Request("https://example.test/api/ideas/refresh", {
    method: "POST",
    headers: { authorization: "Bearer test-cron-secret" },
  });
  const untrusted = new Request("https://example.test/api/ideas/refresh", {
    method: "GET",
    headers: { authorization: "Bearer wrong-secret" },
  });
  assert.equal(isIdeaRadarJob(cronGet), true);
  assert.equal(isIdeaRadarJob(cronPost), true);
  assert.equal(isIdeaRadarJob(untrusted), false);
  if (previous === undefined) delete process.env.CRON_SECRET;
  else process.env.CRON_SECRET = previous;
});

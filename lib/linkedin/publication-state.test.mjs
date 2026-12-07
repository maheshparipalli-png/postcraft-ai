import assert from "node:assert/strict";
import test from "node:test";
import { activePublicationStatuses, failedReservationStatus, isPublicationComplete, linkedinResponseIsUncertain, publicationDuplicateMessage } from "./publication-state.ts";

test("only unresolved and completed publication reservations block duplicates", () => {
  assert.deepEqual(activePublicationStatuses, ["publishing", "published", "uncertain"]);
  assert.equal(activePublicationStatuses.includes("failed"), false);
});

test("duplicate guidance distinguishes a published item from an ambiguous attempt", () => {
  assert.match(publicationDuplicateMessage("published"), /already been published/i);
  assert.match(publicationDuplicateMessage("publishing"), /check your LinkedIn profile before retrying/i);
  assert.match(publicationDuplicateMessage("uncertain"), /check your LinkedIn profile before retrying/i);
});

test("pre-post failures release a reservation while post-request failures stay blocked", () => {
  assert.equal(failedReservationStatus(false), "failed");
  assert.equal(failedReservationStatus(true), "uncertain");
});

test("timeouts and server errors keep a reservation blocked", () => {
  assert.equal(linkedinResponseIsUncertain(408), true);
  assert.equal(linkedinResponseIsUncertain(429), false);
  assert.equal(linkedinResponseIsUncertain(500), true);
});

test("only a confirmed published status counts as complete", () => {
  assert.equal(isPublicationComplete("published"), true);
  assert.equal(isPublicationComplete("publishing"), false);
  assert.equal(isPublicationComplete("uncertain"), false);
  assert.equal(isPublicationComplete(null), false);
});

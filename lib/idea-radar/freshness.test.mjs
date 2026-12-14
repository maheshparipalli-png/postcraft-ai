import test from "node:test";
import assert from "node:assert/strict";
import { getIdeaRadarFreshnessWindow, isFreshIdeaRadarItem, isFreshIdeaRadarPublication, IDEA_RADAR_CURRENT_MAX_AGE_DAYS } from "./freshness.ts";

const now = Date.parse("2026-12-14T03:30:00.000Z"); // 09:00 in Asia/Kolkata
const item = (published_at, feed_item_id = "feed-1") => ({
  feed_item_id, published_at, created_at: "2026-12-06T00:00:00.000Z",
});

test("Idea Radar current stories use the current India date and two preceding dates", () => {
  assert.equal(IDEA_RADAR_CURRENT_MAX_AGE_DAYS, 3);
  assert.deepEqual(getIdeaRadarFreshnessWindow(now), {
    start: "2026-12-11T18:30:00.000Z",
    end: "2026-12-14T03:30:00.000Z",
  });
  assert.equal(isFreshIdeaRadarPublication("2026-12-11T18:30:00.000Z", now), true); // 12 Dec 00:00 IST
  assert.equal(isFreshIdeaRadarPublication("2026-12-12T12:00:00.000Z", now), true); // 12 Dec
  assert.equal(isFreshIdeaRadarPublication("2026-12-13T12:00:00.000Z", now), true); // 13 Dec
  assert.equal(isFreshIdeaRadarPublication("2026-12-14T03:30:00.000Z", now), true); // 14 Dec
});

test("stories older than the three India calendar dates are excluded", () => {
  assert.equal(isFreshIdeaRadarPublication("2026-12-11T18:29:59.999Z", now), false); // 11 Dec 23:59:59 IST
  assert.equal(isFreshIdeaRadarPublication("2026-12-07T00:00:00.000Z", now), false);
});

test("future-dated stories and evergreen items are excluded from Current", () => {
  assert.equal(isFreshIdeaRadarPublication("2026-12-14T18:30:00.000Z", now), false);
  assert.equal(isFreshIdeaRadarItem(item(null, null), now), false);
  assert.equal(isFreshIdeaRadarItem(item(null), now), false);
  assert.equal(isFreshIdeaRadarItem(item("not-a-date"), now), false);
});

test("current feed requires a source-backed feed item in the date window", () => {
  assert.equal(isFreshIdeaRadarItem(item("2026-12-11T18:30:00.000Z"), now), true);
  assert.equal(isFreshIdeaRadarItem(item("2026-12-07T00:00:00.000Z"), now), false);
});

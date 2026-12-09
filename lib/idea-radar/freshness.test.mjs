import test from "node:test";
import assert from "node:assert/strict";
import { isFreshIdeaRadarItem, IDEA_RADAR_CURRENT_MAX_AGE_DAYS } from "./freshness.ts";

const now = Date.parse("2026-12-07T00:00:00.000Z");
const item = (published_at, feed_item_id = "feed-1") => ({
  feed_item_id,
  published_at,
  created_at: "2026-12-06T00:00:00.000Z",
});

test("Idea Radar current stories use a 7-day source publication window", () => {
  assert.equal(IDEA_RADAR_CURRENT_MAX_AGE_DAYS, 7);
  assert.equal(isFreshIdeaRadarItem(item("2026-12-01T00:00:00.000Z"), now), true);
  assert.equal(isFreshIdeaRadarItem(item("2026-11-29T23:59:59.999Z"), now), false);
});

test("evergreen ideas remain available regardless of publication date", () => {
  assert.equal(isFreshIdeaRadarItem(item(null, null), now), true);
});

test("current stories without a valid publication date fail closed", () => {
  assert.equal(isFreshIdeaRadarItem(item(null), now), false);
  assert.equal(isFreshIdeaRadarItem(item("not-a-date"), now), false);
});

test("future-dated reporting is excluded", () => {
  assert.equal(isFreshIdeaRadarItem(item("2026-12-08T00:00:00.000Z"), now), false);
});

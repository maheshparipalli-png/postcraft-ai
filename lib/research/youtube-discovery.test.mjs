import test from "node:test";
import assert from "node:assert/strict";
import { parseYouTubeRelativePublishedDate, isRecentYouTubePublication, YOUTUBE_DISCOVERY_MAX_AGE_DAYS } from "./youtube-freshness.mjs";
const now = Date.parse("2026-12-11T12:00:00.000Z");
test("parses supported relative YouTube dates", () => { assert.equal(parseYouTubeRelativePublishedDate("3 hours ago", now), new Date(now - 10800000).toISOString()); assert.equal(parseYouTubeRelativePublishedDate("2 days ago", now), new Date(now - 172800000).toISOString()); });
test("does not invent unknown publication dates", () => { assert.equal(parseYouTubeRelativePublishedDate("Premiered Dec 1, 2026", now), ""); assert.equal(parseYouTubeRelativePublishedDate("", now), ""); });
test("enforces a strict three-day current-content window", () => { assert.equal(YOUTUBE_DISCOVERY_MAX_AGE_DAYS, 3); assert.equal(isRecentYouTubePublication(new Date(now - 2 * 86400000).toISOString(), now), true); assert.equal(isRecentYouTubePublication(new Date(now - 4 * 86400000).toISOString(), now), false); assert.equal(isRecentYouTubePublication(new Date(now - 7 * 86400000).toISOString(), now), false); assert.equal(isRecentYouTubePublication(new Date(now + 60000).toISOString(), now), false); assert.equal(isRecentYouTubePublication("", now), false); });

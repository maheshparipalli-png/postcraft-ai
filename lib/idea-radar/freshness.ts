export const IDEA_RADAR_CURRENT_MAX_AGE_DAYS = 3;
const INDIA_TIME_ZONE = "Asia/Kolkata";
const INDIA_OFFSET_MS = 330 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
export type IdeaRadarDatedItem = { feed_item_id: string | null; published_at: string | null; created_at: string };
/** Current India date plus the two preceding calendar dates. */
export function getIdeaRadarFreshnessWindow(now = Date.now()) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: INDIA_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(now));
  const part = (type: string) => Number(parts.find(item => item.type === type)?.value);
  const indiaTodayUtc = Date.UTC(part("year"), part("month") - 1, part("day"));
  const start = new Date(indiaTodayUtc - 2 * DAY_MS - INDIA_OFFSET_MS);
  return { start: start.toISOString(), end: new Date(now).toISOString() };
}
export function isFreshIdeaRadarPublication(value: string | null, now = Date.now()): boolean {
  const publishedAt = Date.parse(value || "");
  if (!Number.isFinite(publishedAt)) return false;
  const { start } = getIdeaRadarFreshnessWindow(now);
  return publishedAt >= Date.parse(start) && publishedAt <= now + 60_000;
}
/** Only source-backed items in the active three-day window appear in Current. */
export function isFreshIdeaRadarItem<T extends IdeaRadarDatedItem>(item: T, now = Date.now()): boolean {
  return Boolean(item.feed_item_id) && isFreshIdeaRadarPublication(item.published_at, now);
}

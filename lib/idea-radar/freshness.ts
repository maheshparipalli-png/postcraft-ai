export const IDEA_RADAR_CURRENT_MAX_AGE_DAYS = 7;

const MAX_AGE_MS = IDEA_RADAR_CURRENT_MAX_AGE_DAYS * 24 * 60 * 60 * 1000;

export type IdeaRadarDatedItem = {
  feed_item_id: string | null;
  published_at: string | null;
  created_at: string;
};

/**
 * Keep the main feed focused on timely reporting while leaving evergreen ideas
 * and user-saved older stories available.
 */
export function isFreshIdeaRadarItem<T extends IdeaRadarDatedItem>(item: T, now = Date.now()): boolean {
  if (!item.feed_item_id) return true;
  const publishedAt = Date.parse(item.published_at || "");
  if (!Number.isFinite(publishedAt)) return false;
  return publishedAt <= now + 60_000 && publishedAt >= now - MAX_AGE_MS;
}

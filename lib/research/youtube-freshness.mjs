export const YOUTUBE_DISCOVERY_MAX_AGE_DAYS = 3;

export function parseYouTubeRelativePublishedDate(label, now = Date.now()) {
  const match = label.trim().toLowerCase().match(/^([0-9]+)[ ]+(minute|hour|day|week|month|year)s?[ ]+ago$/);
  if (!match) return "";
  const amount = Number(match[1]);
  const unitMs = { minute: 60_000, hour: 3_600_000, day: 86_400_000, week: 604_800_000, month: 2_592_000_000, year: 31_536_000_000 };
  return new Date(now - amount * unitMs[match[2]]).toISOString();
}

export function isRecentYouTubePublication(publishedAt, now = Date.now()) {
  const timestamp = Date.parse(publishedAt);
  return Number.isFinite(timestamp) && timestamp <= now && timestamp >= now - YOUTUBE_DISCOVERY_MAX_AGE_DAYS * 86_400_000;
}

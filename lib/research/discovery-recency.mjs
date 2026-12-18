export function getDiscoveryRecencyBoost(publishedAt, now = Date.now()) {
  const timestamp = Date.parse(publishedAt);
  if (!Number.isFinite(timestamp) || timestamp > now) return -10_000;
  const ageHours = (now - timestamp) / 3_600_000;
  if (ageHours <= 24) return 120;
  if (ageHours <= 72) return 80;
  if (ageHours <= 168) return 40;
  return 0;
}

export function discoveryRank(item, now = Date.now()) {
  return (item.score ?? 0) + getDiscoveryRecencyBoost(item.publishedAt, now);
}

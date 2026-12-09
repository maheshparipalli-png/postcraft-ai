export type Platform = "youtube" | "hacker-news" | "x" | "instagram";
export type Metrics = { views?: number; likes?: number; comments?: number; reposts?: number; points?: number };
export type SocialSignal = {
  id: string; platform: Platform; title: string; summary: string; creator: string;
  url: string; discussionUrl?: string; publishedAt: string; observedAt: string;
  metrics: Metrics; evidence: "publisher-excerpt" | "platform-text" | "metadata"; metricSource: string;
};
export const SOCIAL_PUBLICATION_MAX_AGE_DAYS: Record<Platform, number> = {
  "youtube": 7,
  "hacker-news": 3,
  "x": 3,
  "instagram": 3,
};
export const SOCIAL_OBSERVATION_MAX_AGE_HOURS = 48;
const DAY_MS = 86400000;

/** A newly fetched metric must not disguise an old post, or an old stored snapshot. */
export function isCurrentSocialSignal(signal: SocialSignal, now = Date.now()) {
  const published = Date.parse(signal.publishedAt);
  const observed = Date.parse(signal.observedAt);
  return Number.isFinite(published) && Number.isFinite(observed)
    && published <= now + 60_000 && observed <= now + 60_000 && observed >= published
    && now - published <= SOCIAL_PUBLICATION_MAX_AGE_DAYS[signal.platform] * DAY_MS
    && now - observed <= SOCIAL_OBSERVATION_MAX_AGE_HOURS * 3600000;
}

/** Do not put headline-only, link-only or tag-only records in the publishing shortlist. */
export function hasUsableSocialSummary(signal: SocialSignal) {
  if (/video discovered from youtube search|transcript verification is required before drafting/i.test(signal.summary)) return false;
  const summary = plainText(signal.summary, 1800)
    .replace(/https?:\/\/\S+/gi, " ").replace(/(^|\s)[#@]\S+/g, " ")
    .replace(/\s+/g, " ").trim();
  if (summary.toLocaleLowerCase() === plainText(signal.title).toLocaleLowerCase()) return false;
  const platformOnly = signal.platform === "instagram" || signal.platform === "x"
    || (signal.platform === "hacker-news" && signal.url === signal.discussionUrl);
  return Boolean(publicHttpUrl(signal.url)) && summary.length >= (platformOnly ? 180 : 80)
    && summary.split(/\s+/).length >= 8;
}

export function deduplicateSocialSignals(signals: SocialSignal[]) {
  const seen = new Set<string>();
  return signals.filter(signal => {
    const url = publicHttpUrl(signal.url);
    if (!url) return false;
    const parsed = new URL(url);
    parsed.hash = "";
    for (const key of [...parsed.searchParams.keys()]) {
      if (/^utm_|^(fbclid|gclid|igsh|si)$/i.test(key)) parsed.searchParams.delete(key);
    }
    parsed.searchParams.sort();
    const keys = [signal.platform + ":" + signal.id, parsed.href.replace(/\/$/, "")];
    if (keys.some(key => seen.has(key))) return false;
    for (const key of keys) seen.add(key);
    return true;
  });
}

export function parseRecordedViews(value: string): number | undefined {
  const match = value.match(/\b([\d,.]+)\s*([KMB])?\s+views\b/i);
  if (!match) return undefined;
  const count = Number(match[1].replace(/,/g, "")) * ({ K: 1000, M: 1e6, B: 1e9 }[match[2]?.toUpperCase() || ""] || 1);
  return Number.isFinite(count) && count >= 0 ? Math.round(count) : undefined;
}
export function socialActivity(signal: SocialSignal, now = Date.now()) {
  const date = Date.parse(signal.publishedAt);
  if (!Number.isFinite(date)) return null;
  const observed = Date.parse(signal.observedAt);
  if (!Number.isFinite(observed) || observed < date || observed > now + 60_000) return null;
  const age = Math.max(1, (observed-date)/3_600_000);
  const m = signal.metrics;
  const weights = signal.platform === "youtube" ? [m.views, m.comments, m.likes] : signal.platform === "hacker-news" ? [m.points, m.comments] : [m.likes, m.comments, m.reposts];
  if (!weights.some(v => typeof v === "number")) return null;
  // A single observed count is not measured growth. Estimate activity per hour within one platform.
  return weights.reduce<number>((sum, v, index) => sum + (typeof v === "number" ? Math.log1p(v/age) * (index === 1 ? 1.4 : 1) : 0), 0);
}
export function rankSocialSignals(signals: SocialSignal[], now = Date.now()) {
  const platformMax = new Map<Platform, number>();
  for (const item of signals) { const activity = socialActivity(item, now); if (activity !== null) platformMax.set(item.platform, Math.max(platformMax.get(item.platform) || 0, activity)); }
  return signals.map(item => {
    const activity = socialActivity(item, now);
    const max = platformMax.get(item.platform) || 0;
    return { ...item, relativeActivity: activity === null || !max ? null : Math.round(100 * activity/max) };
  }).sort((a,b) => (b.relativeActivity ?? -1) - (a.relativeActivity ?? -1));
}
function decodeSourceEntities(value: string) {
  let decoded = value;
  for (let pass = 0; pass < 3; pass += 1) {
    const next = decoded
      .replace(/&amp;/gi, "&").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">")
      .replace(/&quot;/gi, '"' ).replace(/&apos;|&#39;/gi, "'").replace(/&nbsp;/gi, " ")
      .replace(/&#(x[\da-f]+|\d+);/gi, (_entity, code: string) => {
        const point = code[0].toLowerCase() === "x" ? Number.parseInt(code.slice(1), 16) : Number.parseInt(code, 10);
        try { return Number.isFinite(point) && point >= 0 && point <= 0x10ffff ? String.fromCodePoint(point) : " "; }
        catch { return " "; }
      });
    if (next === decoded) break;
    decoded = next;
  }
  return decoded;
}
export function plainText(value: unknown, max = 2500) {
  if (typeof value !== "string") return "";
  return decodeSourceEntities(value.replace(/<[^>]*>/g, " ")).replace(/\uFFFD/g, "").replace(/\s+/g, " ").trim().slice(0, max);
}
export function publicHttpUrl(value: unknown): string {
  try { const u=new URL(String(value)); return ["http:", "https:"].includes(u.protocol) && !u.username && !u.password ? u.href : ""; } catch { return ""; }
}

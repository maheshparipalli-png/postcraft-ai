export type ProviderItem = {
  title: string;
  snippet: string;
  url: string;
  [key: string]: unknown;
};

const promotionalPatterns = [
  /\bfollow and like (?:for|to)\b/i,
  /\bfollow (?:me|us) and like\b/i,
  /\blike and follow (?:for|to)\b/i,
  /\breply\s+(?:with\s+|the word\s+)?(?:demo|yes|info)\b/i,
  /\bdm me\b/i,
  /\bbook a (?:free )?(?:call|demo)\b/i,
  /\bschedule a (?:free )?(?:call|meeting|demo)\b/i,
  /\bjoin my (?:webinar|newsletter|course)\b/i,
  /\bsubscribe to my newsletter\b/i,
  /\blimited time offer\b/i,
];

function normalizedTitle(value: string) {
  return value
    .normalize("NFKC")
    .toLocaleLowerCase()
    .replace(/&amp;/g, "and")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/#[\p{L}\p{N}_-]+/gu, " ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Remove obvious engagement bait and repeated headlines while preserving short news titles. */
export function filterProfessionalProviderItems<T extends ProviderItem>(items: T[]) {
  const seenUrls = new Set<string>();
  const seenTitles = new Set<string>();
  return items.filter((item) => {
    const text = `${item.title} ${item.snippet}`;
    const hashtagCount = (text.match(/#[\p{L}\p{N}_-]+/gu) ?? []).length;
    if (hashtagCount > 14 || promotionalPatterns.some((pattern) => pattern.test(text))) return false;

    const url = item.url.trim().replace(/[?#].*$/, "").replace(/\/$/, "").toLocaleLowerCase();
    const title = normalizedTitle(item.title);
    if (!url || seenUrls.has(url) || (title.length >= 28 && seenTitles.has(title))) return false;
    seenUrls.add(url);
    if (title.length >= 28) seenTitles.add(title);
    return true;
  });
}

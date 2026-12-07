const allowedHashtag = /^[A-Za-z0-9_]{1,30}$/;

export function getInstagramConfig(env = process.env) {
  const token = env.INSTAGRAM_ACCESS_TOKEN?.trim() || "";
  const userId = env.INSTAGRAM_USER_ID?.trim() || "";
  const hashtags = (env.INSTAGRAM_RADAR_HASHTAGS || "")
    .split(/[\s,]+/)
    .map((value) => value.replace(/^#/, ""))
    .filter((value) => allowedHashtag.test(value));
  const unique = new Map();
  for (const value of hashtags) if (!unique.has(value.toLowerCase())) unique.set(value.toLowerCase(), value);
  const uniqueHashtags = [...unique.values()].slice(0, 4);
  const graphVersion = env.INSTAGRAM_GRAPH_API_VERSION?.trim() || "v27.0";
  return {
    token,
    userId,
    hashtags: uniqueHashtags,
    graphVersion: /^v\d+\.0$/.test(graphVersion) ? graphVersion : "v27.0",
    missing: [
      ...(!token ? ["INSTAGRAM_ACCESS_TOKEN"] : []),
      ...(!userId ? ["INSTAGRAM_USER_ID"] : []),
      ...(!uniqueHashtags.length ? ["INSTAGRAM_RADAR_HASHTAGS"] : []),
    ],
  };
}

export function instagramError(status, providerCode) {
  const error = new Error("Instagram provider request failed");
  error.status = status;
  error.providerCode = providerCode;
  return error;
}

export async function fetchInstagramMedia({ env = process.env, fetchImpl = fetch, now = Date.now() } = {}) {
  const config = getInstagramConfig(env);
  if (config.missing.length) return { configured: false, missing: config.missing, media: [] };

  const request = async (path, params) => {
    const url = new URL(`https://graph.facebook.com/${config.graphVersion}/${path}`);
    for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
    const response = await fetchImpl(url, {
      headers: { Authorization: `Bearer ${config.token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(9500),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok || body?.error) {
      throw instagramError(response.status || 502, body?.error?.code);
    }
    return body;
  };

  const rows = await Promise.all(config.hashtags.map(async (hashtag) => {
    const search = await request("ig_hashtag_search", { user_id: config.userId, q: hashtag });
    const hashtagId = Array.isArray(search?.data) ? search.data[0]?.id : undefined;
    if (!hashtagId || !/^\d+$/.test(String(hashtagId))) return [];
    const top = await request(`${hashtagId}/top_media`, {
      user_id: config.userId,
      fields: "id,caption,comments_count,like_count,media_type,permalink,timestamp",
      limit: "20",
    });
    return (Array.isArray(top?.data) ? top.data : []).flatMap((item) => {
      if (!item?.id || !item?.timestamp || !item?.permalink) return [];
      const publishedAt = Date.parse(item.timestamp);
      if (!Number.isFinite(publishedAt) || publishedAt > now || now - publishedAt > 30 * 86400000) return [];
      return [{ hashtag, ...item }];
    });
  }));

  return { configured: true, missing: [], media: rows.flat() };
}

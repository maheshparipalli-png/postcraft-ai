/**
 * @typedef {"available" | "unavailable" | "not-configured" | "no-results"} ProviderState
 * @param {{platform: string, configured?: boolean, missing?: string[], result?: PromiseSettledResult<unknown>, itemCount?: number, rawCount?: number}} input
 * @returns {{platform: string, status: ProviderState, detail: string}}
 */
export function getSocialProviderStatus({ platform, configured = true, missing = [], result, itemCount = 0, rawCount = itemCount }) {
  if (platform === "instagram") {
    if (!configured) {
      const requirements = missing.length ? missing.join(", ") : "Meta Instagram API access";
      return {
        platform,
        status: "not-configured",
        detail: `Instagram hashtag discovery needs ${requirements}. It searches selected hashtags; it does not provide platform-wide trending topics.`,
      };
    }
    if (result?.status === "rejected") {
      const status = Number(result.reason?.status ?? result.reason?.statusCode);
      const providerCode = Number(result.reason?.providerCode);
      let detail = "Instagram API request failed. Check Meta app access and the connected professional account.";
      if (status === 401 || providerCode === 190) detail = "Meta rejected the Instagram access token. Check INSTAGRAM_ACCESS_TOKEN.";
      else if (status === 403 || providerCode === 200) detail = "The Meta app lacks permission for hashtag search. Check app review and access for the connected Instagram account.";
      else if (status === 429 || providerCode === 80002) detail = "Instagram API rate limits were reached. Try again later or reduce the configured hashtag list.";
      else if (status === 400 || providerCode === 100) detail = "Meta rejected the Instagram account or hashtag configuration. Check INSTAGRAM_USER_ID and INSTAGRAM_RADAR_HASHTAGS.";
      else if (status >= 500) detail = "The Instagram API is temporarily unavailable. Try refreshing later.";
      return { platform, status: "unavailable", detail };
    }
    if (itemCount > 0) return { platform, status: "available", detail: "Instagram API hashtag search" };
    return { platform, status: "no-results", detail: rawCount ? "Instagram returned posts, but none passed the freshness and source-quality checks." : "Instagram is connected, but the selected hashtags returned no recent posts with usable captions." };
  }

  if (platform === "x" && !configured) {
    return {
      platform,
      status: "not-configured",
      detail: "Set X_BEARER_TOKEN in Vercel Production. X API access is usage-based; set a spending limit in the X Developer Console.",
    };
  }

  if (result?.status === "rejected") {
    const status = Number(result.reason?.status ?? result.reason?.statusCode);
    let detail = "The X API request failed. Check the app token and search access.";
    if (status === 400) detail = "X rejected the search query. Check X_RADAR_QUERY and its search operators.";
    else if (status === 401) detail = "X rejected the Bearer token. Check X_BEARER_TOKEN and the app's read access.";
    else if (status === 402) detail = "X requires available API credits or billing setup for this request.";
    else if (status === 403) detail = "The X app is not permitted to use recent search. Check its approved access level.";
    else if (status === 429) detail = "X's rate or usage limit was reached. Check the app's rate limits and spending cap.";
    else if (status >= 500) detail = "The X API is temporarily unavailable. Try refreshing later.";
    return { platform, status: "unavailable", detail };
  }

  if (itemCount > 0) {
    return { platform, status: "available", detail: "X API recent search" };
  }

  return {
    platform,
    status: "no-results",
    detail: rawCount ? "X returned posts, but none passed the freshness and source-quality checks." : "X is connected, but this query returned no recent posts. Adjust X_RADAR_QUERY or retry later.",
  };
}

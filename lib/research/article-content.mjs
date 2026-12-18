function cleanArticleText(value) {
  return value
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&#x27;|&#x0*27;|&#0*39;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#x2F;/gi, "/")
    .replace(/([.!?])(?=[A-Z])/g, "$1 ")
    .replace(/\s+/g, " ")
    .trim();
}

function findArticleBody(value, depth = 0) {
  if (!value || typeof value !== "object" || depth > 8) return "";
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findArticleBody(item, depth + 1);
      if (found) return found;
    }
    return "";
  }

  if (typeof value.articleBody === "string") {
    const body = cleanArticleText(value.articleBody);
    if (body.length >= 200) return body.slice(0, 12000);
  }

  for (const [key, child] of Object.entries(value)) {
    if (key === "articleBody") continue;
    const found = findArticleBody(child, depth + 1);
    if (found) return found;
  }
  return "";
}

/** Extract publisher-authored articleBody text from JSON-LD without treating page chrome as article content. */
export function extractJsonLdArticleBody(html) {
  if (typeof html !== "string" || !html) return "";
  const scripts = html.match(
    /<script[^>]+type=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>/gi,
  );
  if (!scripts) return "";

  for (const script of scripts) {
    const content = script
      .replace(/<script[^>]+type=["']application\/ld\+json["'][^>]*>/i, "")
      .replace(/<\/script>$/i, "")
      .trim();
    try {
      const body = findArticleBody(JSON.parse(content));
      if (body) return body;
    } catch {
      // Ignore malformed JSON-LD blocks and continue to the next one.
    }
  }
  return "";
}

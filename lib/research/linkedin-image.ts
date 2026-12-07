import { publicFetch } from "./public-fetch.ts";

export async function fetchImageDataUrl(imageUrl: string | null, sourceUrl: string | null, fetchSource = publicFetch) {
  const candidates = [imageUrl, sourceUrl].filter(Boolean) as string[];

  for (const candidate of candidates) {
    try {
      let resolvedImageUrl = candidate;

      if (!/^https?:\/\//i.test(candidate) || /\.(html?|php)(?:[?#].*)?$/i.test(candidate)) {
        const pageResponse = await fetchSource(candidate, {
          maxBytes: 2 * 1024 * 1024,
          headers: { "User-Agent": "PostCraft AI/1.0", Accept: "text/html,application/xhtml+xml" },
          signal: AbortSignal.timeout(8000),
        });
        if (!pageResponse.ok) continue;

        const html = await pageResponse.text();
        if (html.length > 2 * 1024 * 1024) continue;

        const match =
          html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["'][^>]*>/i) ||
          html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["'][^>]*>/i) ||
          html.match(/<meta[^>]+name=["']twitter:image["'][^>]+content=["']([^"']+)["'][^>]*>/i) ||
          html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']twitter:image["'][^>]*>/i);

        if (!match?.[1]) continue;
        resolvedImageUrl = new URL(match[1], pageResponse.url || candidate).toString();
      }

      const imageResponse = await fetchSource(resolvedImageUrl, {
        maxBytes: 10 * 1024 * 1024,
        headers: { "User-Agent": "PostCraft AI/1.0", Accept: "image/png,image/jpeg,image/jpg" },
        signal: AbortSignal.timeout(10000),
      });
      if (!imageResponse.ok) continue;

      const contentType = (imageResponse.headers.get("content-type") || "").split(";")[0].toLowerCase();
      if (contentType !== "image/png" && contentType !== "image/jpeg" && contentType !== "image/jpg") continue;

      const bytes = Buffer.from(await imageResponse.arrayBuffer());
      if (!bytes.length || bytes.length > 10 * 1024 * 1024) continue;

      const mimeType = contentType === "image/jpg" ? "image/jpeg" : contentType;
      return `data:${mimeType};base64,${bytes.toString("base64")}`;
    } catch {
      // Try the next candidate; publishing should still work as text if no image is accessible.
    }
  }

  return null;
}

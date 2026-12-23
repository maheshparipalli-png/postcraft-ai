import { getBillingAccess } from "@/lib/billing/access";
import { getRuntimeAIConfig } from "@/lib/ai/config";
import { verifySourceUrl } from "@/lib/research/verify-source";
import { analyze } from "./analyze";
export const runtime = "nodejs";
export const maxDuration = 60;
export async function POST(request: Request) {
  const access = await getBillingAccess();
  if (!access.user || !access.allowed)
    return new Response(null, { status: access.user ? 403 : 401 });
  if (!request.headers.get("content-type")?.startsWith("application/json"))
    return new Response(null, { status: 415 });
  const body = await request.json().catch(() => null);
  const frames = body?.frames;
  const sourceUrl = typeof body?.sourceUrl === "string" ? body.sourceUrl.trim() : "";
  if (
    typeof body?.topic !== "string" ||
    !body.topic.trim() ||
    body.topic.length > 1200 ||
    (body?.sourceUrl !== undefined && (typeof body.sourceUrl !== "string" || body.sourceUrl.length > 2048)) ||
    !Array.isArray(frames) ||
    frames.length > 3 ||
    frames.some(
      (f) =>
        typeof f !== "string" ||
        f.length > 300000 ||
        !/^data:image\/jpeg;base64,[a-zA-Z0-9+/]+=*$/.test(f),
    )
  )
    return new Response(null, { status: 400 });
  let analysisTopic = body.topic;
  if (sourceUrl) {
    try {
      const verified = await verifySourceUrl(sourceUrl, { includeTranscript: false });
      if (verified.content.trim().length >= 200) {
        analysisTopic = [
          "Discovery headline and excerpt:", body.topic,
          `Verified original publisher article: ${verified.title} (${verified.source})`,
          "Article text:", verified.content.slice(0, 12000),
        ].join("\n\n");
      }
    } catch {
      // Some publishers block automated reads; the supplied Trends excerpt remains the fallback source.
    }
  }
  const config = await getRuntimeAIConfig();
  const approved = frames.length
    ? process.env.EXPLAINER_FREE_VISION
    : process.env.EXPLAINER_FREE_TEXT;
  if (
    config?.provider !== "freellmapi" ||
    !config.baseUrl?.startsWith("https://") ||
    !approved
  )
    return new Response(null, { status: 503 });
  const baseUrl = config.baseUrl;
  const result = await analyze(
    approved
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 3),
    frames,
    analysisTopic,
    async (model, content) => {
      const response = await fetch(
        baseUrl.replace(/\/$/, "") + "/chat/completions",
        {
          method: "POST",
          redirect: "error",
          signal: AbortSignal.timeout(15000),
          headers: {
            "Content-Type": "application/json",
            ...(config.apiKey
              ? { Authorization: "Bearer " + config.apiKey }
              : {}),
          },
          body: JSON.stringify({
            model,
            messages: [{ role: "user", content }],
            max_tokens: 900,
          }),
        },
      );
      if (!response.ok) throw Error();
      return (await response.json()).choices[0].message.content;
    },
  );
  return result ? Response.json(result) : new Response(null, { status: 503 });
}

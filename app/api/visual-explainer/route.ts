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
  let config;
  try {
    config = await getRuntimeAIConfig();
  } catch {
    console.error("Visual Explainer AI configuration lookup failed.");
    return Response.json(
      { code: "EXPLAINER_CONFIG_UNAVAILABLE", error: "AI storyboard configuration is temporarily unavailable. You can continue with a manual draft." },
      { status: 503 },
    );
  }
  const approved = frames.length
    ? process.env.EXPLAINER_FREE_VISION
    : process.env.EXPLAINER_FREE_TEXT;
  const approvedModels = (approved || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 3);
  if (
    config?.provider !== "freellmapi" ||
    !config.baseUrl?.startsWith("https://") ||
    !approvedModels.length
  ) {
    console.error("Visual Explainer AI configuration is incomplete.", {
      providerConfigured: Boolean(config?.provider),
      approvedModelConfigured: Boolean(approved),
      secureBaseUrlConfigured: Boolean(config?.baseUrl?.startsWith("https://")),
    });
    return Response.json(
      { code: "EXPLAINER_CONFIG_INCOMPLETE", error: "AI storyboard is not fully configured. You can continue with a manual draft." },
      { status: 503 },
    );
  }
  const baseUrl = config.baseUrl;
  const failures: Array<{ model: string; reason: string; httpStatus?: number }> = [];
  const result = await analyze(
    approvedModels,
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
      if (!response.ok) throw Error(`provider_http_${response.status}`);
      return (await response.json()).choices[0].message.content;
    },
    (failure) => failures.push(failure),
  );
  if (result) return Response.json(result);

  console.error("Visual Explainer AI returned no valid three-scene story.", {
    attemptedModels: failures.length,
    failures: failures.map(({ model, reason, httpStatus }) => ({ model, reason, httpStatus })),
  });
  return Response.json(
    { code: "EXPLAINER_MODEL_UNAVAILABLE", error: "The AI provider did not return a usable three-scene story. You can continue with an editable draft." },
    { status: 503 },
  );
}

import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getRuntimeAIConfig } from "@/lib/ai/config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type MediaUsageResponse = {
  models?: Array<{
    platform?: string;
    modelId?: string;
    displayName?: string;
    quotaLabel?: string | null;
  }>;
};

function gatewayRoot(baseUrl: string) {
  const url = new URL(baseUrl);
  if (url.protocol !== "https:" && url.hostname !== "localhost" && url.hostname !== "127.0.0.1") {
    throw new Error("The configured FreeLLMAPI URL must use HTTPS.");
  }
  url.pathname = url.pathname.replace(/\/+$/, "").replace(/\/v1$/i, "");
  url.search = "";
  url.hash = "";
  return url.toString().replace(/\/$/, "");
}

export async function GET() {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });

    const config = await getRuntimeAIConfig();
    if (!config || config.provider !== "freellmapi" || !config.baseUrl || !config.apiKey) {
      return NextResponse.json({
        status: "not_configured",
        message: "PostCraft is not configured with authenticated FreeLLMAPI access.",
        models: [],
      }, { headers: { "Cache-Control": "no-store" } });
    }

    let response: Response;
    try {
      response = await fetch(`${gatewayRoot(config.baseUrl)}/api/media/usage?modality=video`, {
        method: "GET",
        headers: { Authorization: `Bearer ${config.apiKey}`, Accept: "application/json" },
        cache: "no-store",
        signal: AbortSignal.timeout(12_000),
      });
    } catch {
      return NextResponse.json({
        status: "unreachable",
        message: "FreeLLMAPI could not be reached. No inference request was made.",
        models: [],
      }, { headers: { "Cache-Control": "no-store" } });
    }

    if (!response.ok) {
      const status = response.status === 401 || response.status === 403 ? "authentication_failed" : "unavailable";
      return NextResponse.json({
        status,
        message: status === "authentication_failed"
          ? "FreeLLMAPI rejected the configured credential. No inference request was made."
          : `FreeLLMAPI returned HTTP ${response.status}. No inference request was made.`,
        models: [],
      }, { headers: { "Cache-Control": "no-store" } });
    }

    const payload = await response.json() as MediaUsageResponse;
    const models = Array.isArray(payload.models) ? payload.models.flatMap((model) => {
      if (typeof model.modelId !== "string" || typeof model.platform !== "string") return [];
      return [{
        id: model.modelId,
        name: typeof model.displayName === "string" ? model.displayName : model.modelId,
        platform: model.platform,
        quotaLabel: typeof model.quotaLabel === "string" ? model.quotaLabel : null,
        priceVerifiedFree: false,
        inferenceVerified: false,
      }];
    }) : [];

    return NextResponse.json({
      status: "catalog_checked",
      message: models.length
        ? "Authenticated catalog check passed. Catalog presence does not verify inference availability or zero cost; generation remains disabled."
        : "Authenticated catalog check passed, but no video models are enabled. No inference request was made.",
      models,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Provider check failed.";
    return NextResponse.json({ status: "error", message, models: [] }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}

import { NextResponse } from "next/server";
import { getAdminAccess } from "@/lib/admin/access";
import {
  getPublicAIConfig,
  getRuntimeAIConfig,
  saveAIConfig,
  type AIProviderName,
} from "@/lib/ai/config";
import { createOpenAICompatibleProvider } from "@/lib/ai/openai-compatible";
import { createAnthropicProvider } from "@/lib/ai/anthropic";
import { createOllamaProvider } from "@/lib/ai/ollama";
import { AIProviderError, httpStatusForAIError, userFacingAIError } from "@/lib/ai/errors";
import { getAIBackupStatus, getConfiguredBackupProvider } from "@/lib/ai/failover-config";
import { createFailoverAIProvider } from "@/lib/ai/failover";
import { assertPublicUrl } from "@/lib/research/public-fetch";

const providers: AIProviderName[] = ["ollama", "freellmapi", "openai", "anthropic", "google", "custom"];

type AIConfigRequest = {
  provider?: unknown;
  model?: unknown;
  baseUrl?: unknown;
  apiKey?: unknown;
};

async function validateInput(body: AIConfigRequest) {
  const provider = typeof body.provider === "string" ? body.provider as AIProviderName : undefined;
  const model = typeof body.model === "string" ? body.model.trim() : "";
  const rawBaseUrl = typeof body.baseUrl === "string" ? body.baseUrl.trim() : "";

  if (!provider || !providers.includes(provider)) throw new Error("Invalid AI provider.");
  if (!model) throw new Error("Model is required.");

  if (provider !== "ollama" && provider !== "anthropic" && !rawBaseUrl) {
    throw new Error("Base URL is required for this provider.");
  }

  const baseUrl = provider === "ollama" ? null : rawBaseUrl || null;

  if (baseUrl) {
    let parsed: URL;
    try {
      parsed = new URL(baseUrl);
    } catch {
      throw new Error("Base URL must be a valid URL.");
    }

    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      throw new Error("Base URL must start with http:// or https://");
    }

    await assertPublicUrl(baseUrl);
  }

  return {
    provider,
    model,
    baseUrl,
    apiKey: typeof body.apiKey === "string" ? body.apiKey.trim() : "",
  };
}

export async function GET() {
  const access = await getAdminAccess();
  if (!access.allowed) return NextResponse.json({ error: "Admin access required" }, { status: 403 });

  const config = await getPublicAIConfig();
  return NextResponse.json({ config, backup: getAIBackupStatus(config?.provider) });
}

export async function POST(request: Request) {
  const access = await getAdminAccess();
  if (!access.allowed) return NextResponse.json({ error: "Admin access required" }, { status: 403 });

  try {
    const body = await request.json() as unknown;
    if (!body || typeof body !== "object") throw new Error("Invalid request body.");

    const input = await validateInput(body as AIConfigRequest);
    const existing = await getPublicAIConfig();

    if (
      input.provider !== "ollama" &&
      !input.apiKey &&
      !(existing?.provider === input.provider && existing.apiKeyConfigured)
    ) {
      throw new Error("API key is required when configuring or switching to this provider.");
    }

    const saved = await saveAIConfig(input);

    await adminAudit(access.user!.id, "ai_config_updated", {
      provider: saved.provider,
      model: saved.model,
      base_url: saved.base_url,
    });

    return NextResponse.json({
      ok: true,
      config: {
        id: saved.id,
        provider: saved.provider,
        baseUrl: saved.base_url,
        model: saved.model,
        apiKeyConfigured: Boolean(saved.encrypted_api_key),
        isActive: saved.is_active,
        updatedAt: saved.updated_at,
      },
      backup: getAIBackupStatus(saved.provider),
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unable to save AI configuration." },
      { status: 400 },
    );
  }
}

export async function PUT(request: Request) {
  const access = await getAdminAccess();
  if (!access.allowed) return NextResponse.json({ error: "Admin access required" }, { status: 403 });

  try {
    const body = await request.json();
    if (body?.backup === true) {
      const current = await getPublicAIConfig();
      const backup = getConfiguredBackupProvider(current?.provider);
      if (!backup) return NextResponse.json({ error: "No configured backup AI provider is available." }, { status: 409 });
      const startedAt = Date.now();
      // Simulate an outage without affecting the real primary or sending user content.
      const simulatedFailure = async () => { throw new AIProviderError("gateway_unavailable", "Simulated primary outage.", { provider: "Simulated primary" }); };
      const testProvider = createFailoverAIProvider({
        primary: { generateText: simulatedFailure, generateTextStream: simulatedFailure },
        backup: backup.provider,
        primaryName: "Simulated primary",
        backupName: backup.name,
      });
      const result = await testProvider.generateText('Return only the JSON object {"status":"BACKUP_OK"}.', { format: "json", temperature: 0, numPredict: 100, timeoutMs: 20_000 });
      let verified = false;
      try { verified = JSON.parse(result)?.status === "BACKUP_OK"; } catch { /* invalid test response */ }
      if (!verified) throw new AIProviderError("malformed_response", "Backup did not return the expected structured test response.", { provider: backup.name });
      return NextResponse.json({ ok: true, response: "BACKUP_OK", elapsedMs: Date.now() - startedAt, backup: getAIBackupStatus(current?.provider) });
    }
    const input = await validateInput(body);

    let provider;
    if (input.provider === "ollama") {
      provider = createOllamaProvider({ baseUrl: undefined, model: input.model });
    } else {
      const runtime = await getRuntimeAIConfig();
      const apiKey =
        input.apiKey ||
        (runtime?.provider === input.provider && (runtime.baseUrl || null) === (input.baseUrl || null)
          ? runtime.apiKey
          : null) ||
        "";
      if (!apiKey) throw new Error("API key is required to test this provider.");

      if (input.provider === "anthropic") {
        provider = createAnthropicProvider({
          baseUrl: input.baseUrl,
          apiKey,
          model: input.model,
        });
      } else {
        provider = createOpenAICompatibleProvider({
          baseUrl: input.baseUrl!,
          apiKey,
          model: input.model,
          supportsResponseFormat: true,
          fallbackResponseFormat: input.provider === "freellmapi",
          nativeOpenAI: input.provider === "openai" && /^https:\/\/api\.openai\.com(?:\/|$)/i.test(input.baseUrl!),
          providerLabel:
            input.provider === "freellmapi"
              ? "FreeLLMAPI"
              : input.provider === "openai"
                ? "OpenAI"
                : input.provider === "google"
                  ? "Google"
                  : "Custom provider",
        });
      }
    }

    const startedAt = Date.now();
    // Exercise structured JSON mode used by PostCraft generation flows, not only a plain-text ping.
    const result = await provider.generateText(
      'Return only this JSON object: {"status":"CONNECTION_OK"}.',
      { temperature: 0, numPredict: 100, format: "json" },
    );
    let verified = false;
    try { verified = JSON.parse(result)?.status === "CONNECTION_OK"; } catch { /* invalid test response */ }
    if (!verified) throw new AIProviderError("malformed_response", "The provider responded, but did not return the required structured JSON test response.", { provider: input.provider });

    return NextResponse.json({
      ok: true,
      response: "CONNECTION_OK",
      elapsedMs: Date.now() - startedAt,
    });
  } catch (error) {
    console.error("AI connection test failed:", error instanceof Error ? error.message : String(error));
    return NextResponse.json(
      { error: userFacingAIError(error) },
      { status: httpStatusForAIError(error) },
    );
  }
}

async function adminAudit(adminUserId: string, action: string, metadata: Record<string, unknown>) {
  const { createAdminClient } = await import("@/lib/supabase/admin");
  await createAdminClient().from("admin_audit_logs").insert({
    admin_user_id: adminUserId,
    action,
    metadata,
  });
}

import { getRuntimeAIConfig } from "./config";
import { createAnthropicProvider } from "./anthropic";
import { createOpenAICompatibleProvider } from "./openai-compatible";
import { createOllamaProvider } from "./ollama";
import { AIProviderError } from "./errors";
import type { AIProvider } from "./types";
import { getConfiguredBackupProvider, getAIBackupStatus } from "./failover-config";
import { createFailoverAIProvider } from "./failover";

function primaryProvider(config: NonNullable<Awaited<ReturnType<typeof getRuntimeAIConfig>>>): AIProvider {
  switch (config.provider) {
    case "ollama":
      return createOllamaProvider({ baseUrl: config.baseUrl ?? undefined, model: config.model });
    case "anthropic":
      if (!config.apiKey) throw new AIProviderError("missing_api_key", "Anthropic API key is not configured.", { provider: "Anthropic" });
      return createAnthropicProvider({ baseUrl: config.baseUrl, apiKey: config.apiKey, model: config.model });
    case "freellmapi":
    case "openai":
    case "google":
    case "custom": {
      const providerLabel = config.provider === "freellmapi" ? "FreeLLMAPI" : config.provider === "openai" ? "OpenAI" : config.provider === "google" ? "Google" : "Custom provider";
      if (!config.baseUrl) throw new AIProviderError("invalid_config", `${providerLabel} Base URL is not configured.`, { provider: providerLabel });
      if (!config.apiKey) throw new AIProviderError("missing_api_key", `${providerLabel} API key is not configured.`, { provider: providerLabel });
      return createOpenAICompatibleProvider({
        baseUrl: config.baseUrl, apiKey: config.apiKey, model: config.model, providerLabel,
        supportsResponseFormat: true,
        fallbackResponseFormat: config.provider === "freellmapi",
        nativeOpenAI: config.provider === "openai" && /^https:\/\/api\.openai\.com(?:\/|$)/i.test(config.baseUrl),
      });
    }
    default:
      throw new AIProviderError("invalid_config", "Unsupported AI provider configuration.", { provider: "PostCraft AI" });
  }
}

export async function getAIProvider(): Promise<AIProvider> {
  const config = await getRuntimeAIConfig();
  if (!config) throw new AIProviderError("not_configured", "No active AI provider is configured.", { provider: "PostCraft AI" });
  const primary = primaryProvider(config);
  try {
    const backup = getConfiguredBackupProvider(config.provider);
    if (backup) return createFailoverAIProvider({ primary, backup: backup.provider, primaryName: config.provider, backupName: backup.name });
    const status = getAIBackupStatus(config.provider);
    if (status.enabled) console.warn("[PostCraft] ai_provider_backup_not_ready", { provider: status.provider, reason: status.reason });
  } catch {
    console.warn("[PostCraft] ai_provider_backup_not_ready", { reason: "Backup configuration could not be initialized" });
  }
  return primary;
}

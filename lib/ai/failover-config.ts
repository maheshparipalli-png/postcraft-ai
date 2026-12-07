import { createOpenAICompatibleProvider } from "./openai-compatible.ts";
import { createOllamaProvider } from "./ollama.ts";
import type { AIProvider } from "./types";

export type AIBackupStatus = {
  enabled: boolean;
  configured: boolean;
  provider: "openai" | "ollama" | null;
  model: string | null;
  reason: string;
};

/** Only an explicit server configuration enables the backup; never infer it from an image key. */
export function getAIBackupStatus(primaryProvider?: string | null): AIBackupStatus {
  const configured = process.env.AI_FALLBACK_PROVIDER?.trim().toLowerCase();
  if (!configured || configured === "disabled") return { enabled: false, configured: false, provider: null, model: null, reason: "No automatic backup is enabled." };
  if (configured !== "openai" && configured !== "ollama") return { enabled: true, configured: false, provider: null, model: null, reason: "The backup provider setting is invalid." };

  const model = process.env.AI_FALLBACK_MODEL?.trim() || (configured === "ollama" ? process.env.OLLAMA_MODEL?.trim() : undefined) || null;
  if (configured === primaryProvider) return { enabled: true, configured: false, provider: configured, model, reason: "Primary and backup must use different providers." };
  if (primaryProvider && ["ollama", "anthropic"].includes(primaryProvider)) return { enabled: true, configured: false, provider: configured, model, reason: "Automatic backup currently supports OpenAI-compatible primary providers such as FreeLLMAPI." };
  const hasConnection = configured === "openai" ? Boolean(process.env.OPENAI_API_KEY?.trim()) : Boolean(process.env.OLLAMA_BASE_URL?.trim());
  if (!model || !hasConnection) return { enabled: true, configured: false, provider: configured, model, reason: "The backup model or its connection is missing." };
  if (configured === "ollama" && !/^https?:\/\//i.test(process.env.OLLAMA_BASE_URL!.trim())) return { enabled: true, configured: false, provider: configured, model, reason: "The Ollama backup URL is invalid." };

  return { enabled: true, configured: true, provider: configured, model, reason: "Standby for primary provider availability failures." };
}

export function getConfiguredBackupProvider(primaryProvider?: string | null): { provider: AIProvider; name: string } | null {
  const status = getAIBackupStatus(primaryProvider);
  if (!status.configured || !status.model) return null;
  if (status.provider === "openai") return {
    name: "OpenAI",
    provider: createOpenAICompatibleProvider({
      baseUrl: "https://api.openai.com/v1",
      apiKey: process.env.OPENAI_API_KEY!.trim(),
      model: status.model,
      providerLabel: "OpenAI backup",
      nativeOpenAI: true,
      supportsResponseFormat: true,
      maxRetries: 0,
    }),
  };
  if (status.provider === "ollama") return {
    name: "Ollama",
    provider: createOllamaProvider({ baseUrl: process.env.OLLAMA_BASE_URL, model: status.model }),
  };
  return null;
}

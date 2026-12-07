import { AIProviderError, isAIProviderError } from "./errors.ts";
import type { AIProvider, AIGenerateOptions } from "./types";

const retryableAvailabilityErrors = new Set([
  "tunnel_unavailable", "gateway_unavailable", "network", "timeout",
  "rate_limited", "malformed_response", "invalid_json",
]);

export function canFailOver(error: unknown) {
  if (!isAIProviderError(error)) return false;
  return retryableAvailabilityErrors.has(error.kind) ||
    (error.kind === "provider_error" && typeof error.status === "number" && error.status >= 500);
}

type ProviderPair = { primary: AIProvider; backup: AIProvider; primaryName: string; backupName: string };

/** Give the backup a bounded share of the caller's budget; never join two partial streams. */
export function createFailoverAIProvider(pair: ProviderPair): AIProvider {
  function budget(options: AIGenerateOptions) {
    const total = Math.max(1000, Math.min(240_000, options.timeoutMs ?? 240_000));
    // Do not shorten very small health checks just to reserve backup time.
    const reserve = total >= 8000 ? Math.min(30_000, Math.max(4000, Math.floor(total * 0.32))) : 0;
    return { total, primary: Math.max(1000, total - reserve) };
  }

  async function run(prompt: string, options: AIGenerateOptions, onToken?: (token: string) => void) {
    const startedAt = Date.now();
    const limits = budget(options);
    let emitted = false;
    const trackedOnToken = (token: string) => {
      if (token.length) emitted = true;
      onToken?.(token);
    };
    const execute = (provider: AIProvider, timeoutMs: number, backup = false) => {
      const requestOptions = { ...options, timeoutMs, ...(backup ? { numPredict: Math.min(4000, options.numPredict ?? 1000) } : {}) };
      return onToken
        ? provider.generateTextStream(prompt, requestOptions, trackedOnToken)
        : provider.generateText(prompt, requestOptions);
    };

    try {
      return await execute(pair.primary, limits.primary);
    } catch (error) {
      const remaining = limits.total - (Date.now() - startedAt);
      if (emitted || !canFailOver(error) || remaining < 1000) throw error;
      console.info("[PostCraft] ai_provider_failover", {
        primary: pair.primaryName,
        backup: pair.backupName,
        reason: isAIProviderError(error) ? error.kind : "unknown",
      });
      try {
        return await execute(pair.backup, remaining, true);
      } catch (backupError) {
        console.warn("[PostCraft] ai_provider_backup_failed", {
          primary: pair.primaryName,
          backup: pair.backupName,
          reason: isAIProviderError(backupError) ? backupError.kind : "unknown",
        });
        // Do not expose raw upstream response bodies, API keys or prompts.
        throw new AIProviderError("gateway_unavailable", "Both the primary and backup AI providers are temporarily unavailable.", { provider: "PostCraft AI", cause: backupError });
      }
    }
  }

  return {
    generateText(prompt, options = {}) { return run(prompt, options); },
    generateTextStream(prompt, options = {}, onToken) { return run(prompt, options, onToken); },
  };
}

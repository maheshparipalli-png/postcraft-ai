import { isAIProviderError } from "./errors.ts";
import type { AIGenerateOptions, AIProvider } from "./types.ts";

export type AIModality = "text" | "vision" | "image" | "tts" | "stt" | "video";
export type AIUsageStatus = "ok" | "error" | "fallback_ok";

export type AIUsageEvent = {
  userId?: string | null;
  projectId?: string | null;
  feature: string;
  provider: string;
  model: string;
  modality?: AIModality;
  status: AIUsageStatus;
  latencyMs: number;
  tokensIn?: number | null;
  tokensOut?: number | null;
  errorKind?: string | null;
};

export type AIUsageRow = {
  user_id: string | null;
  project_id: string | null;
  feature: string;
  provider: string;
  model: string;
  modality: AIModality;
  status: AIUsageStatus;
  latency_ms: number;
  tokens_in: number | null;
  tokens_out: number | null;
  error_kind: string | null;
};

function clampText(value: string | null | undefined, max: number, fallback: string) {
  const trimmed = typeof value === "string" ? value.trim() : "";
  return (trimmed || fallback).slice(0, max);
}

export function buildAIUsageRow(event: AIUsageEvent): AIUsageRow {
  return {
    user_id: typeof event.userId === "string" && event.userId.trim() ? event.userId.trim() : null,
    project_id: typeof event.projectId === "string" && event.projectId.trim() ? event.projectId.trim() : null,
    feature: clampText(event.feature, 80, "unknown"),
    provider: clampText(event.provider, 60, "unknown"),
    model: clampText(event.model, 160, "unknown"),
    modality: event.modality ?? "text",
    status: event.status,
    latency_ms: Math.max(0, Math.round(Number.isFinite(event.latencyMs) ? event.latencyMs : 0)),
    tokens_in: typeof event.tokensIn === "number" && event.tokensIn >= 0 ? Math.round(event.tokensIn) : null,
    tokens_out: typeof event.tokensOut === "number" && event.tokensOut >= 0 ? Math.round(event.tokensOut) : null,
    error_kind: event.errorKind ? String(event.errorKind).slice(0, 80) : null,
  };
}

export type AIUsageRecorder = (row: AIUsageRow) => Promise<void> | void;

export function instrumentAIProvider(
  provider: AIProvider,
  meta: {
    userId?: string | null;
    projectId?: string | null;
    feature: string;
    providerName: string;
    model: string;
    modality?: AIModality;
  },
  record: AIUsageRecorder,
): AIProvider {
  async function safeRecord(row: AIUsageRow) {
    try {
      await record(row);
    } catch {
      // Telemetry failures must never interrupt content generation.
    }
  }

  async function runWithTelemetry<T>(fn: () => Promise<T>): Promise<T> {
    const startedAt = Date.now();
    try {
      const result = await fn();
      await safeRecord(buildAIUsageRow({
        userId: meta.userId,
        projectId: meta.projectId,
        feature: meta.feature,
        provider: meta.providerName,
        model: meta.model,
        modality: meta.modality ?? "text",
        status: "ok",
        latencyMs: Date.now() - startedAt,
      }));
      return result;
    } catch (error) {
      await safeRecord(buildAIUsageRow({
        userId: meta.userId,
        projectId: meta.projectId,
        feature: meta.feature,
        provider: meta.providerName,
        model: meta.model,
        modality: meta.modality ?? "text",
        status: "error",
        latencyMs: Date.now() - startedAt,
        errorKind: isAIProviderError(error) ? error.kind : "unexpected_error",
      }));
      throw error;
    }
  }

  return {
    generateText(prompt: string, options?: AIGenerateOptions) {
      return runWithTelemetry(() => provider.generateText(prompt, options));
    },
    generateTextStream(prompt: string, options: AIGenerateOptions | undefined, onToken: (token: string) => void) {
      return runWithTelemetry(() => provider.generateTextStream(prompt, options, onToken));
    },
  };
}

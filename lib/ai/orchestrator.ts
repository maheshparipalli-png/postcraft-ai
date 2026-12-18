import { getPublicAIConfig, getRuntimeAIConfig } from "./config";
import { getAIBackupStatus } from "./failover-config";
import { getPublicImageConfigs } from "./image-config";
import { getAIProvider } from "./provider";
import { recordAIUsage } from "./usage";
import { instrumentAIProvider, type AIModality } from "./usage-instrumentation";
import type { AIProvider } from "./types";

export async function getStudioAIProvider(context: {
  userId?: string | null;
  projectId?: string | null;
  feature: string;
  modality?: AIModality;
}): Promise<AIProvider> {
  const [provider, runtime] = await Promise.all([
    getAIProvider(),
    getRuntimeAIConfig().catch(() => null),
  ]);

  return instrumentAIProvider(
    provider,
    {
      userId: context.userId,
      projectId: context.projectId,
      feature: context.feature,
      providerName: runtime?.provider ?? "unknown",
      model: runtime?.model ?? "unknown",
      modality: context.modality ?? "text",
    },
    async (row) => {
      await recordAIUsage({
        userId: row.user_id,
        projectId: row.project_id,
        feature: row.feature,
        provider: row.provider,
        model: row.model,
        modality: row.modality,
        status: row.status,
        latencyMs: row.latency_ms,
        tokensIn: row.tokens_in,
        tokensOut: row.tokens_out,
        errorKind: row.error_kind,
      });
    },
  );
}

export async function getAICapabilityOverview() {
  const [primary, imageConfigs] = await Promise.all([
    getPublicAIConfig().catch(() => null),
    getPublicImageConfigs().catch(() => []),
  ]);
  const backup = getAIBackupStatus(primary?.provider);
  const enabledImages = imageConfigs.filter((cfg) => cfg.isEnabled && cfg.apiKeyConfigured);

  return {
    text: {
      configured: Boolean(primary?.isActive && primary.model),
      provider: primary?.provider ?? null,
      model: primary?.model ?? null,
      apiKeyConfigured: Boolean(primary?.apiKeyConfigured),
      updatedAt: primary?.updatedAt ?? null,
    },
    backup,
    image: {
      configuredCount: enabledImages.length,
      providers: enabledImages.map((cfg) => ({
        provider: cfg.provider,
        model: cfg.model,
        priority: cfg.priority,
      })),
    },
  };
}

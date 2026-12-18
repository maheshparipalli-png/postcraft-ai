import { getRuntimeAIConfig } from "@/lib/ai/config";
import { recordAIUsage } from "@/lib/ai/usage";
import { generateFreeKokoroVoice } from "./free-providers";
import { validateSpeechAudioBuffer } from "./story-engine";

export type TTSProviderPreference = "auto" | "freellmapi" | "self_hosted" | "kokoro_free";

export type SynthesizedSpeech = {
  audio: Buffer;
  mimeType: "audio/wav" | "audio/mpeg";
  extension: "wav" | "mp3";
  provider: string;
  model: string;
};

async function callOpenAISpeechEndpoint(params: {
  endpointUrl: string;
  apiKey?: string | null;
  model?: string;
  text: string;
  voice: string;
  timeoutMs: number;
}): Promise<{ buffer: Buffer; contentType: string | null }> {
  const response = await fetch(params.endpointUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(params.apiKey ? { Authorization: `Bearer ${params.apiKey}` } : {}),
    },
    body: JSON.stringify({
      ...(params.model ? { model: params.model } : {}),
      input: params.text,
      voice: params.voice,
      response_format: "wav",
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(params.timeoutMs),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw new Error(`Speech endpoint returned HTTP ${response.status}: ${errText.slice(0, 200)}`);
  }

  const buffer = Buffer.from(await response.arrayBuffer());
  return { buffer, contentType: response.headers.get("content-type") };
}

function gatewayAudioSpeechUrl(baseUrl: string): string {
  const clean = baseUrl.trim().replace(/\/+$/, "");
  return /\/v1$/i.test(clean) ? `${clean}/audio/speech` : `${clean}/v1/audio/speech`;
}

export async function synthesizeNarrationSpeech(params: {
  text: string;
  voice?: string;
  preferredProvider?: TTSProviderPreference;
  userId?: string | null;
  projectId?: string | null;
  timeoutMs?: number;
}): Promise<SynthesizedSpeech> {
  const text = params.text.trim();
  if (!text || text.length > 12_000) {
    throw new Error("Narration must be between 1 and 12,000 characters.");
  }

  const voice = params.voice?.trim() || "af_heart";
  const preference = params.preferredProvider ?? "auto";
  const timeoutMs = params.timeoutMs ?? 120_000;
  const startedAt = Date.now();
  const errors: string[] = [];

  // 1. Self-hosted Piper / Kokoro OpenAI-compatible TTS server (e.g. OCI VM or local container)
  const selfHostedUrl = process.env.TTS_API_URL?.trim();
  if (selfHostedUrl && (preference === "auto" || preference === "self_hosted")) {
    try {
      const endpoint = /\/audio\/speech$/i.test(selfHostedUrl)
        ? selfHostedUrl
        : `${selfHostedUrl.replace(/\/+$/, "")}/v1/audio/speech`;
      const res = await callOpenAISpeechEndpoint({
        endpointUrl: endpoint,
        apiKey: process.env.TTS_API_KEY?.trim() || null,
        model: process.env.TTS_MODEL?.trim() || undefined,
        text,
        voice,
        timeoutMs,
      });
      const validated = validateSpeechAudioBuffer(res.buffer, res.contentType);
      await recordAIUsage({
        userId: params.userId,
        projectId: params.projectId,
        feature: "story_tts",
        provider: "self_hosted_tts",
        model: process.env.TTS_MODEL?.trim() || "piper-or-kokoro",
        modality: "tts",
        status: "ok",
        latencyMs: Date.now() - startedAt,
      });
      return {
        audio: res.buffer,
        ...validated,
        provider: "self_hosted_tts",
        model: process.env.TTS_MODEL?.trim() || "self-hosted",
      };
    } catch (err) {
      errors.push(`Self-hosted TTS: ${err instanceof Error ? err.message : String(err)}`);
      if (preference === "self_hosted") throw new Error(errors[0]);
    }
  } else if (preference === "self_hosted") {
    throw new Error("Self-hosted TTS_API_URL is not configured.");
  }

  // 2. FreeLLMAPI /v1/audio/speech (routes across Gemini TTS / Cloudflare MeloTTS / custom Kokoro/Piper)
  if (preference === "auto" || preference === "freellmapi") {
    const config = await getRuntimeAIConfig().catch(() => null);
    if (config?.provider === "freellmapi" && config.baseUrl && config.apiKey) {
      try {
        const res = await callOpenAISpeechEndpoint({
          endpointUrl: gatewayAudioSpeechUrl(config.baseUrl),
          apiKey: config.apiKey,
          model: process.env.FREELMAPI_TTS_MODEL?.trim() || undefined,
          text,
          voice,
          timeoutMs,
        });
        const validated = validateSpeechAudioBuffer(res.buffer, res.contentType);
        await recordAIUsage({
          userId: params.userId,
          projectId: params.projectId,
          feature: "story_tts",
          provider: "freellmapi",
          model: process.env.FREELMAPI_TTS_MODEL?.trim() || "tts-router",
          modality: "tts",
          status: "ok",
          latencyMs: Date.now() - startedAt,
        });
        return {
          audio: res.buffer,
          ...validated,
          provider: "freellmapi",
          model: process.env.FREELMAPI_TTS_MODEL?.trim() || "tts-router",
        };
      } catch (err) {
        errors.push(`FreeLLMAPI TTS: ${err instanceof Error ? err.message : String(err)}`);
        if (preference === "freellmapi") throw new Error(errors.at(-1)!);
      }
    } else if (preference === "freellmapi") {
      throw new Error("FreeLLMAPI is not configured as active AI provider for TTS.");
    }
  }

  // 3. Fallback to free Kokoro ZeroGPU Space
  try {
    const audio = await generateFreeKokoroVoice({ text, voice });
    const validated = validateSpeechAudioBuffer(audio, "audio/wav");
    await recordAIUsage({
      userId: params.userId,
      projectId: params.projectId,
      feature: "story_tts",
      provider: "kokoro_free",
      model: voice,
      modality: "tts",
      status: errors.length ? "fallback_ok" : "ok",
      latencyMs: Date.now() - startedAt,
    });
    return { audio, ...validated, provider: "kokoro_free", model: voice };
  } catch (err) {
    errors.push(`Kokoro free TTS: ${err instanceof Error ? err.message : String(err)}`);
    await recordAIUsage({
      userId: params.userId,
      projectId: params.projectId,
      feature: "story_tts",
      provider: "tts_router",
      model: voice,
      modality: "tts",
      status: "error",
      latencyMs: Date.now() - startedAt,
      errorKind: "provider_error",
    });
    throw new Error(errors.join(" | "));
  }
}

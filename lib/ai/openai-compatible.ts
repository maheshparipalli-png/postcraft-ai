import type { AIGenerateOptions, AIProvider } from "./types";
import { AIProviderError } from "./errors.ts";

type JsonRecord = Record<string, unknown>;
type OpenAICompatibleConfig = { baseUrl: string; apiKey: string | null; model: string; providerLabel: string; supportsResponseFormat?: boolean; fallbackResponseFormat?: boolean; maxRetries?: number; nativeOpenAI?: boolean };
const REQUEST_TIMEOUT_MS = 150_000;
const TOTAL_BUDGET_MS = 240_000;

function normalizeBaseUrl(value: string) { return value.trim().replace(/\/+$/, ""); }
function getRequestBody(model: string, prompt: string, options: AIGenerateOptions, stream: boolean, supportsResponseFormat: boolean, nativeOpenAI: boolean) {
  const modernOpenAI = nativeOpenAI && /^gpt-[56](?:[.-]|$)/i.test(model);
  return { model, messages: [{ role: "user", content: prompt }], stream,
    ...(modernOpenAI ? { reasoning_effort: "none" } : options.temperature !== undefined ? { temperature: options.temperature } : {}),
    ...(options.numPredict !== undefined ? nativeOpenAI ? { max_completion_tokens: options.numPredict } : { max_tokens: options.numPredict } : {}),
    ...(supportsResponseFormat && options.format ? { response_format: options.format === "json" ? { type: "json_object" } : options.format } : {}),
  };
}
function headers(apiKey: string | null) { return { "Content-Type": "application/json", ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}) }; }
function errorMessage(data: JsonRecord | null, fallback: string) {
  const error = data?.error;
  if (typeof error === "string" && error.trim()) return error.trim();
  if (error && typeof error === "object") { const message = (error as JsonRecord).message; if (typeof message === "string" && message.trim()) return message.trim(); }
  return fallback;
}
function contentToText(value: unknown) {
  if (typeof value === "string") return value;
  if (!Array.isArray(value)) return "";
  return value.map((item) => { if (typeof item === "string") return item; if (!item || typeof item !== "object") return ""; const text = (item as JsonRecord).text; return typeof text === "string" ? text : ""; }).join("");
}
function extractText(data: JsonRecord, provider: string) {
  const choices = Array.isArray(data.choices) ? data.choices : []; const first = choices[0];
  const message = first && typeof first === "object" ? (first as JsonRecord).message : null;
  const text = message && typeof message === "object" ? contentToText((message as JsonRecord).content).replace(/<think>[^]*?<\/think>/gi, "").trim() : "";
  if (!text.trim()) throw new AIProviderError("malformed_response", `${provider} returned an empty response.`, { provider });
  return text.trim();
}
function extractStreamToken(chunk: JsonRecord) {
  const choices = Array.isArray(chunk.choices) ? chunk.choices : []; const first = choices[0];
  const delta = first && typeof first === "object" ? (first as JsonRecord).delta : null;
  return delta && typeof delta === "object" ? contentToText((delta as JsonRecord).content) : "";
}
function classifyHttpError(status: number, provider: string, message: string) {
  if (status === 530) return new AIProviderError("tunnel_unavailable", `${provider} returned Cloudflare HTTP 530 (1033).`, { provider, status, retryable: true });
  if (status === 401 || status === 403) return new AIProviderError("invalid_api_key", `${provider} rejected the configured API key.`, { provider, status });
  if (status === 429) {
    const exhausted = /all models are exhausted|all models exhausted|no key configured|rate.?limited|cooldown/i.test(message);
    const friendly = exhausted
      ? `${provider} is temporarily unavailable because its available models or API keys are rate-limited. Please wait for the provider limit to reset or configure another available key/model.`
      : `${provider} rate-limited the request: ${message}`;
    return new AIProviderError("rate_limited", friendly, { provider, status, retryable: !exhausted });
  }
  if (status === 400 || status === 422) return new AIProviderError("bad_request", `${provider} rejected the request: ${message}`, { provider, status });
  // FreeLLMAPI may surface a transient 404 from a routed upstream model. Retry the gateway request within the existing bounded retry budget.
  if (status === 404 && provider === "FreeLLMAPI") return new AIProviderError("gateway_unavailable", `${provider} returned HTTP 404 from a routed model or upstream endpoint: ${message || "no response body"}`, { provider, status, retryable: true });
  if (status === 502 || status === 503 || status === 504) return new AIProviderError("gateway_unavailable", `${provider} is unavailable (${status}): ${message}`, { provider, status, retryable: true });
  return new AIProviderError("provider_error", `${provider} request failed (${status}): ${message}`, { provider, status });
}
function logProviderHttpFailure(response: Response, provider: string) {
  // Capture routing metadata without logging prompts, response bodies, API keys, or full URLs.
  console.error("[PostCraft] provider_http_failure", {
    provider,
    endpoint: "/chat/completions",
    status: response.status,
    routedVia: response.headers.get("x-routed-via"),
    fallbackAttempts: response.headers.get("x-fallback-attempts"),
    requestId: response.headers.get("x-request-id"),
    cfRay: response.headers.get("cf-ray"),
    server: response.headers.get("server"),
    contentType: response.headers.get("content-type"),
  });
}
function retryDelay(attempt: number) { return Math.min(4000, 500 * 2 ** attempt) + Math.floor(Math.random() * 250); }

export function createOpenAICompatibleProvider(config: OpenAICompatibleConfig): AIProvider {
  const baseUrl = normalizeBaseUrl(config.baseUrl);
  const provider = config.providerLabel;
  const supportsResponseFormat = config.supportsResponseFormat ?? true;
  const configuredRetries = config.maxRetries ?? Number(process.env.AI_PROVIDER_MAX_RETRIES || 2);
  const maxRetries = Number.isFinite(configuredRetries) ? Math.min(3, Math.max(0, Math.floor(configuredRetries))) : 2;
  if (!/^https?:\/\//i.test(baseUrl)) throw new AIProviderError("invalid_config", `${provider} Base URL must start with http:// or https://`, { provider });

  async function requestOnce(prompt: string, options: AIGenerateOptions, stream: boolean, onToken?: (token: string) => void, timeoutMs = REQUEST_TIMEOUT_MS) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.max(1000, timeoutMs));
    timer.unref?.();
    try {
      let response: Response;
      try {
        response = await fetch(`${baseUrl}/chat/completions`, { method: "POST", headers: headers(config.apiKey), body: JSON.stringify(getRequestBody(config.model, prompt, options, stream, supportsResponseFormat, config.nativeOpenAI ?? false)), cache: "no-store", signal: controller.signal });
      } catch (error) {
        if (controller.signal.aborted) throw new AIProviderError("timeout", `${provider} request timed out.`, { provider, retryable: false, cause: error });
        throw new AIProviderError("network", `Could not reach ${provider}. Check the configured Base URL and network connectivity.`, { provider, retryable: false, cause: error });
      }
      if (!stream) {
        const responseText = await response.text().catch((error) => {
          throw new AIProviderError(controller.signal.aborted ? "timeout" : "network", controller.signal.aborted ? `${provider} response timed out.` : `${provider} response was interrupted.`, { provider, cause: error });
        }); let data: JsonRecord | null = null;
        try { const parsed: unknown = JSON.parse(responseText); data = parsed && typeof parsed === "object" ? parsed as JsonRecord : null; } catch { /* handled by error classification */ }
        if (!response.ok) { logProviderHttpFailure(response, provider); throw classifyHttpError(response.status, provider, errorMessage(data, responseText.slice(0, 400))); }
        if (!data) throw new AIProviderError("malformed_response", `${provider} returned a non-JSON response.`, { provider });
        const first = Array.isArray(data.choices) ? data.choices[0] : null;
        // Log response metadata only, never prompts, credentials or generated content.
        if (config.fallbackResponseFormat) console.info("[PostCraft] provider_completion", { model: data.model, finishReason: first?.finish_reason, structured: Boolean(options.format), maxTokens: options.numPredict });
        return extractText(data, provider);
      }
      if (!response.ok) {
        const responseText = await response.text().catch((error) => {
          throw new AIProviderError(controller.signal.aborted ? "timeout" : "network", controller.signal.aborted ? `${provider} response timed out.` : `${provider} response was interrupted.`, { provider, cause: error });
        }); let data: JsonRecord | null = null;
        try { const parsed: unknown = JSON.parse(responseText); data = parsed && typeof parsed === "object" ? parsed as JsonRecord : null; } catch { /* use raw preview */ }
        logProviderHttpFailure(response, provider); throw classifyHttpError(response.status, provider, errorMessage(data, responseText.slice(0, 400)));
      }
      const body = response.body;
      if (!body) throw new AIProviderError("malformed_response", `${provider} did not return a streaming response.`, { provider });
      const reader = body.getReader(); const decoder = new TextDecoder(); let buffer = ""; let fullText = "";
      const consumeLine = (rawLine: string) => { const line = rawLine.trim(); if (!line.startsWith("data:")) return; const payload = line.slice(5).trim(); if (!payload || payload === "[DONE]") return; try { const token = extractStreamToken(JSON.parse(payload)); if (token) { fullText += token; onToken?.(token); } } catch { /* ignore incomplete/malformed SSE event */ } };
      try {
        while (true) { const { value, done } = await reader.read(); if (done) break; buffer += decoder.decode(value, { stream: true }); const lines = buffer.split("\n"); buffer = lines.pop() ?? ""; for (const line of lines) consumeLine(line); }
        buffer += decoder.decode(); if (buffer.trim()) for (const line of buffer.split("\n")) consumeLine(line);
      } catch (error) {
        throw new AIProviderError(controller.signal.aborted ? "timeout" : "network", controller.signal.aborted ? `${provider} streaming response timed out.` : `${provider} streaming connection was interrupted. Please try again.`, { provider, retryable: false, cause: error });
      } finally { reader.releaseLock(); }
      if (!fullText.trim()) throw new AIProviderError("malformed_response", `${provider} returned an empty streaming response.`, { provider });
      return fullText.trim();
    } finally { clearTimeout(timer); }
  }

  async function request(prompt: string, options: AIGenerateOptions, stream: boolean, onToken?: (token: string) => void) {
    const startedAt = Date.now(); let attempt = 0; let lastError: unknown;
    const budgetMs = Math.min(TOTAL_BUDGET_MS, Math.max(1000, options.timeoutMs ?? TOTAL_BUDGET_MS));
    while (attempt <= maxRetries) {
      const remaining = budgetMs - (Date.now() - startedAt);
      if (remaining <= 1000) break;
      const timeoutMs = Math.min(REQUEST_TIMEOUT_MS, remaining);
      try {return await requestOnce(prompt, options, stream, onToken, timeoutMs); }
      catch (error) {
        lastError = error;
        // Some upstream models routed by FreeLLMAPI reject a structured response
        // option. Retry once without that option; the caller still validates output.
        if (config.fallbackResponseFormat && options.format && error instanceof AIProviderError && error.kind === "bad_request" && /response.?format|json.?object|structured|failed to (?:generate|validate) json|unsupported (?:parameter|field)/i.test(error.message)) {
          options = { ...options, format: undefined };
          continue;
        }
        if (!(error instanceof AIProviderError) || !error.retryable || attempt >= maxRetries) throw error;
        attempt += 1;
        const delay = Math.min(retryDelay(attempt - 1), Math.max(0, budgetMs - (Date.now() - startedAt) - 1000));
        if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
    throw lastError instanceof Error ? lastError : new AIProviderError("provider_error", `${provider} request failed.`, { provider });
  }

  return {
    generateText(prompt, options = {}) { return request(prompt, options, false); },
    generateTextStream(prompt, options = {}, onToken) { return request(prompt, options, true, onToken); },
  };
}

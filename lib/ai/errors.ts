export type AIErrorKind =
  | "not_configured" | "invalid_config" | "missing_api_key" | "invalid_api_key"
  | "tunnel_unavailable" | "gateway_unavailable" | "bad_request" | "rate_limited"
  | "provider_error" | "timeout" | "network" | "malformed_response" | "invalid_json" | "content_invalid";

export class AIProviderError extends Error {
  readonly kind: AIErrorKind; readonly provider: string; readonly status?: number; readonly retryable: boolean; readonly cause?: unknown;
  constructor(kind: AIErrorKind, message: string, options: { provider: string; status?: number; retryable?: boolean; cause?: unknown }) {
    super(message); this.name = "AIProviderError"; this.kind = kind; this.provider = options.provider; this.status = options.status;
    this.retryable = options.retryable ?? false; this.cause = options.cause;
  }
}
export function isAIProviderError(error: unknown): error is AIProviderError { return error instanceof AIProviderError; }
export class EditorialQualityError extends Error {
  readonly code = "editorial_quality_failed";
  readonly retryable = true;
  readonly failureKeys: string[];
  readonly wordCount: number;

  constructor(failureKeys: string[], wordCount: number) {
    const descriptions: Record<string, string> = {
      angle: "PostCraft could not find a specific, evidence-based angle in the selected story",
      duplication: "some ideas were repeated",
      specialCharacters: "the text contained unsupported formatting",
      relevance: "the draft was not grounded closely enough in the selected story",
      perspective: "the draft did not add a clear original interpretation",
      completeness: "the draft ended before the final thought was complete",
      length: `the draft was ${wordCount} words (the target is 125 to 150)`,
      filler: "the draft relied on generic or repetitive wording",
    };
    const issues = failureKeys.map((key) => descriptions[key]).filter(Boolean);
    const detail = issues.length ? issues.join("; ") : "the editorial quality requirements were not met";
    const message = failureKeys.includes("angle")
      ? `PostCraft could not identify a sufficiently specific editorial angle for this story. No draft was created. Choose a story with clearer details or try another story.`
      : `PostCraft could not create a publish-ready draft. It was rejected because ${detail}. Nothing was saved or published. You can retry this story once or choose another story.`;
    super(message);
    this.name = "EditorialQualityError";
    this.failureKeys = failureKeys;
    this.wordCount = wordCount;
  }
}

export function isEditorialQualityError(error: unknown): error is EditorialQualityError {
  return error instanceof EditorialQualityError;
}
export function httpStatusForAIError(error: unknown) {
  if (!isAIProviderError(error)) return 500;
  switch (error.kind) {
    case "not_configured": case "invalid_config": case "missing_api_key": return 503;
    case "invalid_api_key": return 502;
    case "bad_request": case "content_invalid": return 400;
    case "rate_limited": return 429;
    case "tunnel_unavailable": case "gateway_unavailable": case "network": case "timeout": return 503;
    case "malformed_response": case "invalid_json": return 502;
    default: return 502;
  }
}

/**
 * Turn provider failures into an action a PostCraft user can take.
 * Keep provider response bodies and credentials out of the UI.
 */
export function getAIErrorAction(error: unknown): { label: string; href: string } | null {
  if (!isAIProviderError(error)) return null;
  switch (error.kind) {
    case "not_configured": case "invalid_config": case "missing_api_key": case "invalid_api_key":
      return { label: "Open AI Configuration", href: "/admin/ai-settings" };
    default:
      return null;
  }
}
export function userFacingAIError(error: unknown) {
  if (!isAIProviderError(error)) {
    const message = error instanceof Error ? error.message : "";
    if (/could not pass PostCraft.s quality checks after repair and regeneration/i.test(message)) {
      return "PostCraft generated a draft, but it still did not meet the required length, originality, and completeness checks after several revisions. No draft was approved. Try another story or choose a more focused angle.";
    }    if (/PostCard generation did not return|PostCard completeness check/i.test(message)) {
      return "PostCraft created the LinkedIn draft, but could not complete its factual PostCard. Try again or select a story with more article detail. No post was published.";
    }
    return message || "PostCraft could not prepare this draft. Please try again.";
  }

  switch (error.kind) {
    case "not_configured":
      return "PostCraft has no active AI provider. Open Admin → AI Configuration, choose a provider and model, then save and test the connection.";
    case "invalid_config":
      return "The AI provider settings are incomplete or invalid. Check the Base URL and model in Admin → AI Configuration, then test the connection.";
    case "missing_api_key":
      return `${error.provider} has no API key saved in PostCraft. Open Admin → AI Configuration, enter the current key, then test and save the connection.`;
    case "invalid_api_key":
      if (error.status === 403) {
        return `${error.provider} denied access to the saved API key (HTTP 403). Check that the key is enabled and has inference access. Then open Admin → AI Configuration, enter the current key, click Test connection, and Save & activate.`;
      }
      return `${error.provider} rejected the API key saved in PostCraft (HTTP 401). The saved key may be old, revoked, or copied from a different environment. Open Admin → AI Configuration, enter your current FreeLLMAPI key, click Test connection, and then Save & activate. This is an authentication issue, not an article-quality issue.`;
    case "tunnel_unavailable":
      return `${error.provider} could not be reached through Cloudflare. Check that the FreeLLMAPI service and tunnel are running, then retry. Do not change the API key unless a separate authentication error appears.`;
    case "gateway_unavailable": case "network":
      return `${error.provider} is temporarily unreachable. Check the provider URL and service health, then retry in a moment.`;
    case "timeout":
      return `${error.provider} did not respond before the request timed out. Try again; if it repeats, select a faster available model in Admin → AI Configuration.`;
    case "bad_request":
      return `${error.provider} rejected the request format. Check that the selected model supports chat completions, then test another available model.`;
    case "rate_limited":
      return `${error.provider} has reached a rate or usage limit. Wait for the limit to reset or select another available model/key, then retry.`;
    case "malformed_response": case "invalid_json":
      return `${error.provider} returned a response PostCraft could not read. Retry once; if it repeats, test a different model in Admin → AI Configuration.`;
    case "content_invalid":
      return "The generated draft did not meet PostCraft's required format or editorial checks. Try another story or angle; no draft was approved.";
    default:
      return `${error.provider} could not complete the request. Retry once; if it keeps failing, test the provider connection in Admin → AI Configuration.`;
  }
}

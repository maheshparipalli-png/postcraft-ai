import { isAIProviderError, httpStatusForAIError, userFacingAIError } from "./errors.ts";

export function getEditorialFailure(error: unknown) {
  if (isAIProviderError(error)) return { status: httpStatusForAIError(error), message: userFacingAIError(error) };
  const message = error instanceof Error ? error.message : "Could not prepare the editorial draft.";
  if (/could not pass PostCraft's quality checks after repair and regeneration/i.test(message)) {
    const publicLabels: Record<string, string> = {
      "Output contract": "finished-post format",
      "No duplication": "repeated wording",
      "Distinct opening and close": "repeated opening or ending",
      "Formatting checked": "post formatting",
      "Topic relevance": "connection to the source",
      "Original perspective": "distinct professional perspective",
      "Complete text": "a complete final thought",
      "Length checked": "post length",
      "No generic filler": "generic phrasing",
      "No prompt leakage": "drafting instructions in the post",
      "Source-backed claims": "source-backed claims",
      "Headline promise fulfilled": "the headline's promised list or count",
    };
    const failedChecks = [...message.matchAll(/^FAIL\s*\|\s*([^|]+)\s*\|/gim)]
      .map((match) => publicLabels[match[1].trim()])
      .filter((label): label is string => Boolean(label));
    const checkSummary = failedChecks.length
      ? " It still needs work on: " + [...new Set(failedChecks)].join(", ") + "."
      : "";
    return {
      status: 422,
      message: "PostCraft could not prepare a publish-ready draft from this item." + checkSummary + " Review the original source and retry, or choose another story if it lacks enough usable detail.",
    };
  }

  const safeSourceError = [
    /^The original source URL is (?:missing|invalid)\.?$/i,
    /^The original source URL could not be opened\.?$/i,
    /^The original source could not be opened\. The site returned HTTP \d{3}\.?$/i,
    /^The original source returned insufficient content\.?$/i,
    /^PostCraft received an aggregator URL instead of the original publisher article\.?$/i,
    /^PostCraft reached an aggregator page instead of the original article\. The publisher source could not be verified\.?$/i,
    /^This story did not contain enough (?:concrete|specific) evidence .+$/i,
  ].some((pattern) => pattern.test(message));

  if (safeSourceError) return { status: 422, message };

  return {
    status: 500,
    message: "PostCraft could not prepare the draft because of a temporary internal issue. Please try again later.",
  };
}

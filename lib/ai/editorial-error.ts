export function getEditorialFailure(error: unknown) {
  const message = error instanceof Error ? error.message : "Could not prepare the editorial draft.";
  if (/could not pass PostCraft's quality checks after repair and regeneration/i.test(message)) {
    return {
      status: 422,
      message: "PostCraft could not prepare a publish-ready draft from this item. The source may not contain enough usable detail, or the draft did not meet the quality checks. Review the original source and try another item or retry later.",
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

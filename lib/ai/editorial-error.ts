export function getEditorialFailure(error: unknown) {
  const message = error instanceof Error ? error.message : "Could not prepare the editorial draft.";
  if (/could not pass PostCraft's quality checks after repair and regeneration/i.test(message)) {
    return {
      status: 422,
      message: "PostCraft could not prepare a publish-ready draft from this item. The source may not contain enough usable detail, or the draft did not meet the quality checks. Review the original source and try another item or retry later.",
    };
  }
  return { status: 500, message };
}

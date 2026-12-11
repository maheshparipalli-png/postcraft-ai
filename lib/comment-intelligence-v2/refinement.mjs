export function buildLocalRefinePrompt(comment, instruction, previousAttempt = "") {
  const request = typeof instruction === "string" && instruction.trim()
    ? instruction.trim().slice(0, 1000)
    : "Make this more natural and human";

  return `You are an expert human editor refining a LinkedIn comment.
Rewrite the comment so the improvement is immediately noticeable while preserving its exact meaning, viewpoint, and factual content.
Use natural spoken-language rhythm: clear, direct, warm, and confident. Prefer familiar words and varied sentence structure.
Remove robotic phrasing, generic corporate language, unnecessary filler, and stiff transitions.
Do not add facts, claims, examples, personal experiences, new arguments, or a question that was not requested.
Do not explain your changes, add headings, or wrap the answer in quotation marks or markdown.
Return only the finished comment.

Specific instruction: ${request}
Original comment: ${JSON.stringify(comment)}
${previousAttempt ? `Previous attempt to avoid repeating: ${JSON.stringify(previousAttempt)}\nMake a more distinct rewrite while preserving the original meaning.` : ""}`;
}

export function isMeaningfulRefinement(original, candidate) {
  if (typeof original !== "string" || typeof candidate !== "string") return false;
  const normalize = (value) => value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const before = normalize(original);
  const after = normalize(candidate);
  if (!after || after === before) return false;

  const beforeWords = new Set(before.split(/\s+/).filter(Boolean));
  const afterWords = new Set(after.split(/\s+/).filter(Boolean));
  const union = new Set([...beforeWords, ...afterWords]);
  const intersection = [...beforeWords].filter((word) => afterWords.has(word)).length;
  const similarity = union.size ? intersection / union.size : 1;
  return similarity < 0.94 || Math.abs(after.length - before.length) >= 12;
}

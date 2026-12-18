export const ENGAGE_INTENTS = [
  { id: "thoughtful_dialogue", label: "Thoughtful Dialogue" },
  { id: "constructive_question", label: "Constructive Question" },
  { id: "contrarian_insight", label: "Nuanced Counterpoint" },
  { id: "supportive_validation", label: "Specific Endorsement" },
  { id: "share_framework", label: "Practical Framework" },
] as const;

export type EngageIntentId = (typeof ENGAGE_INTENTS)[number]["id"];

export const ENGAGE_STYLES = [
  "Natural",
  "Concise",
  "Analytical",
  "Warm",
  "Executive",
] as const;

export type EngageStyle = (typeof ENGAGE_STYLES)[number];

export type DiscussionSuggestion = {
  id: string;
  angle: string;
  comment: string;
  rationale: string;
};

export type DiscussionIntelligenceOutput = {
  discussionSummary: string;
  keyClaims: string[];
  followUpQuestions: string[];
  suggestions: DiscussionSuggestion[];
};

function cleanString(value: unknown, maxLen: number): string {
  if (typeof value !== "string") return "";
  return value.replace(/\s+/g, " ").trim().slice(0, maxLen);
}

function cleanStringArray(value: unknown, maxItems: number, maxLen: number): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const entry of value) {
    const cleaned = cleanString(entry, maxLen);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
    if (out.length >= maxItems) break;
  }
  return out;
}

export function buildDiscussionIntelligencePrompt(input: {
  postExcerpt: string;
  sourceUrl?: string | null;
  intent: string;
  style: string;
  focusQuestion?: string | null;
  brandVoice?: string | null;
}): string {
  const excerpt = input.postExcerpt.trim().slice(0, 8000);
  const urlNote = input.sourceUrl ? `Source URL reference: ${input.sourceUrl}\n` : "";
  const focusNote = input.focusQuestion?.trim()
    ? `User focus question: ${input.focusQuestion.trim()}\n`
    : "";
  const voiceNote = input.brandVoice?.trim()
    ? `Commenter voice notes: ${input.brandVoice.trim()}\n`
    : "";

  return [
    "You are PostCraft Engage — an editorial LinkedIn discussion analyst.",
    "Analyze the pasted LinkedIn post / comment thread strictly based on the text provided below.",
    "",
    "STRICT ANTI-FABRICATION RULES:",
    "- NEVER invent statistics, metrics, quotes, personal experiences, client names, or outcomes not present in the source text.",
    "- Distinguish what the author explicitly claims from open questions worth exploring.",
    "- All drafts are for HUMAN REVIEW only; avoid hollow flattery ('Great post!', 'Insightful!', 'Game-changer').",
    "",
    `Desired intent: ${input.intent || "thoughtful_dialogue"}`,
    `Desired tone/style: ${input.style || "Natural"}`,
    urlNote + focusNote + voiceNote,
    "SOURCE POST / THREAD EXCERPT:",
    '"""',
    excerpt,
    '"""',
    "",
    "Return ONLY valid JSON matching this exact shape:",
    "{",
    '  "discussionSummary": "2-3 sentence plain-language summary of the core thesis and tension in the post",',
    '  "keyClaims": ["2 to 4 verifiable claims explicitly stated in the excerpt"],',
    '  "followUpQuestions": ["3 to 4 sharp, specific questions to advance the discussion"],',
    '  "suggestions": [',
    '    { "angle": "Short label (2-5 words)", "comment": "Ready-to-review LinkedIn comment under 55 words", "rationale": "Why this moves the thread forward" },',
    '    { "angle": "Short label", "comment": "...", "rationale": "..." },',
    '    { "angle": "Short label", "comment": "...", "rationale": "..." }',
    "  ]",
    "}",
  ].join("\n");
}

export function parseDiscussionIntelligence(
  raw: unknown,
  fallbackExcerpt = "",
): DiscussionIntelligenceOutput {
  const record = raw && typeof raw === "object" && !Array.isArray(raw)
    ? (raw as Record<string, unknown>)
    : {};

  const excerptSnippet = cleanString(fallbackExcerpt, 220);
  const discussionSummary =
    cleanString(record.discussionSummary, 2000) ||
    (excerptSnippet
      ? `Discussion centered on: ${excerptSnippet}`
      : "Summary unavailable for the supplied LinkedIn discussion.");

  const keyClaims = cleanStringArray(record.keyClaims, 5, 280);

  let followUpQuestions = cleanStringArray(record.followUpQuestions, 4, 280);
  if (followUpQuestions.length === 0) {
    followUpQuestions = [
      "Which constraint in this workflow creates the biggest bottleneck in practice?",
      "What evidence would confirm whether this approach holds up across different teams?",
      "Where does human judgment still outperform automation in this scenario?",
    ];
  }

  const rawSuggestions = Array.isArray(record.suggestions) ? record.suggestions : [];
  const suggestions: DiscussionSuggestion[] = [];
  for (let idx = 0; idx < rawSuggestions.length && suggestions.length < 4; idx++) {
    const item = rawSuggestions[idx];
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    const comment = cleanString(obj.comment ?? obj.text, 1200);
    if (!comment) continue;
    suggestions.push({
      id: cleanString(obj.id, 40) || `reply-${idx + 1}`,
      angle: cleanString(obj.angle ?? obj.label, 80) || `Angle ${idx + 1}`,
      comment,
      rationale: cleanString(obj.rationale ?? obj.why, 280) || "Focused editorial response grounded in the post.",
    });
  }

  if (suggestions.length === 0) {
    suggestions.push({
      id: "reply-1",
      angle: "Focused Question",
      comment: followUpQuestions[0],
      rationale: "Fallback grounded follow-up question from the discussion analysis.",
    });
  }

  return {
    discussionSummary,
    keyClaims,
    followUpQuestions,
    suggestions,
  };
}

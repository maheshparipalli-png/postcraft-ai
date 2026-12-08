export type CommentV2Result = {
  comment_text: string;
  why_it_works?: string;
  rank_score?: number;
  opportunity?: { type?: string; target?: string; contribution?: string; rationale?: string; confidence?: number };
};

export type CommentV2Response = {
  version?: string;
  noStrongOpportunity?: boolean;
  message?: string;
  notice?: string;
  analysis?: {
    postType?: string;
    coreMessage?: string;
    emotionalTone?: string;
    authorIntent?: string;
    keyClaims?: string[];
    tensions?: string[];
    openQuestions?: string[];
  };
  opportunities?: Array<{ type?: string; target?: string; contribution?: string; rationale?: string; confidence?: number }>;
  comments?: CommentV2Result[];
  requestId?: string;
};

export async function generateCommentIntelligenceV2(input: {
  post: string;
  imageDataUrl?: string;
  sourceUrl?: string;
  position: string;
  style: string;
  length: string;
  voice?: string;
}): Promise<CommentV2Response> {
  const response = await fetch("/api/commentcraft-ai-v2", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      post: input.post.trim(),
      imageDataUrl: input.imageDataUrl || undefined,
      sourceUrl: input.sourceUrl || undefined,
      platform: "linkedin",
      position: input.position,
      style: input.style,
      length: input.length,
      voice: input.voice?.trim() || "",
    }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const requestId = typeof data?.requestId === "string" ? data.requestId : "";
    const stage = typeof data?.stage === "string" ? data.stage : "";
    const reference = requestId
      ? ` Reference: ${requestId}${stage ? ` · ${stage}` : ""}.`
      : "";
    const suppliedError = typeof data?.error === "string" && data.error.trim() ? data.error : "";
    const fallback = response.status === 429 ? "AI usage limits have been reached. Please try again later."
      : response.status === 504 ? "The AI did not finish within the time limit. Please try again."
        : response.status === 503 ? "CommentCraft’s AI service is currently unavailable. Please try again shortly."
          : "Unable to complete Comment Intelligence.";
    throw new Error(`${suppliedError || fallback}${reference}`);
  }
  if (!Array.isArray(data.comments) || !data.analysis || typeof data.analysis !== "object" || data.comments.some((item: unknown) => !item || typeof item !== "object" || !("comment_text" in item) || typeof item.comment_text !== "string" || !item.comment_text.trim())) {
    throw new Error("The AI response could not be read. Please try generating again.");
  }
  return data as CommentV2Response;
}

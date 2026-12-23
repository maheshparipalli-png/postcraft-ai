import { decodeHtmlEntities } from "@/lib/text/decode-html";

/** Build a short, readable source brief for the Visual Explainer query string. */
export function visualExplainerHandoff(title: string, summary: string, maxSummary = 720) {
  const clean = (value: string) => decodeHtmlEntities(value)
    .replace(/<\s*(script|style)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/^\s*[>"':\]-]+\s*/, "")
    .replace(/\\u003c/gi, "<")
    .replace(/\\u003e/gi, ">")
    .replace(/\\"/g, '"')
    .replace(/\s+/g, " ")
    .trim();

  const cleanTitle = clean(title).slice(0, 240);
  const cleanSummary = clean(summary)
    .replace(/^(?:back to articles|skip to content)\b[\s\S]{0,160}?(?:hidden["'>]\s*|>\s*)/i, "")
    .replace(/^[\s>"']+/, "")
    .replace(/\b(?:upvote\s+\d+|follow\s+[\p{L}\p{N}_-]+|\d+\s+comments?)\b/giu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxSummary);
  return [cleanTitle, cleanSummary && cleanSummary !== cleanTitle ? cleanSummary : ""]
    .filter(Boolean)
    .join(". ")
    .slice(0, 1200);
}

import { verifySourceUrl } from "@/lib/research/verify-source";

export type IdeaSourceInput = {
  title: string;
  description?: string | null;
  source_name?: string | null;
  source_url?: string | null;
};

export type IdeaSourceContext = {
  title: string;
  source: string;
  url: string;
  publishedAt: string;
  summary: string;
  content: string;
  verified: boolean;
  contentSource: "article" | "youtube_transcript" | "youtube_description" | "youtube_metadata" | "discovery_excerpt";
};

const MIN_EDITORIAL_SOURCE_LENGTH = 180;
const MAX_EDITORIAL_SOURCE_LENGTH = 14_000;

function isTemporaryPublisherFailure(error: unknown) {
  const message = error instanceof Error ? error.message : String(error ?? "");
  return /could not be opened|returned HTTP (401|403|408|429|5\d\d)|timed out|timeout|fetch failed|network|operation was aborted|outbound request timed out|aborterror/i.test(message);
}

export async function resolveIdeaSourceContext(idea: IdeaSourceInput): Promise<IdeaSourceContext> {
  const url = typeof idea.source_url === "string" ? idea.source_url.trim() : "";
  if (!url) throw new Error("This idea has no original publisher URL. Choose a story with a source link.");

  try {
    const verified = await verifySourceUrl(url);
    const content = (verified.content || verified.summary || "").trim().slice(0, MAX_EDITORIAL_SOURCE_LENGTH);
    if (!verified.title?.trim() || content.length < MIN_EDITORIAL_SOURCE_LENGTH) {
      throw new Error("The publisher page was reached, but it did not provide enough article content for a reliable LinkedIn post.");
    }

    return {
      title: verified.title.trim(),
      source: verified.source || idea.source_name || "Original publisher",
      url: verified.url || url,
      publishedAt: verified.publishedAt || "",
      summary: (verified.summary || content).trim().slice(0, 2_000),
      content,
      verified: true,
      contentSource: verified.contentSource,
    };
  } catch (error) {
    const excerpt = typeof idea.description === "string" ? idea.description.trim() : "";
    const isPlaceholder = /AI analysis is temporarily disabled|collected from a configured Idea Radar source|recent source-backed development/i.test(excerpt);
    if (!isTemporaryPublisherFailure(error) || excerpt.length < MIN_EDITORIAL_SOURCE_LENGTH || isPlaceholder) {
      throw error;
    }

    return {
      title: idea.title,
      source: idea.source_name || "Idea Radar source",
      url,
      publishedAt: "",
      summary: excerpt.slice(0, 2_000),
      content: excerpt.slice(0, MAX_EDITORIAL_SOURCE_LENGTH),
      verified: false,
      contentSource: "discovery_excerpt",
    };
  }
}

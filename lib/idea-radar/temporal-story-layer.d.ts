export function sourceIdentity(sourceName: string | null | undefined, url: string | null | undefined): { sourceKey: string; sourceDomain: string | null };
export function createStoryContentHash(canonicalUrl: string, title: string, description: string): string;
export type TemporalStoryInput = {
  title: string;
  snippet: string;
  source: string;
  url: string;
  publishedAt?: string | null;
};

export type TemporalStoryIngestionResult = {
  ingested: number;
  failed: number;
  rows: Array<Record<string, unknown>>;
};

export const TEMPORAL_INTELLIGENCE_VERSION: string;

export function ingestTemporalStories(
  admin: unknown,
  stories: TemporalStoryInput[],
): Promise<TemporalStoryIngestionResult>;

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

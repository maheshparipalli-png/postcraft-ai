export type InstagramProviderConfig = {
  token: string;
  userId: string;
  hashtags: string[];
  graphVersion: string;
  missing: string[];
};

export function getInstagramConfig(env?: Record<string, string | undefined>): InstagramProviderConfig;
export function fetchInstagramMedia(options?: {
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
  now?: number;
}): Promise<{ configured: boolean; missing: string[]; media: Array<Record<string, unknown> & { id?: string; hashtag?: string }> }>;

export type SocialProviderStatus = {
  platform: string;
  status: "available" | "unavailable" | "not-configured" | "no-results";
  detail: string;
};

export function getSocialProviderStatus(input: {
  platform: string;
  configured?: boolean;
  missing?: string[];
  result?: PromiseSettledResult<unknown>;
  itemCount?: number;
  rawCount?: number;
}): SocialProviderStatus;

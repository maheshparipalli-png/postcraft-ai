export type SocialProviderStatus = {
  platform: string;
  status: "available" | "unavailable" | "not-configured";
  detail: string;
};

export function getSocialProviderStatus(input: {
  platform: string;
  configured?: boolean;
  missing?: string[];
  result?: PromiseSettledResult<unknown>;
  itemCount?: number;
}): SocialProviderStatus;

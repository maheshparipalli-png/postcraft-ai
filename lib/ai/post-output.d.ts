export function extractFinishedPost(raw: string): string;
export function parseGroundingDecision(raw: string): { supported: boolean; unsupportedClaims: string[] } | null;
export function hasForbiddenPostFormatting(post: string): boolean;

export type EditorialAngle = { angle: string; why: string; evidence: string };
export function selectRecommendedAngle(
  angles: EditorialAngle[],
  proposed: { angle?: unknown; why?: unknown } | null,
): EditorialAngle | null;

export function hasDistinctEditorialAngles(angles: EditorialAngle[], sourceText: string): boolean;

export function selectSourceGroundedAngle(
  angles: EditorialAngle[],
  proposed: { angle?: unknown; why?: unknown } | null,
  sourceText: string,
): EditorialAngle | null;

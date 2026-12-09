import { createHmac, timingSafeEqual } from "node:crypto";
import type { VerifiedSource } from "./verify-source";
import { sourceEditorialExclusion } from "../ai/linkedin-suitability-output.mjs";

const lifetime = 30 * 60 * 1000;
const maxProofLength = 96_000;

function signature(payload: string, key: string) {
  // A policy change invalidates earlier proofs so cached approvals cannot
  // bypass the current editorial eligibility check.
  return createHmac("sha256", key).update("postcraft/discover/source-assessment/v2:").update(payload).digest();
}

/** A short-lived, user-bound record of the exact article evidence screened by Discover. */
export function signDiscoverAssessment(userId: string, requestUrl: string, source: VerifiedSource, key: string, now = Date.now()) {
  if (!key || !userId || source.contentSource !== "article" || sourceEditorialExclusion(source)) return null;
  const payload = Buffer.from(JSON.stringify({ userId, requestUrl, source, expires: now + lifetime })).toString("base64url");
  const token = payload + "." + signature(payload, key).toString("base64url");
  return token.length <= maxProofLength ? token : null;
}

export function verifyDiscoverAssessment(token: unknown, userId: string, requestUrl: string, key: string, now = Date.now()): VerifiedSource | null {
  if (!key || !userId || typeof token !== "string" || token.length > maxProofLength) return null;
  const [payload, mac, extra] = token.split(".");
  if (extra !== undefined || !/^[A-Za-z0-9_-]+$/.test(payload || "") || !/^[A-Za-z0-9_-]{43}$/.test(mac || "")) return null;
  const actual = Buffer.from(mac, "base64url");
  const expected = signature(payload, key);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  try {
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (claims.userId !== userId || claims.requestUrl !== requestUrl || !Number.isFinite(claims.expires) || claims.expires <= now || claims.expires > now + lifetime) return null;
    const source = claims.source;
    if (source?.verified !== true || source.contentSource !== "article" || typeof source.content !== "string" || source.content.length < 180 || typeof source.title !== "string" || typeof source.summary !== "string" || typeof source.source !== "string" || typeof source.url !== "string" || typeof source.publishedAt !== "string") return null;
    if (sourceEditorialExclusion(source)) return null;
    return source as VerifiedSource;
  } catch {
    return null;
  }
}

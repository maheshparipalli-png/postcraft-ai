import { createHmac, timingSafeEqual } from "node:crypto";

type Angle = { angle: string; why: string; evidence: string };
const prefix = "personal.";
const lifetime = 30 * 60 * 1000;

function signature(payload: string, key: string) {
  return createHmac("sha256", key).update("postcraft/idea-radar/personal-angle/v1:").update(payload).digest();
}

export function personalAngleId(userId: string, ideaId: string, angle: Angle, key: string, now = Date.now()) {
  if (!key) throw new Error("Personal angle signing is unavailable.");
  const payload = Buffer.from(JSON.stringify({ userId, ideaId, angle, expires: now + lifetime })).toString("base64url");
  return prefix + payload + "." + signature(payload, key).toString("base64url");
}

export function isPersonalAngleId(value: string) {
  return value.startsWith(prefix);
}

export function verifyPersonalAngle(value: string, userId: string, ideaId: string, key: string, now = Date.now()): Angle | null {
  if (!isPersonalAngleId(value) || !key || value.length > 16_384) return null;
  const [payload, mac, extra] = value.slice(prefix.length).split(".");
  if (extra !== undefined || !/^[a-zA-Z0-9_-]+$/.test(payload || "") || !/^[a-zA-Z0-9_-]{43}$/.test(mac || "")) return null;
  const actual = Buffer.from(mac, "base64url");
  const expected = signature(payload, key);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  try {
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString());
    if (claims.userId !== userId || claims.ideaId !== ideaId || claims.expires <= now) return null;
    const { angle, why, evidence } = claims.angle;
    return typeof angle === "string" && typeof why === "string" && typeof evidence === "string"
      ? { angle, why, evidence } : null;
  } catch {
    return null;
  }
}

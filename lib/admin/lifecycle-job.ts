import { createHash, timingSafeEqual } from "node:crypto";
export function isAccountLifecycleJob(request: Pick<Request,"method"|"headers">) {
  const secret = process.env.CRON_SECRET?.trim();
  const received = request.headers.get("authorization");
  if (!secret || !received || request.method !== "GET") return false;
  const hash = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(hash(received), hash("Bearer " + secret));
}

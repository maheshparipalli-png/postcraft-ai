import { createHash, timingSafeEqual } from "node:crypto";

export const ideaRadarRefreshPath = "/api/ideas/refresh";

export function isIdeaRadarJob(request: Pick<Request, "method" | "headers">, secret = process.env.IDEA_RADAR_REFRESH_SECRET) {
  const header = request.headers.get("authorization");
  if (request.method !== "POST" || !secret?.trim() || !header) return false;
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(header), digest("Bearer " + secret.trim()));
}

// Local overlap protection. Keep the job disabled until a database lease exists
// or the scheduler can guarantee a single worker across instances.
export function createRefreshGuard() {
  let running = false;
  return async function run<T>(refresh: () => Promise<T>): Promise<T | null> {
    if (running) return null;
    running = true;
    try {
      return await refresh();
    } finally {
      running = false;
    }
  };
}

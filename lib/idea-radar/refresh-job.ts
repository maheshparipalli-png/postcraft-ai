import { createHash, timingSafeEqual } from "node:crypto";

export const ideaRadarRefreshPath = "/api/ideas/refresh";

export function isIdeaRadarJob(request: Pick<Request, "method" | "headers">) {
  const header = request.headers.get("authorization");
  if (!["GET", "POST"].includes(request.method) || !header) return false;
  const secrets = [process.env.CRON_SECRET, process.env.IDEA_RADAR_REFRESH_SECRET]
    .filter((secret): secret is string => Boolean(secret?.trim()));
  if (!secrets.length) return false;
  const digest = (value: string) => createHash("sha256").update(value).digest();
  const received = digest(header);
  return secrets.some((secret) => timingSafeEqual(received, digest("Bearer " + secret.trim())));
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

#!/usr/bin/env node
import os from "node:os";
import { processNextRenderJob } from "../lib/video/worker-runner.ts";

const once = process.argv.includes("--once");
const pollMs = Math.max(2000, Number(process.env.RENDER_POLL_MS || 5000));
const workerId = `worker-${os.hostname()}-${process.pid}`.slice(0, 64);

let running = true;
process.on("SIGINT", () => { running = false; });
process.on("SIGTERM", () => { running = false; });

async function loop() {
  console.info("[PostCraft Render Worker] started", { workerId, once, pollMs });
  while (running) {
    try {
      const outcome = await processNextRenderJob(workerId);
      if (outcome.processed) {
        console.info("[PostCraft Render Worker] job processed", outcome);
        if (once) break;
        continue;
      }
      if (once) break;
    } catch (error) {
      console.error("[PostCraft Render Worker] loop error:", error instanceof Error ? error.message : error);
      if (once) process.exitCode = 1;
      if (once) break;
    }
    await new Promise((resolve) => setTimeout(resolve, pollMs));
  }
  console.info("[PostCraft Render Worker] stopped");
}

void loop();

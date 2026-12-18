import assert from "node:assert/strict";
import { createServer } from "node:http";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const run = promisify(execFile);

for (const fixture of [
  { preset: "square_720", aspect: "1:1", seconds: 1, subtitles: "none", width: 720, height: 720 },
  { preset: "portrait_1080", aspect: "9:16", seconds: 30, subtitles: "soft_sub", width: 1080, height: 1920 },
  { preset: "landscape_1080", aspect: "16:9", seconds: 60, subtitles: "burn_in", width: 1920, height: 1080 },
  { preset: "square_720", aspect: "1:1", seconds: 1, subtitles: "none", width: 720, height: 720, retry: true },
]) {
test(`isolated one-shot worker renders ${fixture.preset} for ${fixture.seconds}s${fixture.retry ? " after a failed attempt" : ""}`, { timeout: 180000 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), "postcraft-worker-smoke-"));
  const wav = Buffer.alloc(44 + 32000 * fixture.seconds);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(16000, 24);
  wav.writeUInt32LE(32000, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(32000 * fixture.seconds, 40);

  const updates = [];
  let uploaded;
  let speechCalls = 0;
  const unexpected = [];
  const server = createServer(async (req, res) => {
    const path = new URL(req.url, "http://localhost").pathname;
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = Buffer.concat(chunks);
    const json = (value, status = 200) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(value));
    };
    if (path.endsWith("/rpc/acquire_render_job_lease")) return json([{
      id: "job", user_id: "fixture-user", video_project_id: "fixture-project",
      status: "leased", preset: fixture.preset, voice_id: "fixture", tts_provider: "self_hosted",
      subtitle_mode: fixture.subtitles, music_asset_id: null, music_volume: 0,
    }]);
    if (path === "/rest/v1/video_projects" && req.method === "GET") return json({
      id: "fixture-project", title: "Fixture", aspect_ratio: fixture.aspect, script: "Fixture narration",
      scenes: Array.from({ length: Math.ceil(fixture.seconds / 30) }, (_, index) => ({ narration: "Fixture narration", seconds: Math.min(30, fixture.seconds - index * 30) })),
    });
    if (path === "/rest/v1/video_assets" && req.method === "GET") return json([]);
    if (path === "/v1/audio/speech") {
      res.writeHead(200, { "content-type": "audio/wav" });
      speechCalls += 1;
      return res.end(fixture.retry && speechCalls === 1 ? Buffer.from("invalid fixture audio") : wav);
    }
    if (path === "/rest/v1/ai_usage_records") return json({}, 201);
    if (path.startsWith("/storage/v1/object/postcraft-videos/")) {
      uploaded = body;
      return json({ Key: "postcraft-videos/fixture.mp4", Id: "fixture-upload" });
    }
    if (path === "/rest/v1/video_assets" && req.method === "POST") {
      return json({ id: "fixture-asset", storage_path: "fixture.mp4", size_bytes: uploaded?.length ?? 0, created_at: "2026-12-18" }, 201);
    }
    if (path.startsWith("/storage/v1/object/sign/")) return json({ signedURL: "/object/sign/fixture.mp4" });
    if (req.method === "PATCH" && ["/rest/v1/render_jobs", "/rest/v1/video_projects"].includes(path)) {
      updates.push({ path, query: req.url, ...JSON.parse(body.toString()) });
      return json({});
    }
    unexpected.push(req.method + " " + path);
    return json({ message: "Unexpected fixture request" }, 404);
  });
  try {
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const url = "http://127.0.0.1:" + server.address().port;
    const runWorker = () => run(process.execPath, ["--import", "tsx", "workers/video-render-worker.mjs", "--once"], {
      timeout: 165000,
      env: { ...process.env, NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: "worker-test-fixture", TTS_API_URL: url, TTS_API_KEY: "", FFMPEG_PATH: process.env.FFMPEG_PATH || "C:\\ffmpeg\\bin\\ffmpeg.exe", FFPROBE_PATH: process.env.FFPROBE_PATH || "C:\\ffmpeg\\bin\\ffprobe.exe" },
    });
    if (fixture.retry) {
      const failed = await runWorker();
      assert.match(failed.stdout, /failed/);
      assert.ok(updates.some((update) => update.path.endsWith("render_jobs") && update.status === "failed"));
      assert.ok(updates.some((update) => update.path.endsWith("video_projects") && update.status === "failed" && update.query.includes("user_id=eq.fixture-user")));
      assert.equal(uploaded, undefined);
    }
    const { stdout } = await runWorker();
    assert.deepEqual(unexpected, []);
    assert.match(stdout, /completed/);
    assert.ok(updates.some((update) => update.path.endsWith("render_jobs") && update.status === "completed"));
    assert.ok(uploaded && uploaded.subarray(4, 8).toString() === "ftyp");
    const outputPath = join(dir, "fixture.mp4");
    await writeFile(outputPath, uploaded);
    const probe = await run(process.env.FFPROBE_PATH || "ffprobe", ["-v", "error", "-show_streams", "-show_format", "-of", "json", outputPath]);
    const metadata = JSON.parse(probe.stdout);
    const streams = metadata.streams;
    assert.ok(Math.abs(Number(metadata.format.duration) - fixture.seconds) < 0.5);
    assert.ok(streams.some((stream) => stream.codec_name === "h264" && stream.width === fixture.width && stream.height === fixture.height));
    assert.ok(streams.some((stream) => stream.codec_name === "aac"));
    if (fixture.subtitles === "soft_sub") assert.ok(streams.some((stream) => stream.codec_name === "mov_text"));
    if (fixture.subtitles === "burn_in") assert.ok(!streams.some((stream) => stream.codec_type === "subtitle"));
  } finally {
    server.close();
    await rm(dir, { recursive: true, force: true });
  }
});
}

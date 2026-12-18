type GradioFile = { url?: string; path?: string; mime_type?: string };
type GradioJob = { event_id?: string };
type GradioVideo = { video?: GradioFile };

const LTX_SPACE = "https://lightricks-ltx-video-distilled.hf.space";
const TTS_SPACE = "https://remsky-kokoro-tts-zero.hf.space";
const MAX_VIDEO_BYTES = 120 * 1024 * 1024;
const MAX_AUDIO_BYTES = 40 * 1024 * 1024;

function parseCompletedEvent(stream: string) {
  const events = stream.split(/\r?\n\r?\n/);
  for (const event of events.reverse()) {
    const lines = event.split(/\r?\n/);
    if (!lines.some((line) => line.trim() === "event: complete")) continue;
    const data = lines.find((line) => line.startsWith("data: "))?.slice(6);
    if (!data) throw new Error("The free inference service returned an empty completion event.");
    return JSON.parse(data) as unknown;
  }
  const error = events.flatMap((event) => event.split(/\r?\n/)).find((line) => line.startsWith("data: "))?.slice(6);
  throw new Error(error ? `The free inference service failed: ${error.slice(0, 500)}` : "The free inference service ended without a completion event.");
}

async function gradioCall(space: string, apiName: string, data: unknown[], timeoutMs: number) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  timer.unref?.();
  try {
    const submitted = await fetch(`${space}/gradio_api/call/${apiName}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ data }),
      cache: "no-store",
      signal: controller.signal,
    });
    if (!submitted.ok) throw new Error(`Free inference submission failed (HTTP ${submitted.status}).`);
    const job = await submitted.json() as GradioJob;
    if (!job.event_id || !/^[a-f0-9-]{16,80}$/i.test(job.event_id)) throw new Error("Free inference returned an invalid job id.");

    const completed = await fetch(`${space}/gradio_api/call/${apiName}/${encodeURIComponent(job.event_id)}`, {
      method: "GET",
      headers: { Accept: "text/event-stream" },
      cache: "no-store",
      signal: controller.signal,
    });
    if (!completed.ok) throw new Error(`Free inference job failed (HTTP ${completed.status}).`);
    return parseCompletedEvent(await completed.text());
  } catch (error) {
    if (controller.signal.aborted) throw new Error("Free inference timed out. No paid fallback was attempted.");
    throw error instanceof Error ? error : new Error("Free inference failed. No paid fallback was attempted.");
  } finally {
    clearTimeout(timer);
  }
}

async function downloadSpaceFile(space: string, file: GradioFile | null, maxBytes: number) {
  if (!file || typeof file.url !== "string") throw new Error("Free inference returned no output file.");
  const url = new URL(file.url);
  if (url.origin !== space || !url.pathname.startsWith("/gradio_api/file=")) {
    throw new Error("Free inference returned a file URL outside its trusted Hugging Face Space.");
  }
  const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`Could not retrieve free inference output (HTTP ${response.status}).`);
  const length = Number(response.headers.get("content-length") || 0);
  if (length > maxBytes) throw new Error("Free inference output exceeds the Video Studio size limit.");
  const bytes = Buffer.from(await response.arrayBuffer());
  if (!bytes.length || bytes.length > maxBytes) throw new Error("Free inference returned an empty or oversized file.");
  return bytes;
}

export async function generateFreeLtxScene(input: {
  prompt: string;
  negativePrompt?: string;
  width: number;
  height: number;
  durationSeconds: number;
  seed?: number;
}) {
  if (input.prompt.length < 1 || input.prompt.length > 4000) throw new Error("Scene prompt must be between 1 and 4,000 characters.");
  if (input.width < 256 || input.width > 1280 || input.width % 32 !== 0 || input.height < 256 || input.height > 1280 || input.height % 32 !== 0) {
    throw new Error("LTX scene dimensions must be supported 32-pixel sizes between 256 and 1,280.");
  }
  if (!Number.isFinite(input.durationSeconds) || input.durationSeconds < 0.3 || input.durationSeconds > 8.5) {
    throw new Error("LTX scene duration must be between 0.3 and 8.5 seconds.");
  }
  const frames = Math.min(257, Math.max(9, Math.round(input.durationSeconds * 30 / 8) * 8 + 1));
  const output = await gradioCall(LTX_SPACE, "text_to_video", [
    input.prompt,
    input.negativePrompt ?? "text, logo, watermark",
    null,
    null,
    input.height,
    input.width,
    "text-to-video",
    input.durationSeconds,
    frames,
    input.seed ?? Math.floor(Math.random() * 2_147_483_647),
    false,
    1.0,
    false,
  ], 270_000);
  const result = Array.isArray(output) ? output[0] as (GradioVideo & GradioFile) | null : null;
  return downloadSpaceFile(LTX_SPACE, result?.video ?? result, MAX_VIDEO_BYTES);
}

export async function generateFreeKokoroVoice(input: { text: string; voice?: string }) {
  if (!input.text.trim() || input.text.length > 12_000) throw new Error("Narration must be between 1 and 12,000 characters.");
  const voice = input.voice ?? "af_heart";
  if (!/^(af|am|bf|bm)_[a-z0-9]+$/.test(voice)) throw new Error("Choose a supported Kokoro voice.");
  const output = await gradioCall(TTS_SPACE, "generate_speech_from_ui", [input.text, [voice], 1.0], 180_000);
  const file = Array.isArray(output) ? output[0] : null;
  const bytes = await downloadSpaceFile(TTS_SPACE, file as GradioFile, MAX_AUDIO_BYTES);
  if (bytes.length < 12 || bytes.subarray(0, 4).toString("ascii") !== "RIFF" || bytes.subarray(8, 12).toString("ascii") !== "WAVE") {
    throw new Error("Kokoro returned an invalid WAV voiceover.");
  }
  return bytes;
}

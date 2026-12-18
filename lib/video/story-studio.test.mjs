import test from "node:test";
import assert from "node:assert/strict";
import { matchesMediaSignature } from "./media-signature.ts";
import {
  buildSceneFfmpegArgs,
  buildSrtTimestamp,
  parseStoryStoryboardResponse,
  RENDER_PRESETS,
  renderSrtSubtitles,
  validateSpeechAudioBuffer,
} from "./story-engine.ts";

test("RENDER_PRESETS and SRT cue generation produce exact timings", () => {
  assert.equal(RENDER_PRESETS.portrait_1080.width, 1080);
  assert.equal(RENDER_PRESETS.portrait_1080.height, 1920);
  assert.equal(buildSrtTimestamp(65.25), "00:01:05,250");

  const srt = renderSrtSubtitles([
    { narration: "First line.\nWith break", seconds: 4 },
    { narration: "", seconds: 3 },
    { narration: "Closing insight.", seconds: 5 },
  ]);
  assert.match(srt, /^1\n00:00:00,000 --> 00:00:04,000\nFirst line\. With break/m);
  assert.match(srt, /^2\n00:00:07,000 --> 00:00:12,000\nClosing insight\./m);
});

test("buildSceneFfmpegArgs supports video clips, still Ken Burns images, and color cards", () => {
  const stillArgs = buildSceneFfmpegArgs({
    inputPath: "/tmp/card.png",
    outputPath: "/tmp/out.mp4",
    preset: "portrait_1080",
    durationSec: 5,
    kind: "image",
  });
  assert.ok(stillArgs.includes("-loop"));
  assert.ok(stillArgs.some((arg) => arg.includes("zoompan") && arg.includes("1080x1920")));

  const colorArgs = buildSceneFfmpegArgs({
    inputPath: null,
    outputPath: "/tmp/card.mp4",
    preset: "square_1080",
    durationSec: 4,
    kind: "color_card",
  });
  assert.ok(colorArgs.includes("lavfi"));
  assert.ok(colorArgs.some((arg) => arg.includes("1080x1080")));
});

test("validateSpeechAudioBuffer validates WAV/MP3 headers and rejects invalid bytes", () => {
  const wav = Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WAVE"), Buffer.alloc(16)]);
  assert.equal(validateSpeechAudioBuffer(wav).extension, "wav");

  const mp3 = Buffer.concat([Buffer.from("ID3"), Buffer.alloc(20)]);
  assert.equal(validateSpeechAudioBuffer(mp3, "audio/mpeg").extension, "mp3");

  assert.throws(() => validateSpeechAudioBuffer(Buffer.from("not-audio-bytes-here-123")), /Unsupported/);
  assert.throws(() => validateSpeechAudioBuffer(Buffer.from("not-audio-bytes-here-123"), "audio/mpeg"), /Unsupported/);
});

test("parseStoryStoryboardResponse enforces bounds and extracts fact gaps", () => {
  const parsed = parseStoryStoryboardResponse(
    {
      title: "Founder Decision Story",
      hook: "We rewrote our queue in one weekend.",
      factGaps: ["How long was queue downtime?"],
      scenes: [
        { title: "Problem", visual: "Architecture slide", narration: "Requests timed out.", seconds: 6 },
        { title: "Fix", visual: "Terminal preview", narration: "Lease locking fixed races.", seconds: 8 },
      ],
    },
    "Fallback",
  );
  assert.equal(parsed.scenes.length, 2);
  assert.equal(parsed.factGaps.length, 1);
  assert.match(parsed.script, /Requests timed out/);
});

test("media signatures reject spoofed image, audio and video MIME values", () => {
  const fake = Buffer.from("not a valid media asset");
  for (const mime of ["image/png", "image/jpeg", "image/webp", "video/mp4", "video/webm", "video/quicktime", "audio/wav", "audio/mpeg", "audio/ogg", "audio/mp4"]) {
    assert.equal(matchesMediaSignature(fake, mime), false);
  }
  const wav = Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WAVE")]);
  const mp4 = Buffer.concat([Buffer.alloc(4), Buffer.from("ftyp"), Buffer.alloc(4)]);
  assert.equal(matchesMediaSignature(wav, "audio/wav"), true);
  assert.equal(matchesMediaSignature(mp4, "video/mp4"), true);
  assert.equal(matchesMediaSignature(wav, "video/mp4"), false);
});

import crypto from "node:crypto";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import ffmpegPath from "ffmpeg-static";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  buildSceneFfmpegArgs,
  isValidRenderPreset,
  renderSrtSubtitles,
  type RenderPreset,
} from "./story-engine";
import { synthesizeNarrationSpeech, type TTSProviderPreference } from "./tts-router";
import { matchesMediaSignature } from "./media-signature";

const run = promisify(execFile);
const MAX_OUTPUT = 500 * 1024 * 1024;

export function resolveFfmpegExecutable(): string | null {
  const explicit = process.env.FFMPEG_PATH?.trim();
  if (explicit && existsSync(explicit)) return explicit;
  if (ffmpegPath && existsSync(ffmpegPath)) return ffmpegPath;
  if (process.platform === "win32" && existsSync("C:\\ffmpeg\\bin\\ffmpeg.exe")) {
    return "C:\\ffmpeg\\bin\\ffmpeg.exe";
  }
  return null;
}

export function resolveFfprobeExecutable(): string | null {
  const explicit = process.env.FFPROBE_PATH?.trim();
  if (explicit && existsSync(explicit)) return explicit;
  if (process.platform === "win32" && existsSync("C:\\ffmpeg\\bin\\ffprobe.exe")) {
    return "C:\\ffmpeg\\bin\\ffprobe.exe";
  }
  return null;
}

export type RenderJobRecord = {
  id: string;
  user_id: string;
  studio_project_id: string | null;
  video_project_id: string;
  status: string;
  preset: string;
  voice_id: string;
  tts_provider: string;
  subtitle_mode: string;
  music_asset_id: string | null;
  music_volume: number;
};

type SceneItem = { id?: string; title?: string; narration?: string; assetId?: string; seconds?: number };
type AssetItem = {
  id: string;
  storage_path: string;
  mime_type: string;
  size_bytes: number;
  kind: string;
  rights_confirmed: boolean;
};

export async function executeRenderComposition(params: {
  storageClient: ReturnType<typeof createAdminClient>;
  userId: string;
  project: { id: string; title: string; aspect_ratio: string; script: string; scenes: unknown };
  assets: AssetItem[];
  preset?: RenderPreset;
  voiceId?: string;
  ttsProvider?: TTSProviderPreference;
  subtitleMode?: "none" | "soft_sub" | "burn_in";
  musicAssetId?: string | null;
  musicVolume?: number;
  onProgress?: (pct: number, status?: "rendering" | "validating") => Promise<void>;
}) {
  const ffmpeg = resolveFfmpegExecutable();
  if (!ffmpeg) throw new Error("FFmpeg binary is unavailable in this environment.");

  const scenes = Array.isArray(params.project.scenes) ? (params.project.scenes as SceneItem[]) : [];
  if (!scenes.length) throw new Error("Add at least one scene before rendering.");
  if (scenes.length > 12) throw new Error("Rendering is limited to 12 scenes per export.");

  const sceneDurations = scenes.map((scene) => Math.max(1, Math.min(30, Number(scene.seconds) || 4)));
  if (sceneDurations.reduce((sum, s) => sum + s, 0) > 150) {
    throw new Error("A rendered video is limited to 150 seconds.");
  }

  const preset: RenderPreset =
    params.preset && isValidRenderPreset(params.preset)
      ? params.preset
      : params.project.aspect_ratio === "16:9"
        ? "landscape_1080"
        : params.project.aspect_ratio === "1:1"
          ? "square_1080"
          : "portrait_1080";

  const allowedVideoTypes = new Set(["video/mp4", "video/webm", "video/quicktime"]);
  const allowedImageTypes = new Set(["image/png", "image/jpeg", "image/webp"]);
  const allowedAudioTypes = new Set(["audio/wav", "audio/mpeg", "audio/ogg", "audio/mp4"]);

  const dir = await mkdtemp(path.join(tmpdir(), "postcraft-render-"));
  try {
    await params.onProgress?.(15, "rendering");
    const concat: string[] = [];

    for (let i = 0; i < scenes.length; i++) {
      const scene = scenes[i];
      const outFile = path.join(dir, `scene-${String(i).padStart(2, "0")}.mp4`);
      const asset = scene.assetId ? params.assets.find((item) => item.id === scene.assetId) : undefined;

      if (!asset) {
        // Fallback motion/color typography card when a scene relies purely on narration + captions
        const args = buildSceneFfmpegArgs({
          inputPath: null,
          outputPath: outFile,
          preset,
          durationSec: sceneDurations[i],
          kind: "color_card",
        });
        await run(ffmpeg, args, { timeout: 60_000, maxBuffer: 4 * 1024 * 1024 });
      } else {
        if (asset.size_bytes > MAX_OUTPUT || (asset.kind === "upload" && !asset.rights_confirmed)) {
          throw new Error("Scene asset fails size limit or lacks rights confirmation.");
        }
        const isImage = allowedImageTypes.has(asset.mime_type);
        const isVideo = allowedVideoTypes.has(asset.mime_type);
        if (!isImage && !isVideo) {
          throw new Error(`Unsupported scene media type: ${asset.mime_type}`);
        }
        const { data: blob, error: downloadError } = await params.storageClient.storage
          .from("postcraft-videos")
          .download(asset.storage_path);
        if (downloadError || !blob) throw new Error("Could not download a scene asset from private storage.");

        const ext = ({
          "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp",
          "video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov",
        } as Record<string, string>)[asset.mime_type];
        const inputFile = path.join(dir, `input-${String(i).padStart(2, "0")}.${ext}`);
        if (blob.size !== asset.size_bytes || blob.size > MAX_OUTPUT) throw new Error("Scene asset size is invalid.");
        const bytes = Buffer.from(await blob.arrayBuffer());
        if (!matchesMediaSignature(bytes, asset.mime_type)) throw new Error("Scene asset signature does not match its media type.");
        await writeFile(inputFile, bytes);

        const args = buildSceneFfmpegArgs({
          inputPath: inputFile,
          outputPath: outFile,
          preset,
          durationSec: sceneDurations[i],
          kind: isImage ? "image" : "video",
        });
        await run(ffmpeg, args, { timeout: 90_000, maxBuffer: 4 * 1024 * 1024 });
      }

      concat.push(`file '${outFile.replace(/\\/g, "/").replace(/'/g, "'\\''")}'`);
      await params.onProgress?.(Math.min(55, 15 + Math.round(((i + 1) / scenes.length) * 40)));
    }

    const script =
      scenes.map((scene) => (typeof scene.narration === "string" ? scene.narration.trim() : "")).filter(Boolean).join("\n\n") ||
      params.project.script;
    if (!script.trim() || script.length > 12_000) {
      throw new Error("Add a narration script under 12,000 characters before rendering.");
    }

    const speech = await synthesizeNarrationSpeech({
      text: script,
      voice: params.voiceId || "af_heart",
      preferredProvider: params.ttsProvider || "auto",
      userId: params.userId,
      projectId: null,
    });

    await params.onProgress?.(70);

    const audioPath = path.join(dir, `narration.${speech.extension}`);
    const concatPath = path.join(dir, "scenes.txt");
    const subtitlePath = path.join(dir, "subtitles.srt");
    const outputPath = path.join(dir, "render.mp4");

    await writeFile(audioPath, speech.audio);
    await writeFile(concatPath, concat.join("\n"));

    const srtContent = params.subtitleMode === "none" ? "" : renderSrtSubtitles(scenes);
    if (srtContent) await writeFile(subtitlePath, srtContent, "utf8");

    let musicPath: string | null = null;
    if (params.musicAssetId) {
      const musicAsset = params.assets.find((item) => item.id === params.musicAssetId);
      if (musicAsset && allowedAudioTypes.has(musicAsset.mime_type) && musicAsset.rights_confirmed) {
        const { data: musicBlob } = await params.storageClient.storage
          .from("postcraft-videos")
          .download(musicAsset.storage_path);
        if (musicBlob) {
          const ext = musicAsset.storage_path.split(".").pop() || "mp3";
          musicPath = path.join(dir, `music.${ext}`);
          if (musicBlob.size !== musicAsset.size_bytes || musicBlob.size > MAX_OUTPUT) throw new Error("Music asset size is invalid.");
          const bytes = Buffer.from(await musicBlob.arrayBuffer());
          if (!matchesMediaSignature(bytes, musicAsset.mime_type)) throw new Error("Music asset signature does not match its media type.");
          await writeFile(musicPath, bytes);
        }
      }
    }

    const muxArgs: string[] = [
      "-hide_banner",
      "-loglevel",
      "error",
      "-y",
      "-f",
      "concat",
      "-safe",
      "0",
      "-i",
      concatPath,
      "-i",
      audioPath,
    ];
    if (musicPath) {
      muxArgs.push("-stream_loop", "-1", "-i", musicPath);
    }
    const srtInputIndex = musicPath ? 3 : 2;
    const includeSoftSubs = Boolean(srtContent) && params.subtitleMode !== "burn_in";
    const includeBurnedSubs = Boolean(srtContent) && params.subtitleMode === "burn_in";
    if (includeSoftSubs) {
      muxArgs.push("-i", subtitlePath);
    }

    muxArgs.push("-map", "0:v:0");
    if (musicPath) {
      const vol = Math.max(0.05, Math.min(0.45, Number(params.musicVolume ?? 0.18)));
      muxArgs.push(
        "-filter_complex",
        `[2:a]volume=${vol}[bg];[1:a][bg]amix=inputs=2:duration=first:dropout_transition=2[aout]`,
        "-map",
        "[aout]",
      );
    } else {
      muxArgs.push("-map", "1:a:0");
    }

    if (includeSoftSubs) {
      muxArgs.push("-map", `${srtInputIndex}:s:0`);
    }

    if (includeBurnedSubs) muxArgs.push("-vf", "subtitles=subtitles.srt");

    muxArgs.push(
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      "-crf",
      "23",
      "-c:a",
      "aac",
      "-b:a",
      "128k",
      ...(includeSoftSubs ? ["-c:s", "mov_text"] : []),
      "-shortest",
      "-movflags",
      "+faststart",
      outputPath,
    );

    await run(ffmpeg, muxArgs, { cwd: dir, timeout: 240_000, maxBuffer: 4 * 1024 * 1024 });
    await params.onProgress?.(88, "validating");

    const rendered = await readFile(outputPath);
    if (rendered.length < 1024 || rendered.length > MAX_OUTPUT || rendered.subarray(4, 8).toString("ascii") !== "ftyp") {
      throw new Error("FFmpeg did not produce a valid MP4 within the size limit.");
    }

    const ffprobe = resolveFfprobeExecutable();
    if (ffprobe) {
      await run(ffprobe, ["-v", "error", "-show_entries", "format=duration", "-of", "json", outputPath], {
        timeout: 15_000,
      });
    }

    const objectPath = `${params.userId}/${params.project.id}/renders/${crypto.randomUUID()}.mp4`;
    const uploaded = await params.storageClient.storage
      .from("postcraft-videos")
      .upload(objectPath, rendered, { contentType: "video/mp4", upsert: false, cacheControl: "3600" });
    if (uploaded.error) throw new Error("Could not store the rendered MP4.");

    const assetInsert = await params.storageClient
      .from("video_assets")
      .insert({
        user_id: params.userId,
        project_id: params.project.id,
        kind: "render",
        storage_path: objectPath,
        mime_type: "video/mp4",
        size_bytes: rendered.length,
        rights_confirmed: true,
        provider: `FFmpeg + ${speech.provider}`,
        model: `H.264/AAC (${speech.model})`,
      })
      .select("id,storage_path,size_bytes,created_at")
      .single();
    if (assetInsert.error || !assetInsert.data) {
      throw new Error("MP4 was rendered but its asset record could not be saved.");
    }

    const { data: signed } = await params.storageClient.storage.from("postcraft-videos").createSignedUrl(objectPath, 3600);
    await params.storageClient
      .from("video_projects")
      .update({ status: "ready", last_error: null, updated_at: new Date().toISOString() })
      .eq("id", params.project.id)
      .eq("user_id", params.userId);

    return {
      asset: { ...assetInsert.data, signedUrl: signed?.signedUrl ?? null },
      ttsProvider: speech.provider,
    };
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

export async function processNextRenderJob(workerId: string) {
  const admin = createAdminClient();
  const { data: claimed, error: claimError } = await admin.rpc("acquire_render_job_lease", {
    p_worker_id: workerId,
    p_lease_seconds: 300,
  });

  if (claimError) throw claimError;
  const jobs = (claimed ?? []) as RenderJobRecord[];
  if (!jobs.length) return { processed: false as const };

  const job = jobs[0];
  try {
    const [{ data: project, error: projErr }, { data: assets, error: assetErr }] = await Promise.all([
      admin
        .from("video_projects")
        .select("id,title,aspect_ratio,script,scenes")
        .eq("id", job.video_project_id)
        .eq("user_id", job.user_id)
        .single(),
      admin
        .from("video_assets")
        .select("id,storage_path,mime_type,size_bytes,kind,rights_confirmed")
        .eq("project_id", job.video_project_id)
        .eq("user_id", job.user_id),
    ]);
    if (projErr || !project) throw new Error("Video project not found for queued render job.");
    if (assetErr) throw assetErr;

    const result = await executeRenderComposition({
      storageClient: admin,
      userId: job.user_id,
      project,
      assets: (assets ?? []) as AssetItem[],
      preset: isValidRenderPreset(job.preset) ? job.preset : "portrait_1080",
      voiceId: job.voice_id,
      ttsProvider: (job.tts_provider as TTSProviderPreference) || "auto",
      subtitleMode: (job.subtitle_mode as "none" | "soft_sub" | "burn_in") || "soft_sub",
      musicAssetId: job.music_asset_id,
      musicVolume: Number(job.music_volume ?? 0.18),
      onProgress: async (progress, status) => {
        await admin
          .from("render_jobs")
          .update({
            progress,
            ...(status ? { status } : {}),
            lease_until: new Date(Date.now() + 300_000).toISOString(),
            updated_at: new Date().toISOString(),
          })
          .eq("id", job.id);
      },
    });

    await admin
      .from("render_jobs")
      .update({
        status: "completed",
        progress: 100,
        output_asset_id: result.asset.id,
        completed_at: new Date().toISOString(),
        lease_until: null,
        error_code: null,
        error_message: null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", job.id);

    return { processed: true as const, jobId: job.id, status: "completed" as const };
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 1000) : "Worker render failed.";
    await admin
      .from("render_jobs")
      .update({
        status: "failed",
        error_code: "render_failed",
        error_message: message,
        lease_until: null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", job.id);
    await admin
      .from("video_projects")
      .update({ status: "failed", last_error: message, updated_at: new Date().toISOString() })
      .eq("id", job.video_project_id)
      .eq("user_id", job.user_id);
    return { processed: true as const, jobId: job.id, status: "failed" as const, error: message };
  }
}

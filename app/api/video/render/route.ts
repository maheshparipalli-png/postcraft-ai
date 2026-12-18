import crypto from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import ffmpegPath from "ffmpeg-static";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { generateFreeKokoroVoice } from "@/lib/video/free-providers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;
const run = promisify(execFile);
const MAX_OUTPUT = 500 * 1024 * 1024;

function failure(message: string, status: number) {
  return NextResponse.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return failure("Please sign in first.", 401);
  let body: { projectId?: unknown };
  try { body = await request.json() as { projectId?: unknown }; } catch { return failure("Invalid render request.", 400); }
  if (typeof body.projectId !== "string" || !/^[0-9a-f-]{36}$/i.test(body.projectId)) return failure("Save the project before rendering.", 400);
  const { data: project } = await supabase.from("video_projects").select("id,title,aspect_ratio,script,scenes").eq("id", body.projectId).single();
  if (!project) return failure("Video Studio project not found.", 404);
  const scenes = Array.isArray(project.scenes) ? project.scenes as Array<{ id?: string; narration?: string; assetId?: string; seconds?: number }> : [];
  if (!scenes.length || scenes.some((scene) => !scene.assetId)) return failure("Generate a video asset for every scene before rendering.", 409);
  if (scenes.length > 10) return failure("Rendering is limited to 10 scenes per export.", 413);
  const sceneDurations = scenes.map((scene) => Math.max(1, Math.min(30, Number(scene.seconds) || 3)));
  if (sceneDurations.reduce((sum, duration) => sum + duration, 0) > 120) return failure("A rendered video is limited to 120 seconds. Shorten the scene durations and retry.", 413);
  if (!ffmpegPath) return failure("FFmpeg is unavailable in this deployment environment.", 503);

  const dir = await mkdtemp(path.join(tmpdir(), "postcraft-video-"));
  try {
    const assetIds = scenes.map((scene) => scene.assetId as string);
    const { data: assets, error } = await supabase.from("video_assets").select("id,storage_path,mime_type,size_bytes,kind,rights_confirmed").eq("project_id", project.id).in("id", assetIds);
    const allowedVideoTypes = new Set(["video/mp4", "video/webm", "video/quicktime"]);
    if (error || !assets || assets.length !== assetIds.length || assets.some((asset) => !allowedVideoTypes.has(asset.mime_type) || asset.size_bytes > 500 * 1024 * 1024 || (asset.kind === "upload" && !asset.rights_confirmed))) return failure("One or more scene files are missing, invalid, or lack rights confirmation.", 409);
    const dimensions = project.aspect_ratio === "16:9" ? "1280:720" : project.aspect_ratio === "1:1" ? "720:720" : project.aspect_ratio === "4:5" ? "720:900" : "720:1280";
    const [width, height] = dimensions.split(":");
    const videoFilter = `fps=30,scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,setsar=1`;
    const concat: string[] = [];
    for (let i = 0; i < scenes.length; i++) {
      const asset = assets.find((item) => item.id === scenes[i].assetId)!;
      const { data: blob, error: downloadError } = await supabase.storage.from("postcraft-videos").download(asset.storage_path);
      if (downloadError || !blob) throw new Error("Could not retrieve a saved scene for rendering.");
      const inputFile = path.join(dir, `input-${String(i).padStart(2, "0")}`);
      const file = path.join(dir, `scene-${String(i).padStart(2, "0")}.mp4`);
      await writeFile(inputFile, Buffer.from(await blob.arrayBuffer()));
      await run(ffmpegPath, ["-hide_banner", "-loglevel", "error", "-y", "-stream_loop", "-1", "-i", inputFile, "-t", String(sceneDurations[i]), "-vf", videoFilter, "-an", "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p", "-r", "30", "-movflags", "+faststart", file], { timeout: 60_000, maxBuffer: 4 * 1024 * 1024 });
      concat.push(`file '${file.replace(/\\/g, "/").replace(/'/g, "'\\''")}'`);
    }
    const script = scenes.map((scene) => typeof scene.narration === "string" ? scene.narration.trim() : "").filter(Boolean).join("\n\n") || project.script;
    if (!script.trim() || script.length > 12_000) return failure("Add a narration script under 12,000 characters before rendering.", 400);
    const audio = await generateFreeKokoroVoice({ text: script });
    const audioPath = path.join(dir, "narration.wav");
    const concatPath = path.join(dir, "scenes.txt");
    const subtitlePath = path.join(dir, "subtitles.srt");
    const outputPath = path.join(dir, "render.mp4");
    await writeFile(audioPath, audio);
    await writeFile(concatPath, concat.join("\n"));
    let cursor = 0;
    const cues = scenes.flatMap((scene, index) => {
      const start = cursor;
      const duration = sceneDurations[index];
      cursor += duration;
      if (typeof scene.narration !== "string" || !scene.narration.trim()) return [];
      const time = (value: number) => {
        const ms = Math.round(value * 1000);
        return `${String(Math.floor(ms / 3600000)).padStart(2, "0")}:${String(Math.floor((ms % 3600000) / 60000)).padStart(2, "0")}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")},${String(ms % 1000).padStart(3, "0")}`;
      };
      return [`${index + 1}\n${time(start)} --> ${time(cursor)}\n${scene.narration.trim().replace(/\r?\n/g, " ")}\n`];
    });
    if (cues.length) await writeFile(subtitlePath, cues.join("\n"), "utf8");
    await run(ffmpegPath, ["-hide_banner", "-loglevel", "error", "-y", "-f", "concat", "-safe", "0", "-i", concatPath, "-i", audioPath, ...(cues.length ? ["-i", subtitlePath] : []),
      "-map", "0:v:0", "-map", "1:a:0", ...(cues.length ? ["-map", "2:s:0"] : []), "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-c:a", "aac", "-b:a", "128k", ...(cues.length ? ["-c:s", "mov_text"] : []), "-shortest", "-movflags", "+faststart", outputPath], { timeout: 240_000, maxBuffer: 4 * 1024 * 1024 });
    const rendered = await readFile(outputPath);
    if (rendered.length < 1024 || rendered.length > MAX_OUTPUT || rendered.subarray(4, 8).toString("ascii") !== "ftyp") throw new Error("FFmpeg did not produce a valid MP4 within the size limit.");
    const objectPath = `${user.id}/${project.id}/renders/${crypto.randomUUID()}.mp4`;
    const uploaded = await supabase.storage.from("postcraft-videos").upload(objectPath, rendered, { contentType: "video/mp4", upsert: false, cacheControl: "3600" });
    if (uploaded.error) throw new Error("Could not store the rendered MP4.");
    const assetInsert = await supabase.from("video_assets").insert({ user_id: user.id, project_id: project.id, kind: "render", storage_path: objectPath, mime_type: "video/mp4", size_bytes: rendered.length, rights_confirmed: true, provider: "FFmpeg", model: "H.264/AAC" }).select("id,storage_path,size_bytes,created_at").single();
    if (assetInsert.error || !assetInsert.data) throw new Error("MP4 was rendered but its project metadata could not be saved.");
    const { data: signed } = await supabase.storage.from("postcraft-videos").createSignedUrl(objectPath, 3600);
    await supabase.from("video_projects").update({ status: "ready", last_error: null, updated_at: new Date().toISOString() }).eq("id", project.id);
    return NextResponse.json({ asset: { ...assetInsert.data, signedUrl: signed?.signedUrl ?? null }, cost: "$0 provider charge; Hugging Face ZeroGPU daily quota is consumed for narration" }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Video render failed.";
    await supabase.from("video_projects").update({ status: "failed", last_error: message.slice(0, 1000), updated_at: new Date().toISOString() }).eq("id", project.id);
    return failure(message, 502);
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

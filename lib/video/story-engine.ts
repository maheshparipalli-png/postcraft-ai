export const STORY_NARRATIVE_MODES = [
  { id: "personal", label: "Personal Story", description: "First-person inflection point, decision, and honest lesson." },
  { id: "founder", label: "Founder Journey", description: "Company origin, trade-offs built along the way, and earned takeaways." },
  { id: "corporate", label: "Corporate Story", description: "Organizational milestone or transformation grounded in verified outcomes." },
  { id: "case_study", label: "Case Study", description: "Problem -> Intervention -> Observed result breakdown." },
  { id: "explainer", label: "Explainer", description: "Clear conceptual walkthrough answering how and why something works." },
  { id: "product_demo", label: "Product Walkthrough", description: "Workflow step-by-step focusing on practical user outcomes." },
  { id: "documentary", label: "Narrated Documentary", description: "Evidence-led mini documentary synthesizing verified sources." },
] as const;

export type StoryNarrativeMode = (typeof STORY_NARRATIVE_MODES)[number]["id"];

export const RENDER_PRESETS = {
  portrait_1080: { label: "Portrait HD (1080×1920)", width: 1080, height: 1920, aspectRatio: "9:16" as const },
  square_1080: { label: "Square HD (1080×1080)", width: 1080, height: 1080, aspectRatio: "1:1" as const },
  landscape_1080: { label: "Landscape HD (1920×1080)", width: 1920, height: 1080, aspectRatio: "16:9" as const },
  portrait_720: { label: "Portrait Fast (720×1280)", width: 720, height: 1280, aspectRatio: "9:16" as const },
  square_720: { label: "Square Fast (720×720)", width: 720, height: 720, aspectRatio: "1:1" as const },
  landscape_720: { label: "Landscape Fast (1280×720)", width: 1280, height: 720, aspectRatio: "16:9" as const },
} as const;

export type RenderPreset = keyof typeof RENDER_PRESETS;

export function isValidRenderPreset(value: unknown): value is RenderPreset {
  return typeof value === "string" && value in RENDER_PRESETS;
}

export function buildSrtTimestamp(totalSeconds: number): string {
  const safeSeconds = Math.max(0, Number.isFinite(totalSeconds) ? totalSeconds : 0);
  const ms = Math.round(safeSeconds * 1000);
  const hours = Math.floor(ms / 3600000);
  const minutes = Math.floor((ms % 3600000) / 60000);
  const seconds = Math.floor((ms % 60000) / 1000);
  const millis = ms % 1000;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")},${String(millis).padStart(3, "0")}`;
}

export function renderSrtSubtitles(
  scenes: Array<{ narration?: string; seconds?: number }>,
): string {
  let cursor = 0;
  const cues: string[] = [];
  for (const scene of scenes) {
    const start = cursor;
    const duration = Math.max(1, Math.min(30, Number(scene.seconds) || 4));
    cursor += duration;
    const text = typeof scene.narration === "string" ? scene.narration.replace(/\r?\n/g, " ").replace(/\s+/g, " ").trim() : "";
    if (!text) continue;
    cues.push(`${cues.length + 1}\n${buildSrtTimestamp(start)} --> ${buildSrtTimestamp(cursor)}\n${text}\n`);
  }
  return cues.join("\n");
}

export function validateSpeechAudioBuffer(
  bytes: Buffer,
  contentType?: string | null,
): { extension: "wav" | "mp3"; mimeType: "audio/wav" | "audio/mpeg" } {
  if (!bytes || bytes.length < 16) {
    throw new Error("TTS provider returned an empty audio payload.");
  }
  if (bytes.length > 40 * 1024 * 1024) {
    throw new Error("TTS audio payload exceeds 40 MB limit.");
  }

  const isWav =
    bytes.subarray(0, 4).toString("ascii") === "RIFF" &&
    bytes.subarray(8, 12).toString("ascii") === "WAVE";
  if (isWav) {
    return { extension: "wav", mimeType: "audio/wav" };
  }

  const isMp3 =
    bytes.subarray(0, 3).toString("ascii") === "ID3" ||
    (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0) ||
    /mpeg|mp3/i.test(contentType || "");
  if (isMp3) {
    return { extension: "mp3", mimeType: "audio/mpeg" };
  }

  throw new Error("Unsupported or unrecognized TTS audio format (expected WAV or MP3).");
}

export function buildSceneFfmpegArgs(params: {
  inputPath: string | null;
  outputPath: string;
  preset: RenderPreset;
  durationSec: number;
  kind: "video" | "image" | "color_card";
  accentHex?: string;
}): string[] {
  const { width, height } = RENDER_PRESETS[params.preset];
  const duration = Math.max(1, Math.min(30, Number(params.durationSec) || 4));

  if (params.kind === "color_card" || !params.inputPath) {
    const color = /^#[0-9a-f]{6}$/i.test(params.accentHex || "") ? params.accentHex! : "#153d35";
    return [
      "-hide_banner",
      "-loglevel",
      "error",
      "-y",
      "-f",
      "lavfi",
      "-i",
      `color=c=${color}:s=${width}x${height}:d=${duration}:r=30`,
      "-an",
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      "-crf",
      "23",
      "-pix_fmt",
      "yuv420p",
      "-movflags",
      "+faststart",
      params.outputPath,
    ];
  }

  if (params.kind === "image") {
    const frames = Math.round(duration * 30);
    // Gentle Ken Burns slow zoom + centered fit inside target dimensions
    const vf = `scale=${width * 2}:${height * 2}:force_original_aspect_ratio=increase,crop=${width * 2}:${height * 2},zoompan=z='min(zoom+0.0006,1.08)':d=${frames}:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=${width}x${height}:fps=30,setsar=1`;
    return [
      "-hide_banner",
      "-loglevel",
      "error",
      "-y",
      "-loop",
      "1",
      "-i",
      params.inputPath,
      "-t",
      String(duration),
      "-vf",
      vf,
      "-an",
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      "-crf",
      "23",
      "-pix_fmt",
      "yuv420p",
      "-r",
      "30",
      "-movflags",
      "+faststart",
      params.outputPath,
    ];
  }

  const vf = `fps=30,scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,setsar=1`;
  return [
    "-hide_banner",
    "-loglevel",
    "error",
    "-y",
    "-stream_loop",
    "-1",
    "-i",
    params.inputPath,
    "-t",
    String(duration),
    "-vf",
    vf,
    "-an",
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-crf",
    "23",
    "-pix_fmt",
    "yuv420p",
    "-r",
    "30",
    "-movflags",
    "+faststart",
    params.outputPath,
  ];
}

export function buildStoryScriptPrompt(input: {
  mode: StoryNarrativeMode;
  topic: string;
  audience: string;
  aspectRatio: string;
  sourceMaterial: string;
  brandProfile?: {
    display_name?: string | null;
    headline?: string | null;
    forbidden_phrases?: string[] | null;
  } | null;
}) {
  const modeMeta = STORY_NARRATIVE_MODES.find((m) => m.id === input.mode) ?? STORY_NARRATIVE_MODES[4];
  const forbidden = Array.isArray(input.brandProfile?.forbidden_phrases) && input.brandProfile.forbidden_phrases.length
    ? `Avoid forbidden clichés: ${input.brandProfile.forbidden_phrases.join(", ")}.`
    : "";

  return `You are PostCraft Story Studio creating a documentary/story-led LinkedIn video storyboard.

STRICT GROUNDING RULES:
- Use ONLY verified facts and author-supplied material below.
- NEVER invent statistics, customer quotes, dates, fake personal hardships, or achievements.
- If concrete numbers or personal examples are missing, list them under "factGaps" so the creator can add them.
${forbidden}

NARRATIVE MODE: ${modeMeta.label} (${modeMeta.description})
AUTHOR: ${input.brandProfile?.display_name || "Creator"} ${input.brandProfile?.headline ? `(${input.brandProfile.headline})` : ""}
AUDIENCE: ${input.audience}
ASPECT RATIO: ${input.aspectRatio}
TOPIC: ${input.topic}

SOURCE MATERIAL:
${input.sourceMaterial.slice(0, 8000)}

Return ONLY valid JSON:
{
  "title": "crisp video title",
  "hook": "spoken opening line (first 3-5 seconds)",
  "factGaps": ["optional clarifying questions for missing real-world details"],
  "scenes": [
    {
      "title": "short scene label",
      "visual": "concrete visual description (photo, chart card, product clip, or title graphic)",
      "narration": "spoken narration for this scene",
      "seconds": 6
    }
  ]
}`;
}

export type GeneratedStoryScene = {
  id: string;
  title: string;
  visual: string;
  narration: string;
  seconds: number;
};

export function parseStoryStoryboardResponse(
  raw: unknown,
  fallbackTitle: string,
): {
  title: string;
  hook: string;
  script: string;
  factGaps: string[];
  scenes: GeneratedStoryScene[];
} {
  const obj = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const title = typeof obj.title === "string" && obj.title.trim() ? obj.title.trim().slice(0, 240) : fallbackTitle;
  const hook = typeof obj.hook === "string" ? obj.hook.trim().slice(0, 400) : "";
  const factGaps = Array.isArray(obj.factGaps)
    ? obj.factGaps.map((item) => (typeof item === "string" ? item.trim().slice(0, 280) : "")).filter(Boolean).slice(0, 6)
    : [];

  const scenesRaw = Array.isArray(obj.scenes) ? obj.scenes : [];
  const scenes: GeneratedStoryScene[] = scenesRaw
    .map((item, idx): GeneratedStoryScene | null => {
      if (!item || typeof item !== "object") return null;
      const rec = item as Record<string, unknown>;
      const narration = typeof rec.narration === "string" ? rec.narration.trim().slice(0, 1200) : "";
      const visual = typeof rec.visual === "string" ? rec.visual.trim().slice(0, 500) : "Visual scene card";
      const sceneTitle = typeof rec.title === "string" && rec.title.trim() ? rec.title.trim().slice(0, 120) : `Scene ${idx + 1}`;
      const seconds = Math.max(3, Math.min(25, Math.round(Number(rec.seconds) || 6)));
      if (!narration) return null;
      return {
        id: `scene-${idx + 1}`,
        title: sceneTitle,
        visual,
        narration,
        seconds,
      };
    })
    .filter((s): s is GeneratedStoryScene => Boolean(s))
    .slice(0, 10);

  const script = scenes.map((s) => s.narration).join("\n\n") || hook || fallbackTitle;
  return { title, hook, script, factGaps, scenes };
}

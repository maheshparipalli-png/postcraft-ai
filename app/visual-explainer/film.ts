export type Scene = {
  image?: string;
  change?: { x: number; y: number };
  highlight?: boolean;
  frame: string;
  time: number;
  caption: string;
  narration: string;
  description: string;
  split: boolean;
  origin: string;
};
export async function sample(source: File | string) {
  const video = document.createElement("video");
  video.crossOrigin = "anonymous";
  video.muted = true;
  const url =
    typeof source === "string"
      ? new URL(source).href
      : URL.createObjectURL(source);
  if (typeof source === "string" && !url.startsWith("https://"))
    throw Error("Use a direct HTTPS video address.");
  function wait(event: string) {
    return new Promise<void>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(Error("Video timed out. Try a local file.")),
        15000,
      );
      video.onerror = () => {
        clearTimeout(timer);
        reject(
          Error("Cannot decode video. Check format or cross-origin access."),
        );
      };
      video.addEventListener(
        event,
        () => {
          clearTimeout(timer);
          resolve();
        },
        { once: true },
      );
    });
  }
  try {
    const ready = wait("loadeddata");
    video.src = url;
    await ready;
    if (!Number.isFinite(video.duration) || !video.duration)
      throw Error("Choose a recorded video.");
    const canvas = document.createElement("canvas");
    const scale = 720 / Math.max(video.videoWidth, video.videoHeight);
    canvas.width = video.videoWidth * scale;
    canvas.height = video.videoHeight * scale;
    const frames = [];
    const grid = document.createElement("canvas");
    grid.width = 48;
    grid.height = 32;
    const ctx = grid.getContext("2d", { willReadFrequently: true })!;
    let previous: Uint8ClampedArray | undefined;
    for (const fraction of [0.1, 0.5, 0.9]) {
      const seek = wait("seeked");
      video.currentTime = video.duration * fraction;
      await seek;
      canvas
        .getContext("2d")!
        .drawImage(video, 0, 0, canvas.width, canvas.height);
      ctx.drawImage(canvas, 0, 0, 48, 32);
      const pixels = ctx.getImageData(0, 0, 48, 32).data;
      let change,
        largest = 4 * 4 * 3 * 20;
      if (previous) {
        for (let y = 0; y < 32; y += 4)
          for (let x = 0; x < 48; x += 4) {
            let delta = 0;
            for (let row = y; row < y + 4; row++)
              for (let col = x; col < x + 4; col++) {
                const k = 4 * (row * 48 + col);
                for (let j = k; j < k + 3; j++)
                  delta += Math.abs(pixels[j] - previous[j]);
              }
            if (delta > largest) {
              change = { x: (x + 2) / 48, y: (y + 2) / 32 };
              largest = delta;
            }
          }
      }
      previous = pixels;
      frames.push({
        change,
        time: video.currentTime,
        frame: canvas.toDataURL("image/jpeg", 0.78),
      });
    }
    return frames;
  } finally {
    video.removeAttribute("src");
    video.load();
    if (typeof source !== "string") URL.revokeObjectURL(url);
  }
}
export const sizes = {
  "16:9": [1280, 720],
  "1:1": [900, 900],
  "9:16": [720, 1280],
};
function wrapText(
  context: CanvasRenderingContext2D,
  value: string,
  maxWidth: number,
  maxLines: number,
) {
  const words = value.trim().split(/\s+/).filter(Boolean);
  if (!words.length || maxLines < 1) return [];
  const lines: string[] = [];
  let line = "";
  let wordIndex = 0;
  for (; wordIndex < words.length; wordIndex++) {
    const candidate = line ? `${line} ${words[wordIndex]}` : words[wordIndex];
    if (line && context.measureText(candidate).width > maxWidth) {
      lines.push(line);
      if (lines.length === maxLines) break;
      line = words[wordIndex];
    } else {
      line = candidate;
    }
  }
  if (wordIndex === words.length && line && lines.length < maxLines) lines.push(line);
  if (wordIndex < words.length && lines.length) {
    let last = lines[lines.length - 1];
    const rest = words.slice(wordIndex).join(" ");
    const suffix = rest ? " …" : "…";
    while (last && context.measureText(last + suffix).width > maxWidth)
      last = last.slice(0, last.lastIndexOf(" ") > 0 ? last.lastIndexOf(" ") : -1);
    lines[lines.length - 1] = (last || "").trimEnd() + "…";
  }
  return lines;
}
export async function prepareSceneImage(file: File) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type))
    throw Error("Choose a JPG, PNG or WebP image.");
  if (file.size > 12 * 1024 * 1024)
    throw Error("Choose an image smaller than 12 MB.");
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw Error("Image could not be prepared.");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.84);
  } finally {
    bitmap.close();
  }
}
export async function paint(
  canvas: HTMLCanvasElement,
  scenes: Scene[],
  format: keyof typeof sizes,
) {
  const images = await Promise.all(
    scenes.map(async (s) => {
      const source = s.image || s.frame;
      if (!source) return null;
      const img = new Image();
      img.src = source;
      await img.decode();
      return img;
    }),
  );
  const [w, h] = sizes[format];
  canvas.width = w;
  canvas.height = h;
  const c = canvas.getContext("2d")!;
  const mint = "#77ebc2";
  const margin = Math.max(40, Math.round(w * 0.055));
  return (i: number, t: number) => {
    const scene = scenes[i],
      img = images[i];
    c.fillStyle = "#0b1923";
    c.fillRect(0, 0, w, h);
    const panel = scene.split && img ? w * 0.52 : w;
    const top = h * 0.11,
      bottom = h * 0.46;
    if (img) {
      const scale =
        Math.min(panel / img.width, (bottom - top) / img.height) *
        (0.99 + 0.01 * t);
      c.drawImage(
        img,
        (panel - img.width * scale) / 2,
        (bottom + top - img.height * scale) / 2,
        img.width * scale,
        img.height * scale,
      );
    }
    if (img && scene.change && scene.highlight) {
      const zoom =
        Math.min(panel / img.width, (bottom - top) / img.height) *
        (0.99 + 0.01 * t);
      const x = panel / 2 + (scene.change.x - 0.5) * img.width * zoom,
        y = (bottom + top) / 2 + (scene.change.y - 0.5) * img.height * zoom;
      c.save();
      c.strokeStyle = mint;
      c.lineWidth = 3;
      c.beginPath();
      c.arc(x, y, 21 + 6 * Math.sin(t * Math.PI), 0, Math.PI * 2);
      c.stroke();
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(panel * 0.5, bottom - 24);
      c.stroke();
      c.fillStyle = "#0b1923";
      c.fillRect(panel * 0.5 - 126, bottom - 40, 252, 32);
      c.fillStyle = mint;
      c.font = "bold 16px monospace";
      c.textAlign = "center";
      c.fillText("LARGEST PIXEL CHANGE", panel * 0.5, bottom - 18);
      c.restore();
    }
    if (!img || scene.split) {
      const left = img ? panel : 0,
        width = w - left,
        y = h * 0.32;
      c.strokeStyle = "#335869";
      c.lineWidth = 3;
      for (let x = left + 20; x < w; x += 30)
        for (let a = top; a < bottom; a += 30) {
          c.fillStyle = "#244052";
          c.fillRect(x, a, 2, 2);
        }
      c.beginPath();
      c.moveTo(left + width * 0.16, y);
      c.lineTo(left + width * 0.84, y);
      c.stroke();
      for (let j = 0; j < 3; j++) {
        const x = left + width * (0.16 + 0.34 * j);
        c.fillStyle = j === i ? mint : "#264758";
        c.beginPath();
        c.arc(x, y, width * 0.065, 0, 7);
        c.fill();
        c.fillStyle = j === i ? "#10232e" : "white";
        c.font = "bold 22px monospace";
        c.textAlign = "center";
        c.fillText("0" + (j + 1), x, y + 7);
        if (j === i) {
          c.strokeStyle = mint;
          c.beginPath();
          c.arc(x, y, width * 0.08, 0, 2 * Math.PI * t);
          c.stroke();
        }
      }
    }
    c.textAlign = "left";
    c.fillStyle = mint;
    c.font = `bold ${Math.max(16, Math.round(w * 0.016))}px monospace`;
    c.fillText(
      "FIELD NOTES    /    0" +
        (i + 1) +
        "     " +
        (img ? scene.time.toFixed(2) + " s" : "CONCEPT"),
      margin,
      h * 0.075,
    );
    c.fillStyle = "white";
    const headingSize = Math.max(38, Math.min(52, Math.round(w * 0.04)));
    const headingLineHeight = Math.round(headingSize * 1.04);
    c.font = `bold ${headingSize}px sans-serif`;
    const headingLines = wrapText(c, scene.caption, w - margin * 2, 2);
    const headingY = h * 0.5;
    headingLines.forEach((line, lineIndex) => {
      c.fillText(line, margin, headingY + headingLineHeight * lineIndex);
    });
    const bodySize = Math.max(34, Math.min(44, Math.round(w * 0.034)));
    const bodyLineHeight = Math.round(bodySize * 1.2);
    c.font = `${bodySize}px sans-serif`;
    c.fillStyle = "#c7dce4";
    const storyText = scene.narration?.trim() || scene.description?.trim() || scene.caption || "";
    const narrationY = headingY + headingLines.length * headingLineHeight + Math.round(bodySize * 0.3);
    const maxNarrationLines = Math.max(1, Math.floor((h - margin - narrationY) / bodyLineHeight));
    const narrationLines = wrapText(c, storyText, w - margin * 2, maxNarrationLines);
    narrationLines.forEach((line, lineIndex) => {
      c.fillText(line, margin, narrationY + lineIndex * bodyLineHeight);
    });
    c.fillStyle = mint;
    c.fillRect(0, h - 7, (w * (i + t)) / scenes.length, 7);
    c.fillStyle = "rgba(9,20,29," + Math.max(0, 1 - t * 10) + ")";
    c.fillRect(0, 0, w, h);
  };
}
export async function render(
  canvas: HTMLCanvasElement,
  scenes: Scene[],
  format: keyof typeof sizes,
  progress: (n: number) => void,
  only?: number,
) {
  const mimeType = "video/mp4;codecs=avc1.42001f";
  if (!window.MediaRecorder?.isTypeSupported(mimeType))
    throw Error("This browser cannot record H.264 MP4.");
  const draw = await paint(canvas, scenes, format);
  const stream = canvas.captureStream(24);
  try {
    const recorder = new MediaRecorder(stream, { mimeType });
    const chunks: Blob[] = [];
    const done = new Promise<Blob>((resolve, reject) => {
      recorder.ondataavailable = (e) => chunks.push(e.data);
      recorder.onstop = () => resolve(new Blob(chunks, { type: "video/mp4" }));
      recorder.onerror = () => reject(Error("MP4 encoding failed."));
    });
    recorder.start();
    for (let i = 0; i < scenes.length; i++) {
      if (only !== undefined && only !== i) continue;
      const start = performance.now();
      for (let n = 0; n < 168; n++) {
        draw(i, n / 168);
        if (n % 28 === 0)
          progress(
            only !== undefined
              ? Math.round((n * 100) / 72)
              : Math.round((100 * (i + n / 168)) / scenes.length),
          );
        await new Promise((r) =>
          setTimeout(
            r,
            Math.max(0, start + ((n + 1) * 1000) / 24 - performance.now()),
          ),
        );
      }
    }
    recorder.stop();
    const blob = await done;
    if (!blob.size) throw Error("Empty export.");
    return blob;
  } finally {
    stream.getTracks().forEach((t) => t.stop());
  }
}

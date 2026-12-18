import { createClient } from "../../lib/supabase/client";
import { render, type Scene, type sizes } from "./film";
export type ExportRecord = {
  projectId: string;
  assetId: string;
  publicationId?: string;
  caption?: string;
  published?: boolean;
};
export async function videoRequest(
  route: string,
  body: object,
  method = "POST",
) {
  const response = await fetch("/api/video/" + route, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result)
    throw Error(
      result?.error ||
        "Video service unavailable. Check sign-in and connection.",
    );
  return result;
}
export async function narrate(
  p: {
    topic: string;
    format: keyof typeof sizes;
    scenes: Scene[];
    source: string;
    rights: string;
  },
  owner: string,
  canvas: HTMLCanvasElement,
  sourceUrl: string,
  licenseUrl: string,
  progress: (s: string) => void,
) {
  if (p.scenes.some((s) => !s.narration.trim()))
    throw Error("Write a short narration for each scene.");
  const licenseKind = p.rights.startsWith("Licensed")
    ? "licensed"
    : p.rights.startsWith("Verified")
      ? "public-domain"
      : "owned";
  if (
    licenseKind !== "owned" &&
    ![sourceUrl, licenseUrl].every((v) => /^https:\/\/[^\s]+$/.test(v))
  )
    throw Error("Both source and permission evidence must be HTTPS links.");
  if (
    !confirm(
      "Confirm rights to all material and save this version to private PostCraft storage? Narration text goes to free Kokoro and uses ZeroGPU quota.",
    )
  )
    return;
  const client = createClient();
  const {
    data: { user },
  } = await client.auth.getUser();
  if (!user || user.id !== owner)
    throw Error("Sign in again before exporting.");
  progress("Saving a private project…");
  const payload = {
    title: "Explainer · " + p.topic,
    topic: p.topic,
    aspectRatio: p.format,
    script: p.scenes.map((s) => s.narration).join("\n"),
    sourceRecords: [
      {
        type: "visual-explainer",
        source: p.source,
        licenseKind,
        sourceUrl,
        licenseUrl,
        rightsConfirmed: true,
      },
    ],
  };
  const { project } = await videoRequest("projects", payload);
  const scenes = [];
  for (const [i, s] of p.scenes.entries()) {
    const clip = await render(
      canvas,
      p.scenes,
      p.format,
      (n) => progress("Creating scene " + (i + 1) + " of 3 · " + n + "%"),
      i,
    );
    const storagePath =
      owner + "/" + project.id + "/uploads/" + crypto.randomUUID() + ".mp4";
    progress("Uploading scene " + (i + 1) + " of 3…");
    const { error } = await client.storage
      .from("postcraft-videos")
      .upload(storagePath, clip, { contentType: "video/mp4", upsert: false });
    if (error) throw Error("Private clip upload failed.");
    const { asset } = await videoRequest("assets", {
      projectId: project.id,
      storagePath,
      filename: "scene-" + (i + 1) + ".mp4",
      mimeType: "video/mp4",
      sizeBytes: clip.size,
      licenseKind,
      sourceUrl,
      licenseUrl,
      rightsConfirmed: true,
    });
    scenes.push({
      id: crypto.randomUUID(),
      assetId: asset.id,
      title: s.caption,
      visual: s.description,
      narration: s.narration,
      seconds: 3,
      origin: s.origin,
      time: s.time,
      split: s.split,
    });
  }
  await videoRequest("projects/" + project.id, { scenes }, "PUT");
  progress("Rendering with FFmpeg and Kokoro…");
  const { asset } = await videoRequest("render", { projectId: project.id });
  if (!asset?.signedUrl || !asset.id) throw Error("Missing private render.");
  const response = await fetch(asset.signedUrl);
  if (!response.ok) throw Error("Cannot download private render.");
  const film = await response.blob();
  if (film.size < 1024 || (await film.slice(4, 8).text()) !== "ftyp")
    throw Error("Invalid rendered MP4.");
  return {
    film,
    remote: { projectId: project.id as string, assetId: asset.id as string },
  };
}
export async function linkedin(record: ExportRecord, caption: string) {
  if (record.published) return record;
  if (!record.publicationId) {
    if (!caption.trim() || caption.length > 3000)
      throw Error("Enter a caption of up to 3,000 characters.");
    if (
      !confirm(
        "Upload this rendered MP4 to LinkedIn for processing? Publishing requires another confirmation.",
      )
    )
      return;
    const { publicationId } = await videoRequest("linkedin-upload", {
      projectId: record.projectId,
      assetId: record.assetId,
      caption: caption.trim(),
    });
    if (!publicationId) throw Error("Upload was not confirmed.");
    return { ...record, publicationId, caption: caption.trim() };
  }
  if (
    !confirm(
      "Publish this video publicly to LinkedIn now?\n\n" + record.caption,
    )
  )
    return;
  const result = await videoRequest("linkedin-publish", {
    publicationId: record.publicationId,
    confirm: true,
  });
  if (result.status !== "published")
    throw Error("Publication unconfirmed. Check LinkedIn before retrying.");
  return { ...record, published: true };
}

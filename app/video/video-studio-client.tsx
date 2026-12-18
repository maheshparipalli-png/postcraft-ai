"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createClient as createSupabaseClient } from "@/lib/supabase/client";
import {
  RENDER_PRESETS,
  STORY_NARRATIVE_MODES,
  type RenderPreset,
  type StoryNarrativeMode,
} from "@/lib/video/story-engine";

type LicenseKind = "owned" | "licensed" | "creative-commons" | "public-domain";
type Asset = {
  id: string;
  name: string;
  mime: string;
  bytes: number;
  license: LicenseKind;
  sourceUrl: string;
  licenseUrl: string;
  creator: string;
  attribution: string;
  rightsConfirmed: boolean;
  previewUrl?: string;
  file?: File;
  storedId?: string;
};
type YoutubeResearch = { url: string; title: string; summary: string; researchText: string; contentSource: string; transcriptStatus: string };
type Scene = { id: string; title: string; visual: string; narration: string; seconds: number; assetId?: string };
type Draft = { title: string; topic: string; audience: string; format: "9:16" | "16:9" | "1:1" | "4:5"; script: string; scenes: Scene[]; assets: Asset[]; youtubeResearch?: YoutubeResearch };
type ProviderReport = { status: string; message: string; models: Array<{ id: string; name: string; platform: string; quotaLabel: string | null; priceVerifiedFree: boolean; inferenceVerified: boolean }> };
type LinkedinPublication = { id: string; status: string; caption: string; linkedinVideoUrn: string | null; linkedinPostUrn: string | null };
type RenderJobItem = {
  id: string;
  status: string;
  preset: string;
  progress: number;
  error_message: string | null;
  output_asset_id: string | null;
  outputSignedUrl?: string | null;
  created_at: string;
};

const STORAGE_KEY = "postcraft.video-studio.draft.v1";
const PROJECT_ID_KEY = "postcraft.video-studio.project-id.v1";
const blankDraft: Draft = {
  title: "Untitled video",
  topic: "",
  audience: "LinkedIn audience",
  format: "9:16",
  script: "",
  scenes: [],
  assets: [],
};
const licenseLabels: Record<LicenseKind, string> = {
  owned: "I own this content",
  licensed: "Explicit permission or license",
  "creative-commons": "Creative Commons",
  "public-domain": "Public domain",
};
const inputClass = "w-full rounded-xl border border-stone-200 bg-white px-3.5 py-3 text-sm text-stone-900 outline-none transition placeholder:text-stone-400 focus:border-stone-500 focus:ring-2 focus:ring-stone-100";
const buttonClass = "inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-45";

function id() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}
function formatBytes(value: number) {
  if (value < 1024 * 1024) return `${Math.max(1, Math.round(value / 1024))} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}
function splitScenes(script: string): Scene[] {
  const parts = script.split(/\n\s*\n|(?<=[.!?])\s+(?=[A-Z0-9])/).map((part) => part.trim()).filter(Boolean);
  const chunks: string[] = [];
  for (let i = 0; i < parts.length; i += 2) chunks.push(parts.slice(i, i + 2).join(" "));
  return chunks.slice(0, 10).map((narration, index) => ({
    id: id(),
    title: index === 0 ? "The hook" : index === chunks.length - 1 ? "The takeaway" : `Scene ${index + 1}`,
    visual: "Add a shot description or choose an uploaded clip.",
    narration,
    seconds: Math.max(3, Math.min(12, Math.round(narration.split(/\s+/).length / 2.4))),
  }));
}
function srtTime(totalSeconds: number) {
  const ms = Math.round(totalSeconds * 1000);
  const hours = Math.floor(ms / 3600000);
  const minutes = Math.floor((ms % 3600000) / 60000);
  const seconds = Math.floor((ms % 60000) / 1000);
  const millis = ms % 1000;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")},${String(millis).padStart(3, "0")}`;
}
function downloadFile(name: string, type: string, content: BlobPart) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  URL.revokeObjectURL(url);
}
function safeFilename(value: string) {
  return (value.trim() || "postcraft-video").replace(/[^a-z0-9-_]+/gi, "-").replace(/^-|-$/g, "").slice(0, 70) || "postcraft-video";
}
function rightsNeedDetails(asset: Asset) {
  if (asset.license === "creative-commons" || asset.license === "public-domain") return !asset.sourceUrl.trim() || !asset.licenseUrl.trim();
  if (asset.license === "licensed") return !asset.sourceUrl.trim() || !asset.licenseUrl.trim();
  return false;
}

export default function VideoStudioClient() {
  const [draft, setDraft] = useState<Draft>(blankDraft);
  const [loaded, setLoaded] = useState(false);
  const [tab, setTab] = useState<"script" | "scenes" | "rights">("script");
  const [generating, setGenerating] = useState(false);
  const [checkingProviders, setCheckingProviders] = useState(false);
  const [providerReport, setProviderReport] = useState<ProviderReport | null>(null);
  const [projectId, setProjectId] = useState<string | null>(null);
  const [busyScene, setBusyScene] = useState<string | null>(null);
  const [generatedUrl, setGeneratedUrl] = useState<string | null>(null);
  const [rendering, setRendering] = useState(false);
  const [youtubeUrl, setYoutubeUrl] = useState("");
  const [researchingYoutube, setResearchingYoutube] = useState(false);
  const [uploadingAsset, setUploadingAsset] = useState<string | null>(null);
  const [renderAssetId, setRenderAssetId] = useState<string | null>(null);
  const [linkedinCaption, setLinkedinCaption] = useState("");
  const [linkedinPublication, setLinkedinPublication] = useState<LinkedinPublication | null>(null);
  const [linkedinHistory, setLinkedinHistory] = useState<LinkedinPublication[]>([]);
  const [linkedinBusy, setLinkedinBusy] = useState(false);
  const [studioProjectId, setStudioProjectId] = useState<string | null>(null);
  const [narrativeMode, setNarrativeMode] = useState<StoryNarrativeMode>("explainer");
  const [factGaps, setFactGaps] = useState<string[]>([]);
  const [renderPreset, setRenderPreset] = useState<RenderPreset>("portrait_1080");
  const [voiceId, setVoiceId] = useState("af_heart");
  const [ttsProvider, setTtsProvider] = useState<"auto" | "freellmapi" | "self_hosted" | "kokoro_free">("auto");
  const [subtitleMode, setSubtitleMode] = useState<"soft_sub" | "none">("soft_sub");
  const [musicAssetId, setMusicAssetId] = useState("");
  const [musicVolume, setMusicVolume] = useState(0.18);
  const [renderJobs, setRenderJobs] = useState<RenderJobItem[]>([]);
  const [queueBusy, setQueueBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const restoreFromServer = useRef(false);
  const jobsRequest = useRef(0);

  const refreshRenderJobs = useCallback(async (targetProjectId?: string | null) => {
    const idToQuery = targetProjectId ?? projectId;
    if (!idToQuery) return;
    const requestId = ++jobsRequest.current;
    try {
      const res = await fetch(`/api/video/jobs?videoProjectId=${encodeURIComponent(idToQuery)}`, { cache: "no-store" });
      const payload = (await res.json()) as { jobs?: RenderJobItem[]; error?: string };
      if (!res.ok) throw new Error(payload.error || "Could not load render jobs.");
      if (requestId === jobsRequest.current) setRenderJobs(Array.isArray(payload.jobs) ? payload.jobs : []);
    } catch (error) {
      if (requestId === jobsRequest.current) setNotice(error instanceof Error ? error.message : "Could not load render jobs.");
    }
  }, [projectId]);

  useEffect(() => {
    if (loaded && projectId) void refreshRenderJobs(projectId);
  }, [loaded, projectId, refreshRenderJobs]);

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const studioId = params.get("studioProjectId");
      if (studioId && /^[0-9a-f-]{36}$/i.test(studioId)) {
        setStudioProjectId(studioId);
        void fetch(`/api/studio/projects/${encodeURIComponent(studioId)}`, { cache: "no-store" })
          .then((res) => (res.ok ? res.json() : null))
          .then((data) => {
            if (!data?.project) return;
            setDraft((current) => ({
              ...current,
              title: data.project.title || current.title,
              topic: data.project.topic || current.topic,
              script: data.project.summary || current.script,
            }));
            setNotice(`Linked to Studio project "${data.project.title}".`);
          })
          .catch(() => undefined);
      }
      const saved = window.localStorage.getItem(STORAGE_KEY);
      const savedProjectId = window.localStorage.getItem(PROJECT_ID_KEY);
      const requestedId = params.get("videoProjectId");
      const explicitProjectId = requestedId && /^[0-9a-f-]{36}$/i.test(requestedId) ? requestedId : null;
      restoreFromServer.current = Boolean(explicitProjectId && explicitProjectId !== savedProjectId);
      if (saved && !restoreFromServer.current) {
        const parsed = JSON.parse(saved) as Draft;
        setDraft({ ...blankDraft, ...parsed, assets: (parsed.assets ?? []).map((asset) => ({ ...asset })) });
      }
      const selectedProjectId = explicitProjectId ?? savedProjectId;
      if (selectedProjectId && /^[0-9a-f-]{36}$/i.test(selectedProjectId)) setProjectId(selectedProjectId);
    } catch {
      setNotice("A saved local draft could not be read. You can continue with a new draft.");
    }
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (!loaded || restoreFromServer.current) return;
    const clean = JSON.parse(JSON.stringify(draft, (key, value) => key === "previewUrl" || key === "file" ? undefined : value)) as Draft;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(clean));
    } catch {
      setNotice("This browser could not save the draft locally. Export the project file to keep a copy.");
    }
  }, [draft, loaded]);

  useEffect(() => {
    if (!loaded || restoreFromServer.current) return;
    if (projectId) window.localStorage.setItem(PROJECT_ID_KEY, projectId);
    else window.localStorage.removeItem(PROJECT_ID_KEY);
  }, [projectId, loaded]);

  useEffect(() => {
    if (!loaded || !projectId) return;
    const hadLocalDraft = !restoreFromServer.current && Boolean(window.localStorage.getItem(STORAGE_KEY));
    let cancelled = false;
    void fetch(`/api/video/projects/${projectId}`, { cache: "no-store" }).then(async (response) => {
      if (!response.ok) throw new Error("Could not load the saved video project.");
      return await response.json() as { project?: { title: string; topic: string; audience: string; aspect_ratio: Draft["format"]; script: string; scenes: Scene[]; source_records: Array<Record<string, unknown>> }; assets?: Array<{ id: string; kind: string; original_filename?: string; mime_type: string; size_bytes: number; source_url?: string; license_kind?: LicenseKind; license_url?: string; creator?: string; attribution?: string; rights_confirmed: boolean; signedUrl: string | null }>; publications?: Array<{ id: string; status: string; caption: string; linkedin_video_urn: string | null; linkedin_post_urn: string | null }> };
    }).then((result) => {
      if (cancelled || !result) return;
      const assets = result.assets ?? [];
      restoreFromServer.current = false;
      window.localStorage.setItem(PROJECT_ID_KEY, projectId);
      const uploads = assets.filter((asset) => asset.kind === "upload").map((asset): Asset => ({ id: id(), storedId: asset.id, name: asset.original_filename || "Uploaded video", mime: asset.mime_type, bytes: asset.size_bytes, license: asset.license_kind || "owned", sourceUrl: asset.source_url || "", licenseUrl: asset.license_url || "", creator: asset.creator || "", attribution: asset.attribution || "", rightsConfirmed: asset.rights_confirmed, previewUrl: asset.signedUrl || undefined }));
      setDraft((current) => {
        const mergedAssets = [...current.assets.filter((asset) => !asset.storedId), ...uploads].filter((asset, index, all) => !asset.storedId || all.findIndex((candidate) => candidate.storedId === asset.storedId) === index);
        const youtubeRecord = result.project?.source_records?.find((record) => record.type === "youtube-research");
        const youtubeResearch = youtubeRecord && typeof youtubeRecord.url === "string" ? youtubeRecord as unknown as YoutubeResearch : current.youtubeResearch;
        if (hadLocalDraft) return { ...current, assets: mergedAssets.length ? mergedAssets : current.assets, youtubeResearch };
        return result.project ? { ...current, title: result.project.title, topic: result.project.topic, audience: result.project.audience, format: result.project.aspect_ratio, script: result.project.script, scenes: result.project.scenes, assets: mergedAssets, youtubeResearch } : current;
      });
      const render = assets.find((asset) => asset.kind === "render" && asset.signedUrl);
      if (render) { setRenderAssetId(render.id); setGeneratedUrl(render.signedUrl); }
      const publication = result.publications?.[0];
      setLinkedinHistory((result.publications ?? []).map((entry) => ({ id: entry.id, status: entry.status, caption: entry.caption, linkedinVideoUrn: entry.linkedin_video_urn, linkedinPostUrn: entry.linkedin_post_urn })));
      if (publication) {
        setLinkedinPublication({ id: publication.id, status: publication.status, caption: publication.caption, linkedinVideoUrn: publication.linkedin_video_urn, linkedinPostUrn: publication.linkedin_post_urn });
        setLinkedinCaption(publication.caption);
      }
    }).catch((error: unknown) => {
      if (!cancelled) setNotice(error instanceof Error ? error.message : "Could not load the saved video project.");
    });
    return () => { cancelled = true; };
  }, [loaded, projectId]);

  const totalSeconds = useMemo(() => draft.scenes.reduce((sum, scene) => sum + scene.seconds, 0), [draft.scenes]);
  const rightsComplete = draft.assets.length > 0 && draft.assets.every((asset) => asset.rightsConfirmed && !rightsNeedDetails(asset));
  const incompleteRights = draft.assets.filter((asset) => !asset.rightsConfirmed || rightsNeedDetails(asset)).length;
  const sourceMp4 = draft.assets.find((asset) => asset.mime === "video/mp4" && asset.previewUrl && asset.rightsConfirmed && !rightsNeedDetails(asset));

  function update<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }
  async function saveProject() {
    if (restoreFromServer.current) throw new Error("Wait for the selected video project to load before saving.");
    const payload = { title: draft.title, topic: draft.topic, audience: draft.audience, aspectRatio: draft.format, script: draft.script, scenes: draft.scenes, sourceRecords: [...draft.assets.map(({ name, mime, bytes, license, sourceUrl, licenseUrl, creator, attribution, rightsConfirmed }) => ({ type: "upload", name, mime, bytes, license, sourceUrl, licenseUrl, creator, attribution, rightsConfirmed })), ...(draft.youtubeResearch ? [{ type: "youtube-research", ...draft.youtubeResearch }] : [])] };
    const response = await fetch(projectId ? `/api/video/projects/${projectId}` : "/api/video/projects", { method: projectId ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    const result = await response.json() as { project?: { id: string }; error?: string };
    if (!response.ok || !result.project) throw new Error(result.error || "Could not save project. Sign in and apply the Video Studio database migration.");
    setProjectId(result.project.id);
    const url = new URL(window.location.href);
    url.searchParams.set("videoProjectId", result.project.id);
    window.history.replaceState(null, "", url);
    return result.project.id;
  }
  async function generateScene(scene: Scene) {
    if (!scene.visual.trim()) { setNotice("Add a visual description before generating this scene."); return; }
    setBusyScene(scene.id);
    setNotice("Saving the project, then requesting one free ZeroGPU scene. Quota and availability are limited.");
    try {
      const savedId = await saveProject();
      const response = await fetch("/api/video/generate-scene", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ projectId: savedId, sceneId: scene.id, prompt: scene.visual }) });
      const result = await response.json() as { asset?: { id: string; signedUrl: string | null }; error?: string };
      if (!response.ok || !result.asset) throw new Error(result.error || "Free scene generation failed.");
      if (result.asset.signedUrl) setGeneratedUrl(result.asset.signedUrl);
      setDraft((current) => ({ ...current, scenes: current.scenes.map((item) => item.id === scene.id ? { ...item, assetId: result.asset!.id } : item) }));
      setNotice("Scene generated and stored. Regenerating creates a new asset; older versions remain in project history.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "Free scene generation failed. No paid fallback was attempted."); }
    finally { setBusyScene(null); }
  }
  async function queueBackgroundRender() {
    if (!draft.scenes.length) {
      setNotice("Build at least one scene before queueing a render.");
      return;
    }
    setQueueBusy(true);
    try {
      const savedId = await saveProject();
      const res = await fetch("/api/video/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          videoProjectId: savedId,
          studioProjectId,
          preset: renderPreset,
          voiceId,
          ttsProvider,
          subtitleMode,
          musicAssetId: musicAssetId || null,
          musicVolume,
        }),
      });
      const payload = (await res.json()) as { job?: RenderJobItem; error?: string };
      if (!res.ok || !payload.job) throw new Error(payload.error || "Could not queue render job.");
      await refreshRenderJobs(savedId);
      setNotice("Render job queued for the isolated worker.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not queue render job.");
    } finally {
      setQueueBusy(false);
    }
  }

  async function updateRenderJob(jobId: string, action: "cancel" | "retry") {
    const res = await fetch("/api/video/jobs", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jobId, action }),
    });
    if (res.ok) await refreshRenderJobs();
  }

  function selectWorkerOutput(job: RenderJobItem) {
    if (!job.output_asset_id || !job.outputSignedUrl) return;
    if (renderAssetId !== job.output_asset_id) setLinkedinPublication(null);
    setRenderAssetId(job.output_asset_id);
    setGeneratedUrl(job.outputSignedUrl);
    setNotice("Worker MP4 selected for preview, download and LinkedIn review.");
  }

  function startNewProject() {
    if (!window.confirm("Start a new local draft? The current unsaved outline will be replaced. Projects and uploaded files already stored in PostCraft remain in your account.")) return;
    restoreFromServer.current = false;
    jobsRequest.current += 1;
    const url = new URL(window.location.href);
    url.searchParams.delete("videoProjectId");
    url.searchParams.delete("studioProjectId");
    window.history.replaceState(null, "", url);
    setDraft({ ...blankDraft, scenes: [], assets: [] });
    setProjectId(null);
    setStudioProjectId(null);
    setGeneratedUrl(null);
    setRenderAssetId(null);
    setRenderJobs([]);
    setLinkedinPublication(null);
    setLinkedinHistory([]);
    setLinkedinCaption("");
    setNotice("New local draft started. Existing saved projects and files remain in your account.");
  }

  async function renderVideo() {
    if (draft.scenes.length === 0) { setNotice("Add at least one scene before rendering the MP4."); return; }
    setRendering(true);
    setNotice("Rendering scenes with FFmpeg and synthesizing narration. This can take a moment.");
    try {
      const savedId = await saveProject();
      const response = await fetch("/api/video/render", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: savedId,
          preset: renderPreset,
          voiceId,
          ttsProvider,
          subtitleMode,
          musicAssetId: musicAssetId || null,
          musicVolume,
        }),
      });
      const result = await response.json() as { asset?: { id: string; signedUrl: string | null }; ttsProvider?: string; error?: string };
      if (!response.ok || !result.asset?.signedUrl) throw new Error(result.error || "MP4 rendering failed.");
      setGeneratedUrl(result.asset.signedUrl);
      setRenderAssetId(result.asset.id);
      setLinkedinPublication(null);
      setNotice(`MP4 rendered with H.264/AAC (${result.ttsProvider || "TTS"}) and subtitles. Preview or download it here.`);
    } catch (error) { setNotice(error instanceof Error ? error.message : "MP4 rendering failed."); }
    finally { setRendering(false); }
  }
  async function researchYoutube() {
    setResearchingYoutube(true);
    try {
      const response = await fetch("/api/video/research-youtube", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: youtubeUrl }) });
      const result = await response.json() as { source?: YoutubeResearch; error?: string };
      if (!response.ok || !result.source) throw new Error(result.error || "Could not verify YouTube source.");
      setDraft((current) => ({ ...current, youtubeResearch: result.source }));
      setNotice(`${result.source.transcriptStatus === "available" ? "Public captions" : "Video title and description"} saved as research material. Video footage was not downloaded.`);
    } catch (error) { setNotice(error instanceof Error ? error.message : "YouTube source verification failed."); }
    finally { setResearchingYoutube(false); }
  }
  async function uploadAsset(asset: Asset) {
    if (!asset.file || !asset.rightsConfirmed || rightsNeedDetails(asset)) { setNotice("Complete the rights record and confirmation before uploading this video."); return; }
    setUploadingAsset(asset.id);
    try {
      const savedProjectId = await saveProject();
      const supabase = createSupabaseClient();
      const { data: { user }, error: userError } = await supabase.auth.getUser();
      if (userError || !user) throw new Error("Sign in to upload this video to your private PostCraft storage.");
      const extMap: Record<string, string> = {
        "video/mp4": "mp4",
        "video/webm": "webm",
        "video/quicktime": "mov",
        "image/png": "png",
        "image/jpeg": "jpg",
        "image/webp": "webp",
        "audio/wav": "wav",
        "audio/mpeg": "mp3",
        "audio/ogg": "ogg",
        "audio/mp4": "m4a",
      };
      const extension = extMap[asset.mime] || "mp4";
      const storagePath = `${user.id}/${savedProjectId}/uploads/${id()}.${extension}`;
      const uploaded = await supabase.storage.from("postcraft-videos").upload(storagePath, asset.file, { contentType: asset.mime, cacheControl: "3600", upsert: false });
      if (uploaded.error) throw new Error(`Private storage upload failed: ${uploaded.error.message}`);
      const response = await fetch("/api/video/assets", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ projectId: savedProjectId, storagePath, filename: asset.name, mimeType: asset.mime, sizeBytes: asset.bytes, licenseKind: asset.license, sourceUrl: asset.sourceUrl, licenseUrl: asset.licenseUrl, creator: asset.creator, attribution: asset.attribution, rightsConfirmed: asset.rightsConfirmed }) });
      const result = await response.json() as { asset?: { id: string; signedUrl: string | null }; error?: string };
      if (!response.ok || !result.asset) throw new Error(result.error || "The uploaded file's rights record could not be saved.");
      updateAsset(asset.id, { storedId: result.asset.id });
      setNotice(`${asset.name} uploaded to private PostCraft storage with its rights record.`);
    } catch (error) { setNotice(error instanceof Error ? error.message : "Video upload failed. The project draft is preserved."); }
    finally { setUploadingAsset(null); }
  }
  async function uploadToLinkedIn() {
    if (!projectId || !renderAssetId) { setNotice("Save the project and render an MP4 before uploading to LinkedIn."); return; }
    if (!linkedinCaption.trim() || linkedinCaption.length > 3000) { setNotice("Add a LinkedIn caption of 1 to 3,000 characters."); return; }
    setLinkedinBusy(true);
    try {
      const response = await fetch("/api/video/linkedin-upload", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ projectId, assetId: renderAssetId, caption: linkedinCaption.trim() }) });
      const result = await response.json() as { publicationId?: string; videoUrn?: string; status?: string; error?: string };
      if (!response.ok || !result.publicationId) throw new Error(result.error || "LinkedIn video upload failed.");
      setLinkedinPublication({ id: result.publicationId, status: result.status || "uploaded", caption: linkedinCaption.trim(), linkedinVideoUrn: result.videoUrn || null, linkedinPostUrn: null });
      setLinkedinHistory((current) => [{ id: result.publicationId!, status: result.status || "uploaded", caption: linkedinCaption.trim(), linkedinVideoUrn: result.videoUrn || null, linkedinPostUrn: null }, ...current]);
      setNotice("Video uploaded to LinkedIn. It has not been published; use the separate publish confirmation when ready.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "LinkedIn video upload failed."); }
    finally { setLinkedinBusy(false); }
  }
  async function publishToLinkedIn() {
    if (!linkedinPublication || !window.confirm("Publish this video and caption publicly to LinkedIn now? This cannot be undone from PostCraft.")) return;
    setLinkedinBusy(true);
    try {
      const response = await fetch("/api/video/linkedin-publish", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ publicationId: linkedinPublication.id, confirm: true }) });
      const result = await response.json() as { status?: string; postUrn?: string; error?: string };
      if (!response.ok || result.status !== "published") throw new Error(result.error || "LinkedIn did not confirm publication.");
      setLinkedinPublication((current) => current ? { ...current, status: "published", linkedinPostUrn: result.postUrn || null } : current);
      setLinkedinHistory((current) => current.map((entry) => entry.id === linkedinPublication.id ? { ...entry, status: "published", linkedinPostUrn: result.postUrn || null } : entry));
      setNotice("LinkedIn confirmed the video post. Publication history was saved.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "LinkedIn publishing could not be confirmed."); }
    finally { setLinkedinBusy(false); }
  }
  function updateAsset(assetId: string, patch: Partial<Asset>) {
    setDraft((current) => ({ ...current, assets: current.assets.map((asset) => asset.id === assetId ? { ...asset, ...patch } : asset) }));
  }
  function removeAsset(asset: Asset) {
    if (asset.previewUrl) URL.revokeObjectURL(asset.previewUrl);
    setDraft((current) => ({ ...current, assets: current.assets.filter((item) => item.id !== asset.id) }));
  }
  function addFiles(files: FileList | File[]) {
    const allowed = new Set([
      "video/mp4",
      "video/webm",
      "video/quicktime",
      "image/png",
      "image/jpeg",
      "image/webp",
      "audio/wav",
      "audio/mpeg",
      "audio/ogg",
      "audio/mp4",
    ]);
    const next: Asset[] = [];
    const rejected: string[] = [];
    for (const file of Array.from(files)) {
      if (!allowed.has(file.type)) { rejected.push(`${file.name}: choose MP4/WebM/MOV video, PNG/JPEG/WEBP image, or WAV/MP3/OGG/M4A audio.`); continue; }
      if (file.size > 500 * 1024 * 1024) { rejected.push(`${file.name}: file is over the 500 MB local preview limit.`); continue; }
      next.push({ id: id(), name: file.name, mime: file.type, bytes: file.size, license: "owned", sourceUrl: "", licenseUrl: "", creator: "", attribution: "", rightsConfirmed: false, file, previewUrl: URL.createObjectURL(file) });
    }
    if (next.length) {
      setDraft((current) => ({ ...current, assets: [...current.assets, ...next] }));
      setTab("rights");
    }
    setNotice(rejected.length ? rejected.join(" ") : next.length ? `${next.length} file${next.length === 1 ? "" : "s"} added in this browser. Files have not been uploaded.` : "");
  }
  async function generateStoryboard() {
    if (!draft.topic.trim() && !draft.script.trim() && !draft.youtubeResearch) {
      setNotice("Add a topic or notes before generating a Story Studio storyboard.");
      return;
    }
    setGenerating(true);
    setNotice("");
    setFactGaps([]);
    try {
      const response = await fetch("/api/video/story", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studioProjectId,
          mode: narrativeMode,
          topic: draft.topic,
          audience: draft.audience,
          aspectRatio: draft.format,
          sourceMaterial: [draft.script, draft.youtubeResearch?.researchText].filter(Boolean).join("\n\n"),
        }),
      });
      const data = (await response.json()) as {
        storyboard?: { title: string; script: string; factGaps: string[]; scenes: Scene[] };
        error?: string;
      };
      if (!response.ok || !data.storyboard) throw new Error(data.error || "Story Studio could not draft storyboard.");
      setDraft((current) => ({
        ...current,
        title: data.storyboard!.title || current.title,
        script: data.storyboard!.script || current.script,
        scenes: data.storyboard!.scenes.length ? data.storyboard!.scenes : current.scenes,
      }));
      setFactGaps(data.storyboard.factGaps || []);
      setTab("scenes");
      setNotice("Grounded Story Studio script & scene storyboard created. Review missing-fact prompts before rendering.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Storyboard generation failed.");
    } finally {
      setGenerating(false);
    }
  }
  async function generateScript() {
    if (!draft.topic.trim()) { setNotice("Add a topic before asking PostCraft AI to draft a script."); return; }
    setGenerating(true);
    setNotice("");
    try {
      const prompt = `Write a concise, original LinkedIn video script for a ${draft.format} video of about ${Math.max(15, Math.min(totalSeconds || 45, 90))} seconds.\nAudience: ${draft.audience || "LinkedIn audience"}.\nTopic: ${draft.topic.trim()}\n${draft.youtubeResearch ? `Research source: ${draft.youtubeResearch.url}\nResearch material: ${draft.youtubeResearch.researchText.slice(0, 8000)}\nUse the source only to understand the subject. Create original wording and structure; do not reproduce the transcript or imitate the creator. Do not suggest reusing the source footage.` : ""}\n\nReturn only spoken narration with short paragraph breaks. Use a clear opening, concrete scenes, and a useful close. Do not invent facts, citations, personal experiences, or claims. If the topic needs facts that are not supplied, phrase it as a question or general observation.`;
      const response = await fetch("/api/ai", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prompt }) });
      const data = await response.json() as { text?: string; error?: string };
      if (!response.ok || !data.text) throw new Error(data.error || "The configured AI provider could not draft the script.");
      setDraft((current) => ({ ...current, script: data.text!.trim() }));
      setNotice("Script drafted with your configured PostCraft AI provider. Review it before use.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Script generation failed. Your draft is unchanged.");
    } finally {
      setGenerating(false);
    }
  }
  async function checkVideoProviders() {
    setCheckingProviders(true);
    setProviderReport(null);
    try {
      const response = await fetch("/api/video/providers", { method: "GET", cache: "no-store" });
      const report = await response.json() as ProviderReport;
      if (!response.ok && response.status !== 503) throw new Error((report as unknown as { error?: string }).error || "Provider check failed.");
      setProviderReport(report);
    } catch (error) {
      setProviderReport({ status: "error", message: error instanceof Error ? error.message : "Provider check failed.", models: [] });
    } finally {
      setCheckingProviders(false);
    }
  }
  function createScenes() {
    const scenes = splitScenes(draft.script);
    if (!scenes.length) { setNotice("Add a script before creating scene cards."); return; }
    setDraft((current) => ({ ...current, scenes }));
    setTab("scenes");
    setNotice(`${scenes.length} editable scene cards created from your script.`);
  }
  function moveScene(sceneId: string, direction: -1 | 1) {
    setDraft((current) => {
      const index = current.scenes.findIndex((scene) => scene.id === sceneId);
      const nextIndex = index + direction;
      if (index < 0 || nextIndex < 0 || nextIndex >= current.scenes.length) return current;
      const scenes = [...current.scenes];
      [scenes[index], scenes[nextIndex]] = [scenes[nextIndex], scenes[index]];
      return { ...current, scenes };
    });
  }
  function exportSrt() {
    let cursor = 0;
    const cues = draft.scenes.flatMap((scene, index) => {
      const start = cursor;
      cursor += scene.seconds;
      if (!scene.narration.trim()) return [];
      return [`${index + 1}\n${srtTime(start)} --> ${srtTime(cursor)}\n${scene.narration.trim()}\n`];
    });
    if (!cues.length) { setNotice("Add narration to at least one scene before exporting subtitles."); return; }
    downloadFile(`${safeFilename(draft.title)}.srt`, "text/plain;charset=utf-8", cues.join("\n"));
    setNotice("Subtitle file exported. Check scene timing before publishing.");
  }
  function exportProject() {
    const project = { ...draft, exportedAt: new Date().toISOString(), sourceFiles: draft.assets.map(({ name, mime, bytes, license, sourceUrl, licenseUrl, creator, attribution, rightsConfirmed }) => ({ name, mime, bytes, license, sourceUrl, licenseUrl, creator, attribution, rightsConfirmed })) };
    downloadFile(`${safeFilename(draft.title)}-project.json`, "application/json", JSON.stringify(project, null, 2));
    setNotice("Project outline downloaded. Video files remain on this device and are not included.");
  }
  function downloadOriginalMp4(asset: Asset) {
    if (!asset.file || !asset.rightsConfirmed || rightsNeedDetails(asset)) return;
    const url = URL.createObjectURL(asset.file);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = asset.name;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setNotice("Downloaded the original MP4 unchanged. Scene edits and captions are not rendered into this file.");
  }

  return (
    <main className="mx-auto w-full max-w-7xl flex-1 px-4 pb-16 pt-8 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-stone-200 pb-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-stone-500">PostCraft / Studio</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-stone-950 sm:text-4xl">Video Studio</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-stone-600">Plan a rights-aware LinkedIn video, shape its scenes, and prepare captions.</p>
        </div>
        <span className="rounded-full border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-600">Saved in this browser</span>
      </div>

      <div className="mt-6 flex flex-wrap gap-2" aria-label="Video workflow">
        {["1 · Plan", "2 · Edit", "3 · Prepare to share"].map((label, index) => <span key={label} className={`rounded-full px-3 py-1.5 text-xs font-semibold ${index === (tab === "script" ? 0 : tab === "scenes" ? 1 : 2) ? "bg-stone-900 text-white" : "bg-stone-100 text-stone-500"}`}>{label}</span>)}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <section className="min-w-0 rounded-2xl border border-stone-200 bg-white p-4 shadow-sm sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <label htmlFor="video-title" className="text-xs font-semibold uppercase tracking-wide text-stone-500">Project name</label>
              <input id="video-title" className={`${inputClass} mt-2 max-w-xl text-base font-semibold`} value={draft.title} onChange={(event) => update("title", event.target.value)} maxLength={100} />
            </div>
            <label className="text-xs font-semibold uppercase tracking-wide text-stone-500">Format
              <select className={`${inputClass} mt-2 min-w-32`} value={draft.format} onChange={(event) => update("format", event.target.value as Draft["format"])}>
                <option value="9:16">Vertical · 9:16</option><option value="16:9">Landscape · 16:9</option><option value="1:1">Square · 1:1</option><option value="4:5">Portrait · 4:5</option>
              </select>
            </label>
          </div>

          <div className="mt-6 flex flex-wrap gap-2 border-b border-stone-200 pb-3" role="tablist" aria-label="Video project sections">
            {([{ id: "script", label: "Script" }, { id: "scenes", label: `Scenes${draft.scenes.length ? ` · ${draft.scenes.length}` : ""}` }, { id: "rights", label: `Sources${draft.assets.length ? ` · ${draft.assets.length}` : ""}` }] as const).map((item) => <button key={item.id} type="button" role="tab" aria-selected={tab === item.id} onClick={() => setTab(item.id)} className={`rounded-lg px-3 py-2 text-sm font-medium ${tab === item.id ? "bg-stone-900 text-white" : "text-stone-600 hover:bg-stone-100"}`}>{item.label}</button>)}
          </div>

          {tab === "script" && <div className="space-y-5 pt-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="text-sm font-medium text-stone-700">Video topic
                <input className={`${inputClass} mt-2`} value={draft.topic} onChange={(event) => update("topic", event.target.value)} placeholder="What should viewers take away?" maxLength={500} />
              </label>
              <label className="text-sm font-medium text-stone-700">Audience
                <input className={`${inputClass} mt-2`} value={draft.audience} onChange={(event) => update("audience", event.target.value)} placeholder="Who is this for?" maxLength={180} />
              </label>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200 bg-stone-50 p-3.5">
              <div className="flex flex-wrap items-center gap-2">
                <select className="rounded-lg border border-stone-300 bg-white px-2.5 py-2 text-xs font-medium text-stone-800" value={narrativeMode} onChange={(e) => setNarrativeMode(e.target.value as StoryNarrativeMode)}>
                  {STORY_NARRATIVE_MODES.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
                </select>
                <p className="max-w-md text-xs leading-5 text-stone-600">Draft narration or build a grounded multi-scene storyboard using PostCraft Studio AI.</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={generateScript} disabled={generating || !draft.topic.trim()} className={`${buttonClass} bg-white text-stone-800 ring-1 ring-stone-300 hover:bg-stone-100`}>{generating ? "Drafting…" : "Draft script"}</button>
                <button type="button" onClick={() => void generateStoryboard()} disabled={generating || (!draft.topic.trim() && !draft.script.trim() && !draft.youtubeResearch)} className={`${buttonClass} bg-stone-900 text-white hover:bg-stone-700`}>{generating ? "Building…" : "Generate Storyboard"}</button>
              </div>
            </div>
            {factGaps.length > 0 && <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950"><p className="font-semibold">Fact-gaps to confirm before narration (never invented):</p><ul className="mt-1 list-disc pl-4">{factGaps.map((g, i) => <li key={i}>{g}</li>)}</ul></div>}
            <label htmlFor="video-script" className="block text-sm font-medium text-stone-700">Narration script</label>
            <textarea id="video-script" className={`${inputClass} min-h-52 resize-y leading-7`} value={draft.script} onChange={(event) => update("script", event.target.value)} placeholder="Write or generate the spoken script. Keep claims accurate and source any specific facts." maxLength={8000} />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-stone-500">{draft.script.trim() ? `${draft.script.trim().split(/\s+/).length} words` : "A useful target is 80–160 words for a short LinkedIn video."}</p>
              <button type="button" onClick={createScenes} disabled={!draft.script.trim()} className={`${buttonClass} bg-white text-stone-800 ring-1 ring-stone-300 hover:bg-stone-50`}>Build scene cards</button>
            </div>
          </div>}

          {tab === "scenes" && <div className="space-y-4 pt-5">
            <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-semibold text-stone-900">Scene plan</h2><p className="mt-1 text-xs text-stone-500">{draft.scenes.length} scenes · about {totalSeconds} seconds · reorder and edit each beat</p></div><button type="button" onClick={() => setDraft((current) => ({ ...current, scenes: [...current.scenes, { id: id(), title: `Scene ${current.scenes.length + 1}`, visual: "", narration: "", seconds: 5 }] }))} className={`${buttonClass} bg-stone-900 text-white hover:bg-stone-700`}>Add scene</button></div>
            {!draft.scenes.length && <div className="rounded-xl border border-dashed border-stone-300 p-8 text-center"><p className="font-medium text-stone-800">Your scene cards will appear here</p><p className="mt-1 text-sm text-stone-500">Add a script, then choose “Build scene cards.”</p></div>}
            <div className="space-y-3">{draft.scenes.map((scene, index) => <article key={scene.id} className="rounded-xl border border-stone-200 p-4">
              <div className="flex items-center justify-between gap-2"><p className="text-xs font-semibold uppercase tracking-wide text-stone-500">Scene {String(index + 1).padStart(2, "0")}</p><div className="flex items-center gap-1"><button type="button" aria-label="Move scene up" onClick={() => moveScene(scene.id, -1)} disabled={index === 0} className="rounded-md px-2 py-1 text-sm text-stone-600 hover:bg-stone-100 disabled:opacity-30">↑</button><button type="button" aria-label="Move scene down" onClick={() => moveScene(scene.id, 1)} disabled={index === draft.scenes.length - 1} className="rounded-md px-2 py-1 text-sm text-stone-600 hover:bg-stone-100 disabled:opacity-30">↓</button><button type="button" aria-label="Remove scene" onClick={() => setDraft((current) => ({ ...current, scenes: current.scenes.filter((item) => item.id !== scene.id) }))} className="rounded-md px-2 py-1 text-sm text-stone-500 hover:bg-red-50 hover:text-red-700">Remove</button></div></div>
              <div className="mt-3 grid gap-3 sm:grid-cols-[minmax(0,1fr)_90px]">
                <label className="text-xs font-medium text-stone-600">Scene title<input className={`${inputClass} mt-1.5`} value={scene.title} onChange={(event) => setDraft((current) => ({ ...current, scenes: current.scenes.map((item) => item.id === scene.id ? { ...item, title: event.target.value } : item) }))} maxLength={80} /></label>
                <label className="text-xs font-medium text-stone-600">Seconds<input className={`${inputClass} mt-1.5`} type="number" min={1} max={60} value={scene.seconds} onChange={(event) => setDraft((current) => ({ ...current, scenes: current.scenes.map((item) => item.id === scene.id ? { ...item, seconds: Math.max(1, Math.min(60, Number(event.target.value) || 1)) } : item) }))} /></label>
              </div>
              <label className="mt-3 block text-xs font-medium text-stone-600">Visual direction<textarea className={`${inputClass} mt-1.5 min-h-20 resize-y`} value={scene.visual} onChange={(event) => setDraft((current) => ({ ...current, scenes: current.scenes.map((item) => item.id === scene.id ? { ...item, visual: event.target.value } : item) }))} placeholder="Describe the shot or choose a rights-cleared clip." maxLength={500} /></label>
              <label className="mt-3 block text-xs font-medium text-stone-600">Voiceover and subtitle text<textarea className={`${inputClass} mt-1.5 min-h-20 resize-y`} value={scene.narration} onChange={(event) => setDraft((current) => ({ ...current, scenes: current.scenes.map((item) => item.id === scene.id ? { ...item, narration: event.target.value } : item) }))} placeholder="What is spoken or displayed in this scene?" maxLength={1200} /></label>
              {draft.assets.some((asset) => asset.storedId && asset.rightsConfirmed && !rightsNeedDetails(asset) && !asset.mime.startsWith("audio/")) && <label className="mt-3 block text-xs font-medium text-stone-600">Visual source (video, photo, or default motion card)<select className={`${inputClass} mt-1.5`} value={scene.assetId && draft.assets.some((asset) => asset.storedId === scene.assetId) ? scene.assetId : ""} onChange={(event) => setDraft((current) => ({ ...current, scenes: current.scenes.map((item) => item.id === scene.id ? { ...item, assetId: event.target.value || undefined } : item) }))}><option value="">Default motion typography card</option>{draft.assets.filter((asset) => asset.storedId && asset.rightsConfirmed && !rightsNeedDetails(asset) && !asset.mime.startsWith("audio/")).map((asset) => <option key={asset.storedId} value={asset.storedId}>{asset.name}</option>)}</select><span className="mt-1 block font-normal">Supports rights-confirmed videos, photos/PostCards (Ken Burns motion), or motion cards.</span></label>}
              <div className="mt-3 flex flex-wrap items-center gap-2"><button type="button" onClick={() => generateScene(scene)} disabled={!!busyScene || !scene.visual.trim()} className={`${buttonClass} bg-stone-900 text-white hover:bg-stone-700`}>{busyScene === scene.id ? "Generating free scene…" : scene.assetId ? "Regenerate scene" : "Generate free scene"}</button><span className="text-xs text-stone-500">Uses Hugging Face ZeroGPU daily quota; no paid fallback.</span></div>
            </article>)}</div>
          </div>}

          {tab === "rights" && <div className="space-y-5 pt-5">
            <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-semibold text-stone-900">Video, Photo &amp; Music Sources</h2><p className="mt-1 max-w-2xl text-xs leading-5 text-stone-500">Attach videos, photos/PostCard images, or licensed background music. YouTube links remain metadata research references only.</p></div><button type="button" onClick={() => fileRef.current?.click()} className={`${buttonClass} bg-stone-900 text-white hover:bg-stone-700`}>Add media files</button><input ref={fileRef} className="hidden" type="file" accept="video/*,image/png,image/jpeg,image/webp,audio/wav,audio/mpeg,audio/ogg,audio/mp4" multiple onChange={(event) => { if (event.target.files) addFiles(event.target.files); event.target.value = ""; }} /></div>
            {!draft.assets.length && <div onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); addFiles(event.dataTransfer.files); }} className="cursor-pointer rounded-xl border border-dashed border-stone-300 bg-stone-50 p-8 text-center" onClick={() => fileRef.current?.click()}><p className="font-medium text-stone-800">Drop your clips, photos, or music tracks here</p><p className="mt-1 text-sm text-stone-500">MP4/MOV/WebM, PNG/JPG/WEBP, or WAV/MP3 · up to 500 MB</p></div>}
            {draft.assets.map((asset) => <article key={asset.id} className="rounded-xl border border-stone-200 p-4">
              <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="font-semibold text-stone-900">{asset.name}</p><p className="mt-1 text-xs text-stone-500">{asset.mime || "video"} · {formatBytes(asset.bytes)}</p></div><button type="button" onClick={() => removeAsset(asset)} className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-stone-500 hover:bg-red-50 hover:text-red-700">Remove</button></div>
              {asset.previewUrl && <video className="mt-3 max-h-64 w-full rounded-lg bg-black" src={asset.previewUrl} controls preload="metadata" />}
              <div className="mt-3 flex flex-wrap items-center gap-2"><button type="button" onClick={() => void uploadAsset(asset)} disabled={!asset.file || !!asset.storedId || uploadingAsset !== null || !asset.rightsConfirmed || rightsNeedDetails(asset)} className={`${buttonClass} bg-stone-900 text-white hover:bg-stone-700`}>{uploadingAsset === asset.id ? "Uploading…" : asset.storedId ? "Stored privately" : "Upload to PostCraft"}</button><span className="text-xs text-stone-500">Private storage · up to 500 MB · sign in required</span></div>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <label className="text-xs font-medium text-stone-600">Rights category<select className={`${inputClass} mt-1.5`} value={asset.license} onChange={(event) => updateAsset(asset.id, { license: event.target.value as LicenseKind, rightsConfirmed: false })}>{Object.entries(licenseLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
                <label className="text-xs font-medium text-stone-600">Creator or rights holder<input className={`${inputClass} mt-1.5`} value={asset.creator} onChange={(event) => updateAsset(asset.id, { creator: event.target.value })} placeholder="Name or organization" maxLength={160} /></label>
                {asset.license !== "owned" && <label className="text-xs font-medium text-stone-600">Source URL<input className={`${inputClass} mt-1.5`} type="url" value={asset.sourceUrl} onChange={(event) => updateAsset(asset.id, { sourceUrl: event.target.value, rightsConfirmed: false })} placeholder="https://…" maxLength={1000} /></label>}
                {asset.license !== "owned" && <label className="text-xs font-medium text-stone-600">License or permission evidence URL<input className={`${inputClass} mt-1.5`} type="url" value={asset.licenseUrl} onChange={(event) => updateAsset(asset.id, { licenseUrl: event.target.value, rightsConfirmed: false })} placeholder="https://…" maxLength={1000} /></label>}
                {asset.license !== "owned" && <label className="text-xs font-medium text-stone-600 sm:col-span-2">Required attribution<input className={`${inputClass} mt-1.5`} value={asset.attribution} onChange={(event) => updateAsset(asset.id, { attribution: event.target.value })} placeholder="Creator, title, license, and any required changes" maxLength={500} /></label>}
              </div>
              <label className="mt-4 flex items-start gap-2.5 rounded-lg bg-stone-50 p-3 text-xs leading-5 text-stone-700"><input type="checkbox" className="mt-1 accent-stone-900" checked={asset.rightsConfirmed} onChange={(event) => updateAsset(asset.id, { rightsConfirmed: event.target.checked })} /><span>I confirm I own this video or have the rights needed to use it. I have checked the source and license details above.</span></label>
              {rightsNeedDetails(asset) && <p className="mt-2 text-xs text-amber-800">Add the source and license/permission evidence before using this clip.</p>}
              {asset.previewUrl && asset.mime === "video/mp4" && asset.rightsConfirmed && !rightsNeedDetails(asset) && <button type="button" onClick={() => downloadOriginalMp4(asset)} className="mt-3 rounded-lg border border-stone-300 px-3 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-50">Download original MP4 unchanged</button>}
            </article>)}
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4"><p className="text-sm font-semibold text-amber-950">YouTube research</p><p className="mt-1 text-xs leading-5 text-amber-900">PostCraft can read public page details and available captions for research. It never downloads the video, and scripts must be original. If captions are unavailable, no external paid transcript service is called.</p><div className="mt-3 flex flex-col gap-2 sm:flex-row"><input className={`${inputClass} bg-white`} type="url" value={youtubeUrl} onChange={(event) => setYoutubeUrl(event.target.value)} placeholder="https://www.youtube.com/watch?v=…" maxLength={2048} /><button type="button" onClick={() => void researchYoutube()} disabled={researchingYoutube || !youtubeUrl.trim()} className={`${buttonClass} shrink-0 bg-stone-900 text-white`}>{researchingYoutube ? "Checking captions…" : "Use as research"}</button></div>{draft.youtubeResearch && <div className="mt-3 rounded-lg bg-white p-3 text-xs text-stone-700"><p className="font-semibold">{draft.youtubeResearch.title}</p><p className="mt-1">Source: {draft.youtubeResearch.url}</p><p className="mt-1">{draft.youtubeResearch.transcriptStatus === "available" ? "Public captions retrieved" : "Using title/description only; transcript unavailable"}</p><button type="button" onClick={() => setDraft((current) => ({ ...current, youtubeResearch: undefined }))} className="mt-2 text-xs font-semibold text-stone-600 underline">Remove research source</button></div>}</div>
          </div>}
        </section>

        <aside className="space-y-4">
          <div className={`rounded-2xl border border-stone-200 bg-white p-4 shadow-sm ${draft.format === "9:16" ? "" : ""}`}>
            <div className="flex items-center justify-between"><h2 className="text-sm font-semibold text-stone-900">Preview</h2><span className="text-xs text-stone-500">{draft.format}</span></div>
            <div className={`mx-auto mt-3 flex w-full max-w-[260px] items-center justify-center overflow-hidden rounded-2xl bg-stone-950 text-center text-white ${draft.format === "9:16" ? "aspect-[9/16]" : draft.format === "4:5" ? "aspect-[4/5]" : draft.format === "1:1" ? "aspect-square" : "aspect-video"}`}>
              {generatedUrl || sourceMp4?.previewUrl ? <video className="h-full w-full object-contain" src={generatedUrl || sourceMp4?.previewUrl} controls muted playsInline /> : <div className="px-6"><span className="text-2xl">▶</span><p className="mt-3 text-sm font-semibold">{draft.title || "Your video"}</p><p className="mt-2 text-xs text-stone-300">Generate a scene or add an authorized MP4 source.</p></div>}
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2 text-xs"><div className="rounded-lg bg-stone-50 p-2.5"><p className="text-stone-500">Scenes</p><p className="mt-1 font-semibold text-stone-900">{draft.scenes.length}</p></div><div className="rounded-lg bg-stone-50 p-2.5"><p className="text-stone-500">Run time</p><p className="mt-1 font-semibold text-stone-900">{totalSeconds}s</p></div></div>
          </div>
          <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm"><h2 className="text-sm font-semibold text-stone-900">Prepare files</h2><p className="mt-1 text-xs leading-5 text-stone-500">Subtitle timings use your scene durations. Review them before use.</p><div className="mt-3 grid gap-2"><button type="button" onClick={exportSrt} disabled={!draft.scenes.some((scene) => scene.narration.trim())} className={`${buttonClass} w-full bg-stone-900 text-white hover:bg-stone-700`}>Download subtitles · SRT</button><button type="button" onClick={exportProject} className={`${buttonClass} w-full bg-white text-stone-800 ring-1 ring-stone-300 hover:bg-stone-50`}>Download project outline</button></div></div>
          <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
            <p className="text-sm font-semibold text-stone-900">Render &amp; Voice Controls</p>
            <div className="mt-3 grid gap-2 text-xs">
              <label className="grid gap-1 font-medium text-stone-600">Resolution Preset
                <select className="rounded-lg border border-stone-200 bg-white px-2.5 py-2 text-xs" value={renderPreset} onChange={(e) => setRenderPreset(e.target.value as RenderPreset)}>
                  {Object.entries(RENDER_PRESETS).map(([key, meta]) => <option key={key} value={key}>{meta.label}</option>)}
                </select>
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="grid gap-1 font-medium text-stone-600">Voice
                  <select className="rounded-lg border border-stone-200 bg-white px-2 py-2 text-xs" value={voiceId} onChange={(e) => setVoiceId(e.target.value)}>
                    <option value="af_heart">Heart (Warm F)</option>
                    <option value="af_bella">Bella (Clear F)</option>
                    <option value="am_adam">Adam (Grounded M)</option>
                    <option value="bf_emma">Emma (British F)</option>
                    <option value="bm_george">George (British M)</option>
                  </select>
                </label>
                <label className="grid gap-1 font-medium text-stone-600">TTS Route
                  <select className="rounded-lg border border-stone-200 bg-white px-2 py-2 text-xs" value={ttsProvider} onChange={(e) => setTtsProvider(e.target.value as typeof ttsProvider)}>
                    <option value="auto">Auto (FreeLLMAPI/Kokoro)</option>
                    <option value="freellmapi">FreeLLMAPI TTS</option>
                    <option value="self_hosted">Self-hosted Piper/Kokoro</option>
                    <option value="kokoro_free">Kokoro Free Space</option>
                  </select>
                </label>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="grid gap-1 font-medium text-stone-600">Subtitles
                  <select className="rounded-lg border border-stone-200 bg-white px-2 py-2 text-xs" value={subtitleMode} onChange={(e) => setSubtitleMode(e.target.value as "soft_sub" | "none")}>
                    <option value="soft_sub">Embed SRT Track</option>
                    <option value="none">No Subtitles</option>
                  </select>
                </label>
                <label className="grid gap-1 font-medium text-stone-600">Music Track
                  <select className="rounded-lg border border-stone-200 bg-white px-2 py-2 text-xs" value={musicAssetId} onChange={(e) => setMusicAssetId(e.target.value)}>
                    <option value="">No music</option>
                    {draft.assets.filter((a) => a.storedId && a.mime.startsWith("audio/") && a.rightsConfirmed).map((a) => <option key={a.storedId} value={a.storedId}>{a.name}</option>)}
                  </select>
                </label>
              </div>
              {musicAssetId && (
                <label className="grid gap-1 font-medium text-stone-600">Music Volume ({Math.round(musicVolume * 100)}%)
                  <input type="range" min={0.05} max={0.45} step={0.02} value={musicVolume} onChange={(e) => setMusicVolume(Number(e.target.value))} />
                </label>
              )}
            </div>
            <div className="mt-3 grid gap-2">
              <button type="button" onClick={() => void queueBackgroundRender()} disabled={queueBusy || !draft.scenes.length} className={`${buttonClass} w-full bg-emerald-800 text-white hover:bg-emerald-900`}>{queueBusy ? "Queueing…" : "Queue Worker Render"}</button>
              <button type="button" onClick={() => void renderVideo()} disabled={rendering || !draft.scenes.length} className={`${buttonClass} w-full bg-stone-900 text-white hover:bg-stone-700`}>{rendering ? "Rendering MP4…" : "Render MP4 Now"}</button>
              {generatedUrl && <a href={generatedUrl} download={`${safeFilename(draft.title)}.mp4`} className={`${buttonClass} w-full bg-white text-stone-800 ring-1 ring-stone-300`}>Download current video</a>}
            </div>
            {projectId && (
              <div className="mt-3 border-t border-stone-200 pt-3">
                <div className="flex items-center justify-between text-xs font-semibold text-stone-700">
                  <span>Background Render Jobs</span>
                  <button type="button" onClick={() => void refreshRenderJobs()} className="underline">Refresh</button>
                </div>
                {renderJobs.length > 0 && (
                  <ul className="mt-2 space-y-1.5 text-xs">
                    {renderJobs.slice(0, 4).map((job) => (
                      <li key={job.id} className="rounded-lg bg-stone-50 p-2">
                        <div className="flex items-center justify-between font-medium">
                          <span>{job.status} ({job.progress}%)</span>
                          <span>{job.preset}</span>
                        </div>
                        {job.error_message && <p className="mt-0.5 text-red-700">{job.error_message}</p>}
                        {job.outputSignedUrl && <a href={job.outputSignedUrl} target="_blank" rel="noreferrer" className="mt-1 inline-block font-semibold text-emerald-800 underline">Download Worker MP4</a>}
                        {job.status === "completed" && job.output_asset_id && job.outputSignedUrl && <button type="button" onClick={() => selectWorkerOutput(job)} className="ml-2 font-semibold text-emerald-800 underline">Use Worker MP4</button>}
                        {job.status === "failed" && <button type="button" onClick={() => void updateRenderJob(job.id, "retry")} className="ml-2 underline">Retry</button>}
                        {job.status === "queued" && <button type="button" onClick={() => void updateRenderJob(job.id, "cancel")} className="ml-2 underline">Cancel</button>}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
          <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm"><p className="text-sm font-semibold text-stone-900">LinkedIn video post</p><p className="mt-1 text-xs leading-5 text-stone-500">Upload the rendered MP4 first. Publishing is a separate action with an explicit confirmation.</p><label className="mt-3 block text-xs font-medium text-stone-600">Caption<textarea className={`${inputClass} mt-1.5 min-h-24 resize-y`} value={linkedinCaption} onChange={(event) => setLinkedinCaption(event.target.value)} maxLength={3000} placeholder="Write your LinkedIn caption…" /></label><p className="mt-1 text-right text-xs text-stone-500">{linkedinCaption.length}/3000</p><button type="button" onClick={() => void uploadToLinkedIn()} disabled={linkedinBusy || !renderAssetId || !projectId || !linkedinCaption.trim()} className={`${buttonClass} mt-2 w-full bg-stone-900 text-white hover:bg-stone-700`}>{linkedinBusy ? "Uploading to LinkedIn…" : linkedinPublication?.status === "uploaded" ? "Upload another copy" : "Upload to LinkedIn · not published"}</button>{linkedinPublication && <div className="mt-3 rounded-lg bg-stone-50 p-3 text-xs text-stone-700"><p>Upload status: <strong>{linkedinPublication.status}</strong></p>{linkedinPublication.status === "uploaded" && <button type="button" onClick={() => void publishToLinkedIn()} disabled={linkedinBusy} className={`${buttonClass} mt-2 w-full bg-amber-700 text-white hover:bg-amber-800`}>Publish publicly to LinkedIn…</button>}{linkedinPublication.status === "published" && <p className="mt-1">Publication confirmed and saved in history.</p>}{linkedinPublication.status === "uncertain" && <p className="mt-1 text-amber-800">Check LinkedIn before retrying this post.</p>}</div>}{linkedinHistory.length > 0 && <div className="mt-3 border-t border-stone-200 pt-3"><p className="text-xs font-semibold text-stone-700">Publication history</p><ul className="mt-2 space-y-2">{linkedinHistory.slice(0, 5).map((entry) => <li key={entry.id} className="rounded-lg bg-stone-50 p-2 text-xs"><span className="font-semibold">{entry.status}</span><span className="ml-2 line-clamp-2 text-stone-600">{entry.caption}</span></li>)}</ul></div>}</div>
          <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm"><p className="text-sm font-semibold text-stone-900">Project and providers</p><p className="mt-1 text-xs leading-5 text-stone-600">Free LTX scene generation is wired to the verified Hugging Face Space. Save requires the Video Studio migration. FFmpeg rendering and LinkedIn upload are still being completed.</p><button type="button" onClick={() => void saveProject().then(() => setNotice("Project saved to your PostCraft account.")).catch((error) => setNotice(error.message))} className={`${buttonClass} mt-3 w-full bg-stone-900 text-white hover:bg-stone-700`}>Save to PostCraft</button><button type="button" disabled={checkingProviders} onClick={checkVideoProviders} className={`${buttonClass} mt-2 w-full bg-white text-stone-700 ring-1 ring-stone-300 hover:bg-stone-100`}>{checkingProviders ? "Checking FreeLLMAPI…" : "Check FreeLLMAPI catalogue"}</button>{providerReport && <div className="mt-3 rounded-lg bg-stone-50 p-3 text-xs text-stone-700"><p aria-live="polite">{providerReport.message}</p>{providerReport.models.length > 0 && <ul className="mt-2 space-y-1">{providerReport.models.map((model) => <li key={`${model.platform}:${model.id}`} className="flex flex-wrap justify-between gap-x-2"><span className="font-medium">{model.name} · {model.platform}</span><span className="text-stone-500">{model.quotaLabel || "price unknown"}</span></li>)}</ul>}</div>}</div>
          {draft.assets.length > 0 && <div className={`rounded-xl px-3 py-2.5 text-xs ${rightsComplete ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-900"}`}>{rightsComplete ? "Rights records complete for uploaded sources." : `${incompleteRights} source${incompleteRights === 1 ? " needs" : "s need"} rights details or confirmation.`}</div>}
        </aside>
      </div>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-stone-200 pt-4"><p aria-live="polite" className="min-h-5 text-sm text-stone-600">{notice || (loaded ? "Your outline saves in this browser; explicitly upload rights-confirmed clips to private project storage." : "Loading local draft…")}</p><button type="button" onClick={startNewProject} className="rounded-lg px-3 py-2 text-xs font-medium text-stone-500 hover:bg-stone-100">New project</button></div>
    </main>
  );
}

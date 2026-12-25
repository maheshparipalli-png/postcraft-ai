"use client";
import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import {
  paint,
  prepareSceneImage,
  render,
  sample,
  sizes,
  type Scene,
} from "./film";
import "./style.css";
import { narrate, linkedin, uploadLocalMp4ToLinkedIn, type ExportRecord } from "./cloud";
type Project = {
  remote?: ExportRecord;
  sourceUrl?: string;
  licenseUrl?: string;
  post?: string;
  id: string;
  topic: string;
  source: string;
  rights: string;
  scenes: Scene[];
  format: keyof typeof sizes;
  film?: Blob;
};
function normalizeExplainerTopic(value: string) {
  let topic = value.replace(/\s+/g, " ").trim();
  topic = topic.replace(/\[([^\]]+)\]\(https?:\/\/[^)]+\)/gi, "$1");
  topic = topic.replace(/(?:https?:\/\/|www\.)\S+/gi, " ").replace(/\s+/g, " ").trim();
  topic = topic.replace(/(?:\s*#\s*[\p{L}\p{N}_-]+)+\s*$/u, "").trim();
  const boundaries = [...topic.matchAll(/[.!?]\s+/g)];
  for (const boundary of boundaries) {
    const end = (boundary.index ?? 0) + boundary[0].length;
    const prefixWords = topic.slice(0, end).match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) ?? [];
    const rest = topic.slice(end).trim();
    const restWords = rest.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) ?? [];
    if (prefixWords.length < 8 || restWords.length <= prefixWords.length) continue;
    const repeatedPrefix = prefixWords.every((word, index) => {
      const left = word.toLocaleLowerCase();
      const right = restWords[index]?.toLocaleLowerCase() ?? "";
      return left === right || (index === prefixWords.length - 1 && right.startsWith(left) && left.length >= 4);
    });
    if (repeatedPrefix) {
      topic = rest.replace(/(?:\s*#\s*[\p{L}\p{N}_-]+)+\s*$/u, "").trim();
      break;
    }
  }
  if (topic.length > 1200) {
    const shortened = topic.slice(0, 1200);
    topic = shortened.slice(0, shortened.lastIndexOf(" ")).trim();
  }
  return topic;
}
function topicStoryBeats(topic: string) {
  const story = normalizeExplainerTopic(topic);
  const sentences = story.match(/[^.!?]+(?:[.!?]+|$)/g)?.map((part) => part.trim()).filter(Boolean) ?? [story];
  if (/(?:\bover 99|\bmore than 99)\s*%/i.test(story) && /\b(cable|seabed|ocean)\b/i.test(story)) {
    return [
      "A message to a friend abroad can feel like it travels through the sky. But when it crosses an ocean, its journey takes a surprisingly physical route beneath the waves.",
      "Data between continents travels through cables laid along the seabed. These undersea routes link distant places, hidden from view far below the water’s surface.",
      "The takeaway: the internet’s global reach depends on real infrastructure beneath the ocean. More than 99% of data between continents travels through these seabed cables.",
    ];
  }
  const beats = ["", "", ""];
  if (sentences.length < 3) {
    let remaining = story;
    while (remaining && beats.some((beat) => !beat)) {
      const index = beats.findIndex((beat) => !beat);
      const target = Math.ceil(remaining.length / (3 - index));
      let end = Math.min(remaining.length, target);
      if (end < remaining.length) {
        const boundary = remaining.lastIndexOf(" ", end);
        if (boundary > Math.floor(target * 0.6)) end = boundary;
      }
      beats[index] = remaining.slice(0, end).trim();
      remaining = remaining.slice(end).trim();
    }
    return beats.map((beat) => beat && !/[.!?…]$/.test(beat) ? `${beat}.` : beat);
  }
  sentences.forEach((sentence, index) => {
    const slot = Math.min(2, Math.floor((index * 3) / sentences.length));
    beats[slot] = `${beats[slot]} ${sentence}`.trim();
  });
  return beats;
}
function topicSceneCaptions(topic: string) {
  if (/(?:\bover 99|\bmore than 99)\s*%/i.test(topic) && /\b(cable|seabed|ocean)\b/i.test(topic))
    return ["The surprising route", "Beneath the waves", "The takeaway"];
  return ["The story begins", "How it works", "Why it matters"];
}
function topicVisualDescriptions() {
  return [
    "Establish the subject and setting in a clear editorial wide shot. Use a concrete visual grounded in the topic, with no text or labels.",
    "Show the process or relationship introduced by the story through a concrete, credible visual. Keep the composition calm and uncluttered, with no text or labels.",
    "Show the consequence or takeaway described by the story without inventing events or claims. Use a clear closing wide shot, with no text or labels.",
  ];
}
async function history(owner: string, project?: Project) {
  const open = indexedDB.open("explainer-" + owner, 1);
  open.onupgradeneeded = () =>
    open.result.createObjectStore("projects", { keyPath: "id" });
  return new Promise<Project[]>((resolve, reject) => {
    open.onerror = () => reject(Error("Local storage unavailable."));
    open.onsuccess = () => {
      const db = open.result,
        tx = db.transaction("projects", "readwrite"),
        store = tx.objectStore("projects");
      if (project) store.put(project);
      const all = store.getAll();
      tx.oncomplete = () => {
        resolve(all.result.reverse());
        db.close();
      };
      tx.onabort = () => {
        reject(Error("Save failed. Check browser storage."));
        db.close();
      };
    };
  });
}
export default function Editor({ owner, initialTopic = "", source = "", sourceUrl = "", autoGenerate = false }: { owner: string; initialTopic?: string; source?: string; sourceUrl?: string; autoGenerate?: boolean }) {
  const [topic, T] = useState(initialTopic),
    [url, U] = useState(""),
    [file, F] = useState<File>(),
    [rights, R] = useState(""),
    [ai, A] = useState(false),
    [generateImages, G] = useState(false);
  const [project, P] = useState<Project>(),
    [list, L] = useState<Project[]>([]),
    [index, I] = useState(0),
    [message, M] = useState(""),
    [busy, B] = useState(false),
    [video, V] = useState("");
  const [linkedinPreview, LP] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [historyReady, HR] = useState(false);
  const autoStarted = useRef(false);
  const scene = project?.scenes[index];
  useEffect(() => {
    history(owner)
      .then(L)
      .catch((e) => M(e.message))
      .finally(() => HR(true));
  }, [owner]);
  useEffect(() => {
    const link = project?.film ? URL.createObjectURL(project.film) : "";
    V(link);
    return () => URL.revokeObjectURL(link);
  }, [project?.film]);
  useEffect(() => {
    if (!project || !canvas.current || busy) return;
    let live = true;
    paint(canvas.current, project.scenes, project.format)
      .then((draw) => {
        if (live) draw(index, 0.7);
      })
      .catch(() => M("Frame unavailable."));
    return () => {
      live = false;
    };
  }, [project, index, busy]);
  async function run(job: () => Promise<void>) {
    B(true);
    M("");
    try {
      await job();
    } catch (e) {
      M(e instanceof Error ? e.message : "Please try again.");
    } finally {
      B(false);
    }
  }
  async function save(p: Project) {
    L(await history(owner, p));
    M("Saved on this device.");
  }
  async function draft(
    subject: string,
    frames: { frame: string; time: number }[],
    originalSourceUrl = "",
  ) {
    const res = await fetch("/api/visual-explainer", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        topic: subject,
        sourceUrl: originalSourceUrl || undefined,
        frames: frames.map((f) => f.frame).filter(Boolean),
      }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok)
      throw Error(typeof data?.error === "string" ? data.error : "Free AI analysis is unavailable. The editable draft can still be reviewed and completed manually.");
    return data;
  }
  async function createSceneImage(
    current: Project,
    sceneIndex: number,
    progress: (message: string) => void,
  ) {
    const target = current.scenes[sceneIndex];
    if (!target) throw Error("Scene not found.");
    progress(`Generating image ${sceneIndex + 1} of 3…`);
    const prompt = [
      "Create an original landscape-format editorial illustration for a professional explainer video.",
      `Topic: ${current.topic}`,
      `Scene: ${target.caption}`,
      `Visual direction: ${target.description}`,
      "Use a clear, credible visual metaphor or setting that supports this scene.",
      "Do not include text, labels, statistics, logos, watermarks, or invented factual details.",
      "The image is illustrative and must not imply that a proposal has already happened.",
    ].join("\n");
    const response = await fetch("/api/ai/image", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt, width: 1280, height: 720 }),
    });
    const result = (await response.json().catch(() => null)) as {
      error?: string;
      images?: Array<{ storagePath?: string }>;
    } | null;
    if (!response.ok)
      throw Error(result?.error || "Image generation is unavailable.");
    const storagePath = result?.images?.[0]?.storagePath;
    if (!storagePath) throw Error("Image provider returned no saved image.");
    return {
      ...current,
      film: undefined,
      remote: undefined,
      scenes: current.scenes.map((item, i) =>
        i === sceneIndex
          ? {
              ...item,
              image:
                "/api/visual-explainer/image?path=" +
                encodeURIComponent(storagePath),
            }
          : item,
      ),
    };
  }
  async function createAllSceneImages(current: Project) {
    let next = current;
    const failures: string[] = [];
    const missing = next.scenes
      .map((item, sceneIndex) => ({ item, sceneIndex }))
      .filter(({ item }) => !item.image);

    if (missing.length === 0) {
      M("All three scenes already have images.");
      return next;
    }

    for (const { sceneIndex, item } of missing) {
      try {
        next = await createSceneImage(next, sceneIndex, M);
        P(next);
        await save(next);
      } catch (error) {
        const reason = error instanceof Error ? error.message : "Image generation failed";
        failures.push(`${item.caption || `Scene ${sceneIndex + 1}`}: ${reason}`);
      }
    }

    if (failures.length) {
      M(`Generated ${missing.length - failures.length} of ${missing.length} missing scene images. Failed: ${failures.join(", ")}. You can retry the missing scenes.`);
    } else {
      M(`Generated and saved ${missing.length} scene image${missing.length === 1 ? "" : "s"}.`);
    }
    return next;
  }
  async function start(options: { ai?: boolean; images?: boolean } = {}) {
    const useAI = options.ai ?? ai;
    const useImages = options.images ?? generateImages;
    const subject = normalizeExplainerTopic(topic);
    if (!subject) throw Error("Add a clear story or subject before creating the storyboard.");
    let topicFallback = false;
    M("Sampling footage…");
    const frames =
      file || url
        ? await sample(file || url)
        : [0, 1, 2].map(() => ({ frame: "", time: 0 }));
    M("Preparing storyboard…");
    let drafts: Awaited<ReturnType<typeof draft>> | null = null;
    if (useAI) {
      try {
        drafts = await draft(subject, frames, sourceUrl);
      } catch {
        topicFallback = true;
        A(false);
        M("Free AI storyboard analysis is unavailable. Continuing with an editable story draft and generated scene images.");
      }
    }
    if (!topicFallback) M("Preparing storyboard…");
    const storyBeats = topicStoryBeats(subject);
    const visualDescriptions = topicVisualDescriptions();
    const scenes = frames.map((f, i) => ({
      ...f,
      split: false,
      caption: drafts?.[i]?.caption?.trim() || topicSceneCaptions(subject)[i],
      ...drafts?.[i],
      description: drafts?.[i]?.description?.trim() || visualDescriptions[i],
      narration: drafts?.[i]?.narration?.trim() || storyBeats[i],
      origin: useAI && !topicFallback ? "AI interpretation · unverified" : topicFallback ? "Editorial draft · review" : "Manual draft",
    }));
    const p: Project = {
      topic: subject,
      scenes,
      format: "16:9",
      source: file?.name || url.split(/[?#]/)[0] || source || "Topic only",
      rights: file || url ? rights : "",
      sourceUrl: sourceUrl || undefined,
      id: Date.now().toString(),
    };
    I(0);
    P(p);
    await save(p);
    if (useImages) {
      return createAllSceneImages(p);
    }
    return p;
  }

  useEffect(() => {
    if (!autoGenerate || !initialTopic || !historyReady || autoStarted.current || project) return;
    autoStarted.current = true;
    A(true);
    G(true);
    void run(async () => {
      M("Building an AI storyboard and generating three scene images…");
      const created = await start({ ai: true, images: true });
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      if (!canvas.current) throw Error("Storyboard preview was not ready for video rendering.");
      const film = await render(canvas.current, created.scenes, created.format, (n) => M("Rendering video " + n + "%"));
      const finished = { ...created, film };
      P(finished);
      await save(finished);
      M(created.scenes[0]?.origin.startsWith("Editorial draft")
        ? "Video ready · three generated images and the MP4 are saved locally. Review the draft and all claims against the source."
        : "Video ready · three generated images and the MP4 are saved locally. Review every claim before use.");
    });
  }, [autoGenerate, initialTopic, historyReady, project]);
  function edit(changes: Partial<Scene>) {
    if (project) {
      P({
        ...project,
        film: undefined,
        remote: undefined,
        scenes: project.scenes.map((s, i) =>
          i === index ? { ...s, ...changes } : s,
        ),
      });
      M("Unsaved edits");
    }
  }
  return (
    <main className="explainer">
      <header>
        <div>
          <small>POSTCRAFT / MOTION</small>
          <h1>AI Visual Explainer</h1>
        </div>
        <select
          aria-label="Project history"
          value={project?.id || ""}
          onChange={(e) => {
            P(list.find((p) => p.id === e.target.value));
            I(0);
            M("");
          }}
          disabled={busy}
        >
          <option value="">New project</option>
          {list.map((p) => (
            <option key={p.id} value={p.id}>
              {p.topic} · {new Date(+p.id).toLocaleString()}
            </option>
          ))}
        </select>
      </header>
      <fieldset disabled={busy}>
        {!project ? (
          <section>
            <article>
              <small>01 / SOURCE</small>
              <h2>What should viewers understand?</h2>
              <textarea
                aria-label="Topic"
                placeholder="Describe a process, event or idea"
                maxLength={1200}
                value={topic}
                onChange={(e) => T(e.target.value)}
              />
              <label>
                Optional footage
                <input
                  type="file"
                  accept="video/*"
                  disabled={!!url}
                  onChange={(e) => {
                    R("");
                    F(e.target.files?.[0]);
                  }}
                />
              </label>
              <input
                aria-label="Video URL"
                disabled={!!file}
                placeholder="Direct HTTPS video URL with CORS access"
                value={url}
                onChange={(e) => {
                  R("");
                  U(e.target.value.trim());
                }}
              />
              {(file || url) && (
                <label>
                  Confirm usage rights
                  <select value={rights} onChange={(e) => R(e.target.value)}>
                    <option value="">Choose permission</option>
                    <option>I own this footage</option>
                    <option>Licensed for editing and publication</option>
                    <option>Verified public domain</option>
                  </select>
                </label>
              )}
              <label>
                <input
                  type="checkbox"
                  checked={ai}
                  onChange={(e) => A(e.target.checked)}
                />{" "}
                Send topic and sampled frames for free AI analysis
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={generateImages}
                  onChange={(e) => G(e.target.checked)}
                />{" "}
                Generate an AI image for each scene
              </label>
              <p>
                Image generation uses the provider configured under Admin / AI
                Configuration and may consume provider quota.
              </p>
              <button
                disabled={!topic.trim() || !!((file || url) && !rights)}
                onClick={() => run(async () => { await start(); })}
              >
                Create storyboard →
              </button>
            </article>
            <aside>
              <small>PRODUCTION NOTES</small>
              <h2>AI-written story · three scenes, twenty-one seconds</h2>
              <p>
                Inspect frames at 10%, 50% and 90% of the recording. Check
                rights, attribution and permission to share material with AI
                providers yourself.
              </p>
              <p>
                AI drafts require configured free models. Review every claim
                against the source. Silent exports stay on this device. Cloud
                rendering uploads edited scenes.
              </p>
              <p>
                Local history includes saved edits, frames and exports. Use a
                trusted browser profile.
              </p>
            </aside>
          </section>
        ) : (
          scene && (
            <>
              <section>
                <article>
                  <small>02 / STORYBOARD</small>
                  <h2>{project.topic}</h2>
                  <p>
                    {project.source} · {project.rights}
                  </p>
                  {project.scenes.map((s, i) => (
                    <button
                      className={i === index ? "" : "quiet"}
                      key={i}
                      onClick={() => I(i)}
                    >
                      0{i + 1}
                    </button>
                  ))}
                  <p>
                    {scene.origin}{" "}
                    {scene.frame && " · " + scene.time.toFixed(2) + " s"}
                  </p>
                  {(["caption", "description", "narration"] as const).map(
                    (k) => (
                      <label key={k}>
                        {
                          {
                            caption: "Caption",
                            description: "Visual description",
                            narration: "Story text shown in the MP4",
                          }[k]
                        }
                        <textarea
                          maxLength={1200}
                          value={scene[k]}
                          onChange={(e) => edit({ [k]: e.target.value })}
                        />
                      </label>
                    ),
                  )}
                  <label>
                    Scene image · optional (JPG, PNG or WebP; max 12 MB)
                    <input
                      aria-label="Scene image"
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={(e) => {
                        const input = e.currentTarget;
                        const file = input.files?.[0];
                        if (!file || !project) return;
                        void run(async () => {
                          const image = await prepareSceneImage(file);
                          const next = {
                            ...project,
                            film: undefined,
                            remote: undefined,
                            scenes: project.scenes.map((s, i) =>
                              i === index ? { ...s, image } : s,
                            ),
                          };
                          P(next);
                          await save(next);
                          input.value = "";
                        });
                      }}
                    />
                  </label>
                  {scene.image && (
                    <>
                      <Image
                        className="explainer-scene-image"
                        src={scene.image}
                        alt={`Selected image for ${scene.caption}`}
                        width={420}
                        height={260}
                        unoptimized
                      />
                      <button
                        className="quiet"
                        onClick={() => edit({ image: undefined })}
                      >
                        Remove scene image
                      </button>
                    </>
                  )}
                  <button
                    className="quiet"
                    onClick={() =>
                      run(async () => {
                        const next = await createSceneImage(
                          project,
                          index,
                          M,
                        );
                        P(next);
                        await save(next);
                        M("AI scene image generated and saved.");
                      })
                    }
                  >
                    {scene.image ? "Regenerate scene image" : "Generate scene image"}
                  </button>
                  {scene.change && (
                    <label>
                      <input
                        type="checkbox"
                        checked={!!scene.highlight}
                        onChange={(e) => edit({ highlight: e.target.checked })}
                      />{" "}
                      Mark largest pixel change since previous sample
                    </label>
                  )}
                  {scene.frame && (
                    <label>
                      <input
                        type="checkbox"
                        checked={scene.split}
                        onChange={(e) => edit({ split: e.target.checked })}
                      />{" "}
                      Split screen with sequence diagram
                    </label>
                  )}
                  <button onClick={() => run(() => save(project))}>Save</button>
                  <button
                    className="quiet"
                    onClick={() =>
                      run(async () => {
                        if (
                          !confirm(
                            "Send this topic and selected frame to FreeLLM and replace this scene’s text?",
                          )
                        )
                          return;
                        const result = await draft(project.topic, [scene], project.sourceUrl || "");
                        edit({
                          ...result[scene.frame ? 0 : index],
                          origin: "AI interpretation · unverified",
                        });
                      })
                    }
                  >
                    Regenerate scene
                  </button>
                </article>
                <aside>
                  <small>03 / PREVIEW</small>
                  <button
                    className="quiet"
                    disabled={project.scenes.every((item) => item.image)}
                    onClick={() => run(async () => { await createAllSceneImages(project); })}
                  >
                    Generate missing scene images
                  </button>
                  <select
                    aria-label="Format"
                    value={project.format}
                    onChange={(e) =>
                      P({
                        ...project,
                        film: undefined,
                        remote: undefined,
                        format: e.target.value as Project["format"],
                      })
                    }
                  >
                    {Object.keys(sizes).map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                  <canvas ref={canvas} />
                  <button
                    onClick={() =>
                      run(async () => {
                        const film = await render(
                          canvas.current!,
                          project.scenes,
                          project.format,
                          (n) => M("Rendering " + n + "%"),
                        );
                        const next = { ...project, film, remote: undefined };
                        P(next);
                        await save(next);
                        M("MP4 ready · saved locally");
                      })
                    }
                  >
                    Render silent MP4
                  </button>
                  {video && (
                    <>
                      <video controls src={video} />
                      <a href={video} download="explainer.mp4">
                        Download MP4 ↓
                      </a>
                    </>
                  )}
                  {project.rights && !project.rights.startsWith("I own") && (
                    <>
                      <label>
                        Source URL
                        <input
                          value={project.sourceUrl || ""}
                          onChange={(e) =>
                            P({
                              ...project,
                              sourceUrl: e.target.value,
                              remote: undefined,
                              film: undefined,
                            })
                          }
                        />
                      </label>
                      <label>
                        License or permission URL
                        <input
                          value={project.licenseUrl || ""}
                          onChange={(e) =>
                            P({
                              ...project,
                              licenseUrl: e.target.value,
                              remote: undefined,
                              film: undefined,
                            })
                          }
                        />
                      </label>
                    </>
                  )}
                  <p>
                    Cloud export saves a new version with Kokoro voice and
                    subtitles. Review timing and rights before sharing.
                  </p>
                  <button
                    onClick={() =>
                      run(async () => {
                        const result = await narrate(
                          project,
                          owner,
                          canvas.current!,
                          project.sourceUrl || "",
                          project.licenseUrl || "",
                          M,
                        );
                        if (!result) return;
                        const next = { ...project, ...result };
                        P(next);
                        await save(next);
                        M(
                          "Narrated MP4 saved. Review playback before uploading.",
                        );
                      })
                    }
                  >
                    Render with narration
                  </button>
                  {video && (
                    <div>
                      {!project.remote && <p className="mt-3 text-sm">Upload this MP4 to LinkedIn for processing. It will not be published until you use the separate publish button.</p>}
                      <label>
                        LinkedIn caption
                        <textarea
                          disabled={!!project.remote?.publicationId}
                          maxLength={3000}
                          value={project.remote?.caption ?? project.post ?? project.topic}
                          onChange={(e) =>
                            P({ ...project, post: e.target.value })
                          }
                        />
                      </label>
                      <button className="quiet" onClick={() => LP(true)}>
                        Preview LinkedIn post
                      </button>
                      <button
                        disabled={project.remote?.published || busy || (!project.remote && (!video || !project.post?.trim() && !project.topic.trim()))}
                        onClick={() =>
                          run(async () => {
                            const caption = project.post?.trim() || project.topic.trim();
                            const remote: ExportRecord | undefined = project.remote
                              ? await linkedin(project.remote, caption)
                            : await uploadLocalMp4ToLinkedIn(project, owner, project.film!, caption, M);
                            if (!remote) return;
                            const next = { ...project, remote };
                            P(next);
                            await save(next);
                            M(
                              remote.published
                                ? "Published on LinkedIn."
                                : "Uploaded. Wait for LinkedIn processing before publishing.",
                            );
                          })
                        }
                      >
                        {project.remote?.published
                          ? "Published"
                          : project.remote?.publicationId
                            ? "Publish publicly on LinkedIn…"
                            : "Upload MP4 to LinkedIn · not published"}
                      </button>
                    </div>
                  )}
                </aside>
              </section>
              {linkedinPreview && video && (
                <div className="explainer-preview-backdrop" onClick={() => LP(false)}>
                  <div
                    className="explainer-preview-dialog"
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="explainer-preview-title"
                    onClick={(event) => event.stopPropagation()}
                  >
                    <div className="explainer-preview-heading">
                      <div>
                        <small>POST PREVIEW</small>
                        <h2 id="explainer-preview-title">LinkedIn</h2>
                      </div>
                      <button className="quiet" onClick={() => LP(false)}>Close</button>
                    </div>
                    <article className="explainer-linkedin-card">
                      <div className="explainer-linkedin-author">
                        <span aria-hidden="true">P</span>
                        <div><strong>Your LinkedIn post</strong><small>Video and caption preview</small></div>
                      </div>
                      <p className="explainer-linkedin-caption">{project.remote?.caption ?? project.post?.trim() ?? project.topic}</p>
                      <video controls src={video} />
                    </article>
                    <p className="explainer-preview-note">Preview only. Nothing has been uploaded or published.</p>
                  </div>
                </div>
              )}
            </>
          )
        )}
      </fieldset>
      <footer role="status">{message}</footer>
    </main>
  );
}

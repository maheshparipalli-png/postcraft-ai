"use client";
import { useState, useEffect, useRef } from "react";
import { sendToPostCard } from "@/lib/postcard/handoff";
import {
  plain,
  similar,
  withoutEmDashes,
  standaloneIssue,
  categories,
  tones,
  dimensions,
  type Source,
} from "./core";
import { design, templates, draw, type Design } from "./layout-card";
import "./studio.css";
type State = {
  saved?: boolean;
  dismiss?: boolean;
  draft?: boolean;
  design?: Design;
  caption?: string;
  captionFor?: string;
  generated?: string;
  exported?: string;
  status?: string;
  reference?: string;
  referenceUrl?: string;
};
type Row = {
  id: string;
  created: string;
  updated?: string;
  global: boolean;
  text: string;
  category: string;
  tone: string;
  score: number;
  subject?: string;
  scores: number[];
  topic: string;
  perspective: string;
  insight: string;
  source: Source;
  state: State;
};
type FeedProfile = { name?: string; handle?: string; photo?: string };
const sections = [
  "Today",
  "Trending topics",
  "Recommended",
  "Recent cards",
  "Saved",
  "Drafts",
  "All statements",
  "Dismissed",
];
const actions = [
  "Discover statements",
  "Generate from topic",
  "LinkedIn inspiration",
  "Paste a statement",
];
const today = () => new Date().toISOString().slice(0, 10);
function select(
  value: string,
  list: string[],
  change: (v: string) => void,
  label: string,
) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => change(e.target.value)}
    >
      {list.map((t) => (
        <option key={t}>{t}</option>
      ))}
    </select>
  );
}
async function request(body?: object, path = "/api/statement-studio") {
  const res = await fetch(
    path,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : { cache: "no-store" },
  );
  const data = await res.json();
  if (!res.ok) throw Error(data.error || "Request failed");
  return data;
}
export default function Studio() {
  const [rows, setRows] = useState<Row[]>([]),
    [asOf, setAsOf] = useState(() => Date.now()),
    [mode, M] = useState(-1),
    [tab, T] = useState(0),
    [q, Q] = useState(""),
    [date, D] = useState(""),
    [cat, C] = useState("All categories"),
    [tone, V] = useState(tones[0]),
    [category, K] = useState(categories[0]),
    [busy, B] = useState(false),
    [message, N] = useState(""),
    [ids, I] = useState<string[]>([]),
    [missingStatements, setMissingStatements] = useState(0),
    [current, A] = useState(""),
    [d, S] = useState(design("")),
    [caption, P] = useState(""),
    [captionFor, setCaptionFor] = useState(""),
    [review, setReview] = useState({ text: "", subject: "" }),
    [error, E] = useState(""),
    [preview, F] = useState(false),
    [phonePreview, setPhonePreview] = useState(false),
    [tightened, setTightened] = useState<{ original: string; text: string; subject: string } | null>(null),
    [editorPanel, setEditorPanel] = useState("Statement"),
    [linkedinConnected, setLinkedinConnected] = useState<boolean | "unavailable" | null>(null),
    [feedProfile, setFeedProfile] = useState<FeedProfile | null>(null),
    [feedHeadline, setFeedHeadline] = useState("");
  const canvas = useRef<HTMLCanvasElement>(null);
  const item = rows.find((r) => r.id === current);
  useEffect(() => {
    let active = true;
    request()
      .then((data) => {
        if (active) setRows(data);
      })
      .catch((e) => {
        if (active) N(e.message);
      });
    return () => {
      active = false;
    };
  }, []);
  // Feed preview data is optional and never gates preview rendering.
  useEffect(() => {
    fetch("/api/linkedin/status", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("LinkedIn status unavailable");
        const data = await response.json();
        if (typeof data.connected !== "boolean") throw new Error("Invalid LinkedIn status");
        setLinkedinConnected(data.connected);
      })
      .catch(() => setLinkedinConnected("unavailable"));
    fetch("/api/postcard/profile", { cache: "no-store" })
      .then((r) => r.json())
      .then((data) => {
        setFeedProfile(data.profile || null);
        setFeedHeadline(data.profile?.handle || "");
      })
      .catch(() => setFeedProfile(null));
  }, []);
  useEffect(() => {
    if (canvas.current) E(draw(canvas.current, d));
  }, [d, current, preview]);
  async function run(fn: () => Promise<void>) {
    if (busy) return;
    B(true);
    N("");
    try {
      await fn();
    } catch (e) {
      N(e instanceof Error ? e.message : "Please retry");
    } finally {
      B(false);
    }
  }
  async function save(r: Row, patch: State, remove = false) {
    const state = remove ? {} : { ...r.state, ...patch };
    await request({ action: remove ? "delete" : "save", id: r.id, state });
    setRows((old) =>
      old.map((x) =>
        x.id === r.id ? { ...x, state, updated: new Date().toISOString() } : x,
      ),
    );
    N(remove ? "Draft removed" : "Changes saved");
  }
  function generate(body: object) {
    run(async () => {
      const action = (body as { action?: string }).action;
      const requestedMissing = action === "topic" ? missingStatements : 0;
      const result = await request({
        tone,
        category,
        ...body,
        ...(requestedMissing ? { targetCount: requestedMissing } : {}),
      });
      const updated: Row[] = await request();
      setRows(updated);
      setAsOf(Date.now());
      I(
        action === "topic" && requestedMissing
          ? [...ids, ...(result.ids || [])]
          : result.ids || [],
      );
      T(6);
      Q("");
      C("All categories");
      D("");
      if (action === "topic" && result.partial && result.missing > 0) {
        setMissingStatements(result.missing);
        M(1);
        N(
          `${result.count} statements passed review. ${result.missing} more ${result.missing === 1 ? "statement is" : "statements are"} needed. Generate the remaining ${result.missing === 1 ? "statement" : "statements"} to complete this batch.`,
        );
        return;
      }
      if (action === "discover" && result.partial && result.count > 0) {
        setMissingStatements(0);
        M(-1);
        N(
          `${result.count} new statements passed review. ${result.missing} more did not pass this time. Refresh discoveries to try the remaining sources again.`,
        );
        return;
      }
      setMissingStatements(0);
      M(-1);
      if ((body as { action?: string }).action === "manual" && result.ids?.[0]) {
        const pasted = updated.find((row) => row.id === result.ids[0]);
        if (pasted) {
          A(pasted.id);
          setEditorPanel("Statement");
          setTightened(null);
          S(design(plain(pasted.text)));
          setReview({ text: "", subject: "" });
          setCaptionFor("");
          P("");
          F(false);
          window.scrollTo(0, 0);
          N(
            result.existing
              ? "This statement was already in your library. Opened it in the card designer."
              : "Statement added. Choose a design and check its standalone wording.",
          );
          return;
        }
      }
      N(
        action === "topic" && requestedMissing && result.count
          ? `Added the remaining ${result.count === 1 ? "statement" : "statements"}. Your batch is complete.`
          : result.count
            ? result.count + (result.count === 1 ? " new statement" : " new statements")
            : "No new matches. Try another source or a wider window.",
      );
    });
  }
  const filtered = rows.filter(
    (r) =>
      (cat === "All categories" || r.category === cat) &&
      (!date || r.created.startsWith(date)) &&
      [r.text, r.topic, r.source.title, r.insight]
        .join(" ")
        .toLowerCase()
        .includes(q.toLowerCase()) &&
      !!r.state.dismiss === (tab === 7),
  );
  const counts = new Map<string, number>();
  filtered
    .filter((r) => r.global && asOf - Date.parse(r.created) < 604800000)
    .forEach((r) => counts.set(r.topic, (counts.get(r.topic) || 0) + 1));
  const list = filtered
    .filter((r) =>
      ids.length
        ? ids.includes(r.id)
        : [
            r.global && r.created.startsWith(today()),
            false,
            r.score >= 80 &&
              !!r.subject &&
              (!r.state.design || r.state.design.text === r.text),
            r.state.design,
            r.state.saved,
            r.state.draft || (r.state.saved && !r.state.design),
            true,
            true,
          ][tab],
    )
    .sort((a, b) =>
      tab === 2
        ? b.score - a.score
        : tab === 3
          ? (b.updated || "").localeCompare(a.updated || "")
          : 0,
    );
  const notice = <p role="status">{busy ? "Working…" : message}</p>;
  if (item) {
    const issue = standaloneIssue(d.text);
    const subject =
      d.text === review.text
        ? review.subject
        : d.text === plain(item.text)
          ? item.subject
          : undefined;
    const unchecked = !!issue || !subject || d.text !== plain(d.text);
    const captionRepeatsCard = !!caption.trim() && similar(caption, d.text);
    const stale = !!caption && captionFor !== d.text;
    const state = item.state,
      snapshot = {
        design: d,
        caption,
        captionFor,
        generated: state.generated || new Date().toISOString(),
        draft: true,
      };
    const locked = ["Published", "Uncertain", "Pending"].includes(
      state.status || "",
    );
    function change(p: Partial<Design>) {
      S({ ...d, ...p });
    }
    function publish() {
      run(async () => {
        const imageDataUrl = canvas.current!.toDataURL();
        await save(item!, { ...snapshot, status: "Pending" });
        let response;
        try {
          response = await fetch("/api/linkedin/publish", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              composerVersion: 2,
              commentary: caption.trim(),
              imageDataUrl,
              imageAltText: d.text,
              includeSourceImage: false,
            }),
          });
          const result = await response.json();
          const ok = response.ok && result.ok;
          await save(item!, {
            ...snapshot,
            draft: !ok,
            status: ok
              ? "Published"
              : result.status === "uncertain" ||
                  (!result.status && response.status >= 500)
                ? "Uncertain"
                : "Failed",
            reference: result.id,
            referenceUrl: result.url,
          });
          N(
            ok
              ? "Published to LinkedIn"
              : result.error || "Check LinkedIn before retrying.",
          );
        } catch {
          await save(item!, { ...snapshot, draft: true, status: "Uncertain" });
          N("Publication uncertain. Check LinkedIn before retrying.");
        }
      });
    }
    return (
      <main className={preview ? "ss ss-preview" : "ss ss-editor"}>
        <button
          disabled={busy}
          onClick={() => {
            if (preview) F(false);
            else {
              A("");
              N("");
            }
          }}
        >
          ← {preview ? "Edit card" : "Statement Studio"}
        </button>
        <h1>{preview ? "Final preview" : "Design your card"}</h1>
        <div className="work">
          <section className="ss-card-stage">
            {preview && (
              <button aria-pressed={phonePreview} onClick={() => setPhonePreview(!phonePreview)}>
                {phonePreview ? "Show desktop preview" : "Show phone preview"}
              </button>
            )}
            <article
              className={preview && phonePreview ? "linkedin-feed ss-phone-feed" : "linkedin-feed"}
              aria-label={preview ? "LinkedIn feed preview" : "Statement card preview"}
            >
              <header className="linkedin-feed-profile">
                {feedProfile?.photo ? (
                  <img src={feedProfile.photo} alt="" />
                ) : (
                  <span className="linkedin-feed-avatar" aria-hidden="true">
                    {(feedProfile?.name || "Y").slice(0, 1).toUpperCase()}
                  </span>
                )}
                <span>
                  <b>{feedProfile?.name || "Your name"}</b>
                  <small>{feedHeadline || "Professional headline"}</small>
                  <small>Just now · 🌐</small>
                </span>
                <span className="linkedin-feed-more" aria-hidden="true">
                  ···
                </span>
              </header>
              <div className="linkedin-feed-caption">
                {caption.trim() ? (
                  preview && phonePreview && caption.length > 145 ? (
                    <>{caption.slice(0, 145).replace(/\s+\S*$/, "")}… <small>See more (estimate)</small></>
                  ) : caption
                ) : (
                  <span className="linkedin-feed-caption-placeholder">
                    Add a caption to accompany this statement card.
                  </span>
                )}
              </div>
              <div
                className="linkedin-feed-poster"
                style={{ aspectRatio: d.ratio.replace("×", " / ") }}
              >
                <canvas ref={canvas} aria-label={d.text} />
              </div>
              <div className="linkedin-feed-engagement">
                <span>👍 ❤️ 👏</span>
                <span>Reactions · Comments · Reposts</span>
              </div>
              <div className="linkedin-feed-actions" aria-label="Post actions">
                <span>👍 Like</span>
                <span>▱ Comment</span>
                <span>↻ Repost</span>
                <span>➤ Send</span>
              </div>
              <p>{error || d.ratio + " px · " + d.name}</p>
            </article>
            {preview && phonePreview && d.text.trim().split(/\s+/).length > 20 && (
              <p>Read the whole card at this size. A shorter statement may be easier to scan.</p>
            )}
          </section>
          <fieldset disabled={busy}>
            {notice}
            <strong>
              {state.status} {state.reference}
            </strong>
            {state.referenceUrl && (
              <p>
                <a href={state.referenceUrl} target="_blank" rel="noreferrer">
                  View LinkedIn post
                </a>
              </p>
            )}
            {state.exported && <p>Last export · {state.exported}</p>}
            {preview ? (
              <>
                <p aria-live="polite">
                  {linkedinConnected === null
                    ? "Checking LinkedIn connection…"
                    : linkedinConnected === "unavailable"
                    ? "Could not check the LinkedIn connection. Reload the page to try again."
                    : linkedinConnected
                      ? "LinkedIn account connected. Preview is independent of publishing checks."
                      : "LinkedIn account not connected. You can still review this preview; connect before publishing."}
                </p>
                <p>
                  This is a visual preview. Publishing remains a separate,
                  explicit action.
                </p>
                <button
                  onClick={() => {
                    setEditorPanel("Caption");
                    F(false);
                  }}
                >
                  {caption.trim() ? "Edit caption" : "Add caption"}
                </button>
                {linkedinConnected === false && (
                  <a
                    className="ss-connect-link"
                    href="/api/linkedin/connect?returnTo=statement-studio"
                  >
                    Connect LinkedIn
                  </a>
                )}
                <button
                  className="primary"
                  disabled={
                    linkedinConnected !== true ||
                    locked ||
                    !!error ||
                    unchecked ||
                    stale ||
                    !caption.trim() ||
                    plain(caption) === plain(d.text)
                  }
                  onClick={publish}
                >
                  Publish to LinkedIn
                </button>
              </>
            ) : (
              <>
                <div className="ss-editor-tabs" role="group" aria-label="Card editor panels">
                  {["Statement", "Design", "Caption"].map((panel) => (
                    <button
                      key={panel}
                      aria-pressed={editorPanel === panel}
                      onClick={() => setEditorPanel(panel)}
                    >
                      {panel}
                    </button>
                  ))}
                </div>
                <div hidden={editorPanel !== "Statement"}>
                  <label>
                    Statement
                    <textarea
                      maxLength={220}
                      value={d.text}
                      onChange={(e) => {
                        change({ text: withoutEmDashes(e.target.value) });
                        N("");
                      }}
                    />
                  </label>
                  {unchecked ? (
                    <section>
                      <p>
                        {issue ||
                          "Can someone understand this card without the caption? Check the wording before export."}
                      </p>
                      <button
                        disabled={!!issue}
                        onClick={() =>
                          run(async () => {
                            const text = plain(d.text);
                            const result = await request({
                              action: "check",
                              id: item.id,
                              text,
                            });
                            change({ text, phrase: plain(d.phrase) });
                            setReview({ text, subject: result.subject });
                          })
                        }
                      >
                        Check standalone wording
                      </button>
                    </section>
                  ) : (
                    <p>Standalone check passed · {subject}</p>
                  )}
                  <button disabled={!!issue} onClick={() => run(async () => {
                    const original = d.text;
                    setTightened(null);
                    const result = await request({ action: "tighten", id: item.id, text: original });
                    setTightened({ original, text: result.text, subject: result.subject });
                  })}>Tighten for feed</button>
                  {tightened?.original === d.text && (
                    <div className="ss-tighten-comparison">
                      <div><b>Original</b><p>{d.text}</p></div>
                      <div><b>Shorter version</b><p>{tightened.text}</p></div>
                      <button onClick={() => {
                        change({ text: tightened.text });
                        setReview({ text: tightened.text, subject: tightened.subject });
                        setTightened(null);
                      }}>Use shorter version</button>
                      <button onClick={() => setTightened(null)}>Keep original</button>
                    </div>
                  )}
                </div>
                <div hidden={editorPanel !== "Design"}>
                  <div>
                    {select(
                      d.name,
                      templates.map((t) => t[0]),
                      (name) =>
                        S({
                          ...design(
                            d.text,
                            templates.findIndex((t) => t[0] === name),
                          ),
                          ratio: d.ratio,
                        }),
                      "Template",
                    )}
                    <button
                      onClick={() =>
                        S({
                          ...design(
                            d.text,
                            (templates.findIndex((t) => t[0] === d.name) + 1) %
                              templates.length,
                          ),
                          ratio: d.ratio,
                        })
                      }
                    >
                      Next variation
                    </button>
                    {select(
                      d.ratio,
                      ["1080×1350", "1080×1080", "1200×675"],
                      (ratio) => change({ ratio }),
                      "Dimensions",
                    )}
                    {select(
                      d.font,
                      ["Georgia", "Arial", "Times New Roman"],
                      (font) => change({ font }),
                      "Font",
                    )}
                    {select(
                      d.align,
                      ["left", "center", "right"],
                      (align) => change({ align }),
                      "Alignment",
                    )}
                  </div>
                  {(["size", "spacing", "margin"] as const).map((k, i) => (
                    <label key={k}>
                      {["Font size", "Line spacing", "Margins"][i]} · {d[k]}{" "}
                      <input
                        type="range"
                        min={[48, 1.1, 40][i]}
                        max={[175, 1.65, 190][i]}
                        step={i === 1 ? 0.01 : 1}
                        value={d[k]}
                        onChange={(e) => change({ [k]: +e.target.value })}
                      />
                    </label>
                  ))}
                  <div>
                    {(["bg", "ink", "marker"] as const).map((k, i) => (
                      <label key={k}>
                        {["Paper", "Text", "Marker"][i]}{" "}
                        <input
                          type="color"
                          value={d[k]}
                          onChange={(e) => change({ [k]: e.target.value })}
                        />
                      </label>
                    ))}
                  </div>
                  <label>
                    <input
                      type="checkbox"
                      checked={d.highlight}
                      onChange={() => change({ highlight: !d.highlight })}
                    />{" "}
                    Highlight exact words
                    <input
                      value={d.phrase}
                      onChange={(e) => change({ phrase: e.target.value })}
                    />
                  </label>
                </div>
                <div hidden={editorPanel !== "Caption"}>
                  <div className="ss-caption-styles">
                    {[
                      "Short",
                      "Detailed",
                      "Question-led",
                      "Professional commentary",
                      "Practical takeaway",
                    ].map((style) => (
                      <button
                        key={style}
                        disabled={unchecked}
                        onClick={() =>
                          run(async () => {
                            const result = await request({
                              action: "caption",
                              id: item.id,
                              style,
                              text: d.text,
                            });
                            P(result.caption);
                            setCaptionFor(d.text);
                          })
                        }
                      >
                        {style}
                      </button>
                    ))}
                  </div>
                  <label>
                    LinkedIn caption
                    <textarea
                      value={caption}
                      maxLength={3000}
                      onChange={(e) => {
                        P(withoutEmDashes(e.target.value));
                        setCaptionFor(d.text);
                      }}
                    />
                  </label>
                  <label>
                    Preview professional headline
                    <input
                      value={feedHeadline}
                      maxLength={180}
                      onChange={(e) => setFeedHeadline(e.target.value)}
                    />
                  </label>
                  {captionRepeatsCard && <p role="status">The caption closely repeats the card. Try adding an action or example.</p>}
                  {stale && (
                    <p role="alert">
                      This caption needs review. Edit it, clear it or regenerate
                      before sharing.
                    </p>
                  )}
                </div>
                <hr />
                {unchecked && editorPanel !== "Statement" && (
                  <p>Check the wording in Statement to enable caption generation and sharing.</p>
                )}
                {stale && editorPanel !== "Caption" && (
                  <p>Review the caption before sharing.</p>
                )}
                <div className="ss-editor-actions">
                  <button onClick={() => run(() => save(item, snapshot))}>
                    Save draft
                  </button>
                  {["png", "jpeg"].map((type) => (
                    <button
                      disabled={!!error || unchecked}
                      key={type}
                      onClick={() =>
                        run(async () => {
                          const link = document.createElement("a");
                          link.href = canvas.current!.toDataURL(
                            "image/" + type,
                            0.96,
                          );
                          link.download = "statement." + type;
                          link.click();
                          await save(item, {
                            ...snapshot,
                            exported: type + " · " + new Date().toISOString(),
                          });
                        })
                      }
                    >
                      {type === "png" ? "PNG" : "JPG"}
                    </button>
                  ))}
                  <button
                    disabled={unchecked || stale || !!error}
                    onClick={() =>
                      run(async () => {
                        await save(item, snapshot);
                        location.assign(
                          sendToPostCard({
                            origin: "create",
                            sourceTitle: d.text,
                            sourceUrl: item.source.url,
                            sourceSummary: item.insight,
                            commentary: [d.text, caption]
                              .filter(Boolean)
                              .join("\n\n"),
                          }),
                        );
                      })
                    }
                  >
                    Send text to PostCard
                  </button>
                  <button
                    disabled={locked || !!error || unchecked || stale}
                    className="primary"
                    onClick={() => F(true)}
                  >
                    Preview for LinkedIn →
                  </button>
                </div>
              </>
            )}
          </fieldset>
        </div>
      </main>
    );
  }
  return (
    <main className="ss">
      <h1>Statement Studio</h1>
      <fieldset disabled={busy}>
        <div className="grid3 action-grid">
          {actions.map((name, i) => (
            <button
              key={name}
              className={"action a" + i}
              onClick={() => M(mode === i ? -1 : i)}
            >
              <b aria-hidden="true">{["✳", "Aa", "in", "↧"][i]}</b>
              <span aria-hidden="true">→</span>
              <strong>{name}</strong>
            </button>
          ))}
        </div>
        {mode >= 0 && (
          <form
            key={mode}
            onSubmit={(e) => {
              e.preventDefault();
              generate({
                action: ["discover", "topic", "linkedin", "manual"][mode],
                ...Object.fromEntries(new FormData(e.currentTarget)),
              });
            }}
          >
            {mode === 0 ? (
              <label>
                News window{" "}
                <select name="hours" defaultValue="72">
                  {[24, 48, 72].map((h) => (
                    <option value={h} key={h}>
                      {h} hours
                    </option>
                  ))}
                </select>{" "}
                · Evergreen ideas are labelled separately.
              </label>
            ) : (
              <>
                {mode === 1 && (
                  <input name="topic" required placeholder="Topic or opinion" />
                )}
                {mode === 2 && (
                  <input
                    type="url"
                    name="url"
                    placeholder="LinkedIn post URL (optional)"
                  />
                )}
                {mode === 3 ? (
                  <label>
                    Ready-made statement
                    <textarea
                      required
                      name="text"
                      minLength={16}
                      maxLength={190}
                      placeholder="Paste one statement. You can edit it in the card designer next."
                    />
                  </label>
                ) : (
                  <textarea
                    required={mode === 2}
                    name="body"
                    maxLength={8000}
                    placeholder={
                      mode === 2
                        ? "Paste the post text. URL retrieval is unavailable."
                        : "Optional context"
                    }
                  />
                )}
                {mode !== 3 && (
                  <input name="audience" placeholder="Intended audience" />
                )}
                {select(category, categories, K, "Category")}
                {select(tone, tones, V, "Tone")}
              </>
            )}
            <button className="primary">
              {mode === 0
                ? "Refresh discoveries"
                : mode === 3
                  ? "Use statement"
                  : mode === 1 && missingStatements > 0
                    ? `Generate ${missingStatements} remaining ${missingStatements === 1 ? "statement" : "statements"}`
                    : "Generate statements"}
            </button>
          </form>
        )}
        <h2 className="ss-library-heading">Your statement library</h2>
        <nav aria-label="Statement library">
          {sections.map((t, i) => (
            <button
              key={t}
              className={tab === i ? "active" : ""}
              onClick={() => {
                T(i);
                I([]);
              }}
            >
              {t}
            </button>
          ))}
        </nav>
        <div className="ss-filters">
          <input
            aria-label="Search statements"
            placeholder="Search statements"
            value={q}
            onChange={(e) => Q(e.target.value)}
          />
          {select(cat, ["All categories", ...categories], C, "Filter category")}
          <input
            aria-label="Discovery date"
            type="date"
            value={date}
            onChange={(e) => D(e.target.value)}
          />
        </div>
        {notice}
        {tab === 1 ? (
          <section>
            Last seven days ·{" "}
            {[...counts]
              .sort((a, b) => b[1] - a[1])
              .map(([topic, n]) => (
                <button
                  key={topic}
                  onClick={() => {
                    Q(topic);
                    T(6);
                  }}
                >
                  {topic} · {n}
                </button>
              ))}
            {!counts.size && "No discovery data yet."}
          </section>
        ) : (
          <>
            {!list.length && (
              <section>
                {tab === 0 ? (
                  <>
                    No discoveries were created today.{" "}
                    <button
                      type="button"
                      onClick={() => {
                        T(6);
                        I([]);
                      }}
                    >
                      View all statements
                    </button>
                  </>
                ) : (
                  "No statements here yet. Discover ideas or generate from a topic above."
                )}
              </section>
            )}
            <div className="grid3">
              {list.map((r) => (
                <article key={r.id}>
                  <small>
                    {r.category} · {r.tone}{" "}
                    <em>
                      {r.subject &&
                      (!r.state.design || r.state.design.text === r.text)
                        ? r.score + "/100"
                        : "Needs review"}
                    </em>
                  </small>
                  <h2>{plain(r.state.design?.text || r.text)}</h2>
                  <small>
                    {r.source.type} · {r.created.slice(0, 10)} ·{" "}
                    {r.source.type === "User-provided"
                      ? "No AI originality score"
                      : "Original candidate originality " + r.scores[1]}
                  </small>
                  <p>{r.insight}</p>
                  <details>
                    <summary>View source & scoring</summary>
                    <p>
                      {r.topic} · {r.source.title} {r.source.date?.slice(0, 10)}
                    </p>
                    {/^https?:\/\//i.test(r.source.url) && (
                      <a href={r.source.url} target="_blank" rel="noreferrer">
                        Open source ↗
                      </a>
                    )}
                    <p>{r.source.description}</p>
                    <p>{r.perspective}</p>
                    {dimensions.map((v, i) => (
                      <div key={v}>
                        {v} · {r.scores[i]}
                      </div>
                    ))}
                    <small>
                      Equal-weight AI estimates for the original candidate. No
                      legal guarantee.
                    </small>
                  </details>
                  <button
                    className="primary"
                    onClick={() => {
                      A(r.id);
                      setEditorPanel("Statement");
                      setTightened(null);
                      const draft = r.state.design;
                      S(
                        draft
                          ? {
                              ...draft,
                              text: plain(draft.text),
                              phrase: plain(draft.phrase),
                            }
                          : design(plain(r.text)),
                      );
                      setReview({ text: "", subject: "" });
                      setCaptionFor(plain(r.state.captionFor || ""));
                      P(withoutEmDashes(r.state.caption || ""));
                      N("");
                      window.scrollTo(0, 0);
                    }}
                  >
                    Create statement card →
                  </button>
                  <button
                    onClick={() =>
                      run(() => save(r, { saved: !r.state.saved }))
                    }
                  >
                    {r.state.saved ? "Unsave" : "Save"}
                  </button>
                  <details>
                    <summary>Refine & manage</summary>
                    {select(tone, tones, V, "New tone")}
                    {[
                      "Generate variations",
                      "Rewrite",
                      "Shorten",
                      "Make stronger",
                      "Change tone",
                    ].map((edit) => (
                      <button
                        key={edit}
                        onClick={() =>
                          generate({
                            action: "revise",
                            id: r.id,
                            edit,
                            category: r.category,
                            tone: edit === "Change tone" ? tone : r.tone,
                          })
                        }
                      >
                        {edit}
                      </button>
                    ))}
                    <button
                      onClick={() =>
                        run(() => save(r, { dismiss: !r.state.dismiss }))
                      }
                    >
                      {r.state.dismiss ? "Restore" : "Dismiss"}
                    </button>
                    {r.state.draft && (
                      <button
                        onClick={() => {
                          if (confirm("Delete draft and saved settings?"))
                            run(() =>
                              r.state.status
                                ? save(r, {
                                    design: undefined,
                                    caption: undefined,
                                    draft: false,
                                  })
                                : save(r, {}, true),
                            );
                        }}
                      >
                        Delete draft
                      </button>
                    )}
                  </details>
                </article>
              ))}
            </div>
          </>
        )}
      </fieldset>
    </main>
  );
}

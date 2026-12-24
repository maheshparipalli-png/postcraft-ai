"use client";
import { useState, useEffect, useRef } from "react";
import { sendToPostCard } from "@/lib/postcard/handoff";
import {
  plain,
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
    [current, A] = useState(""),
    [d, S] = useState(design("")),
    [caption, P] = useState(""),
    [captionFor, setCaptionFor] = useState(""),
    [review, setReview] = useState({ text: "", subject: "" }),
    [error, E] = useState(""),
    [preview, F] = useState(false),
    [captionLoading, setCaptionLoading] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const item = rows.find((r) => r.id === current);
  useEffect(() => {
    if (!item || standaloneIssue(d.text) || captionFor === d.text) return;
    let active = true;
    const text = d.text;
    const timer = window.setTimeout(async () => {
      setCaptionLoading(true);
      try {
        const result = await request({
          action: "caption",
          id: item.id,
          style: "Professional commentary",
          text,
        });
        if (active) {
          P(result.caption);
          setCaptionFor(text);
        }
      } catch (e) {
        if (active) N(e instanceof Error ? e.message : "Caption generation failed");
      } finally {
        if (active) setCaptionLoading(false);
      }
    }, 450);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [item?.id, d.text, captionFor]);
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
      const result = await request({ tone, category, ...body });
      setRows(await request());
      setAsOf(Date.now());
      M(-1);
      I(result.ids || []);
      T(6);
      Q("");
      C("All categories");
      D("");
      N(
        result.count
          ? result.count + " new statements"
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
        : d.text === item.text
          ? item.subject
          : undefined;
    const unchecked = !!issue || !subject || d.text !== plain(d.text);
    const stale = captionFor !== d.text;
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
              commentary: caption || d.text,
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
              : result.status === "uncertain" || response.status >= 500
                ? "Uncertain"
                : "Failed",
            reference: result.id,
          });
          N(
            ok
              ? "Published to LinkedIn"
              : result.error || "Check LinkedIn before retrying.",
          );
        } catch {
          N("Publication uncertain. Check LinkedIn before retrying.");
        }
      });
    }
    return (
      <main className="ss">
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
          <section className={preview ? "linkedin-preview" : ""}>
            {preview && (
              <div className="linkedin-profile">
                <div className="linkedin-avatar">in</div>
                <div>
                  <strong>LinkedIn member</strong>
                  <small>Your profile · Just now · ◎</small>
                </div>
                <span className="linkedin-menu">•••</span>
              </div>
            )}
            {preview && <p className="linkedin-caption">{caption || d.text}</p>}
            <canvas ref={canvas} aria-label={d.text} />
            {!preview && <p>{error || d.ratio + " px · " + d.name}</p>}
            {preview && (
              <>
                <p className="linkedin-reactions">👍 ❤️ 👏 <span>Like · Comment · Repost</span></p>
                <div className="linkedin-actions">
                  <span>Like</span><span>Comment</span><span>Repost</span><span>Send</span>
                </div>
              </>
            )}
          </section>
          <fieldset disabled={busy}>
            {notice}
            <strong>
              {state.status} {state.reference}
            </strong>
            {state.exported && <p>Last export · {state.exported}</p>}
            {preview ? (
              <>
                <p>
                  This posts the displayed image and caption to your connected
                  LinkedIn account.
                </p>
                <button
                  className="primary"
                  disabled={locked || !!error || unchecked || stale}
                  onClick={publish}
                >
                  Confirm and publish to LinkedIn
                </button>
              </>
            ) : (
              <>
                <label>
                  Statement
                  <textarea
                    maxLength={220}
                    value={d.text}
                    onChange={(e) => {
                      change({ text: e.target.value });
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
                <label>
                  LinkedIn caption {captionLoading ? "· Generating…" : captionFor === d.text ? "· Ready" : "· Updating"}
                  <textarea
                    value={caption}
                    maxLength={3000}
                    placeholder={captionLoading ? "Writing a LinkedIn-ready caption…" : "Your LinkedIn caption will appear here automatically."}
                    onChange={(e) => {
                      P(e.target.value);
                      setCaptionFor(d.text);
                    }}
                  />
                </label>
                {stale && (
                  <p role="alert">
                    This caption needs review. Edit it, clear it or regenerate
                    before sharing.
                  </p>
                )}
                {[
                  "Short",
                  "Detailed",
                  "Question-led",
                  "Professional commentary",
                ].map((style) => (
                  <button
                    key={style}
                    disabled={unchecked}
                    onClick={() =>
                      run(async () => {
                        setCaptionFor("");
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
                <hr />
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
                  disabled={locked || !!error || unchecked || stale || captionLoading}
                  className="primary"
                  onClick={() => F(true)}
                >
                  Preview for LinkedIn →
                </button>
              </>
            )}
          </fieldset>
        </div>
      </main>
    );
  }
  return (
    <main className="ss">
      <h1>STATEMENT STUDIO</h1>
      <p>Discover ideas. Create impact.</p>
      <fieldset disabled={busy}>
        <div className="grid3">
          {actions.map((name, i) => (
            <button
              key={name}
              className={"action a" + i}
              onClick={() => M(mode === i ? -1 : i)}
            >
              <b>{["✳", "Aa", "in"][i]}</b>
              <span>↗</span>
              <strong>{name}</strong>
              {
                [
                  "Explore fresh ideas from Idea Radar",
                  "Turn one idea into several perspectives",
                  "Reinterpret a post in your own words",
                ][i]
              }
            </button>
          ))}
        </div>
        {mode >= 0 && (
          <form
            key={mode}
            onSubmit={(e) => {
              e.preventDefault();
              generate({
                action: ["discover", "topic", "linkedin"][mode],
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
                {mode === 1 ? (
                  <input name="topic" required placeholder="Topic or opinion" />
                ) : (
                  <input
                    type="url"
                    name="url"
                    placeholder="LinkedIn post URL (optional)"
                  />
                )}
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
                <input name="audience" placeholder="Intended audience" />
                {select(category, categories, K, "Category")}
                {select(tone, tones, V, "Tone")}
              </>
            )}
            <button className="primary">
              {mode === 0 ? "Refresh discoveries" : "Generate statements"}
            </button>
          </form>
        )}
        <nav>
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
        <input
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
                No statements here yet. Discover ideas or generate from a topic
                above.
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
                    {r.source.type} · {r.created.slice(0, 10)} · Original
                    candidate originality {r.scores[1]}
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
                      setCaptionFor(r.state.captionFor || "");
                      P(r.state.caption || "");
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

"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  ENGAGE_INTENTS,
  ENGAGE_STYLES,
  type DiscussionIntelligenceOutput,
  type EngageIntentId,
  type EngageStyle,
} from "@/lib/studio/engage/domain";

type EngagementRecord = {
  id: string;
  source_url: string | null;
  post_excerpt: string;
  intent: string;
  style: string;
  discussion_summary: string;
  follow_up_questions: string[];
  suggestions: Array<{
    id?: string;
    angle?: string;
    comment?: string;
    rationale?: string;
  }>;
  selected_comment: string | null;
  created_at: string;
};

export default function EngageHubClient() {
  const [postExcerpt, setPostExcerpt] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [intent, setIntent] = useState<EngageIntentId>("thoughtful_dialogue");
  const [style, setStyle] = useState<EngageStyle>("Natural");
  const [focusQuestion, setFocusQuestion] = useState("");

  const [records, setRecords] = useState<EngagementRecord[]>([]);
  const [migrationPending, setMigrationPending] = useState(false);
  const [activeRecordId, setActiveRecordId] = useState<string | null>(null);
  const [intelligence, setIntelligence] = useState<DiscussionIntelligenceOutput | null>(null);
  const [draftEdits, setDraftEdits] = useState<Record<string, string>>({});

  const [loadingRecords, setLoadingRecords] = useState(true);
  const [analyzing, setAnalyzing] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadHistory = useCallback(async () => {
    setLoadingRecords(true);
    try {
      const response = await fetch("/api/studio/engage", { cache: "no-store" });
      const json = (await response.json()) as {
        records?: EngagementRecord[];
        migrationPending?: boolean;
        error?: string;
      };
      if (!response.ok) throw new Error(json.error || "Could not load engagement history.");
      setRecords(json.records ?? []);
      setMigrationPending(Boolean(json.migrationPending));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load engagement history.");
    } finally {
      setLoadingRecords(false);
    }
  }, []);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  async function handleAnalyze(event: FormEvent) {
    event.preventDefault();
    setAnalyzing(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/studio/engage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          postExcerpt,
          sourceUrl: sourceUrl || undefined,
          intent,
          style,
          focusQuestion: focusQuestion || undefined,
        }),
      });
      const json = (await response.json()) as {
        intelligence?: DiscussionIntelligenceOutput;
        record?: EngagementRecord | null;
        migrationPending?: boolean;
        error?: string;
      };
      if (!response.ok || !json.intelligence) {
        throw new Error(json.error || "Discussion analysis failed.");
      }

      setIntelligence(json.intelligence);
      setActiveRecordId(json.record?.id ?? null);
      setMigrationPending(Boolean(json.migrationPending));

      const nextEdits: Record<string, string> = {};
      for (const s of json.intelligence.suggestions) {
        nextEdits[s.id] = s.comment;
      }
      setDraftEdits(nextEdits);
      setNotice("Discussion summary, follow-up questions, and reply drafts ready for your manual review.");
      await loadHistory();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Discussion analysis failed.");
    } finally {
      setAnalyzing(false);
    }
  }

  async function handleSaveChosenReply(suggestionId: string) {
    const chosen = (draftEdits[suggestionId] ?? "").trim();
    if (!chosen) return;

    await navigator.clipboard?.writeText(chosen).catch(() => undefined);

    if (!activeRecordId) {
      setNotice("Copied comment draft to clipboard for manual posting on LinkedIn.");
      return;
    }

    setSavingDraft(true);
    setError("");
    try {
      const response = await fetch("/api/studio/engage", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: activeRecordId, selectedComment: chosen }),
      });
      const json = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(json.error || "Could not save reply draft.");
      setNotice("Saved chosen reply draft and copied it to your clipboard. Review and post manually on LinkedIn.");
      await loadHistory();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save reply draft.");
    } finally {
      setSavingDraft(false);
    }
  }

  function loadRecordIntoViewer(rec: EngagementRecord) {
    setActiveRecordId(rec.id);
    setPostExcerpt(rec.post_excerpt);
    setSourceUrl(rec.source_url ?? "");
    const suggestions = (rec.suggestions ?? []).map((item, idx) => ({
      id: item.id || `reply-${idx + 1}`,
      angle: item.angle || `Angle ${idx + 1}`,
      comment: item.comment || "",
      rationale: item.rationale || "",
    }));
    setIntelligence({
      discussionSummary: rec.discussion_summary,
      keyClaims: [],
      followUpQuestions: rec.follow_up_questions ?? [],
      suggestions,
    });
    const edits: Record<string, string> = {};
    for (const s of suggestions) edits[s.id] = s.comment;
    setDraftEdits(edits);
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
      <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
            PostCraft Studio · Engage
          </p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">
            Discussion Intelligence & CommentCraft
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Distill LinkedIn discussions, generate grounded follow-up questions, and craft reply drafts
            for your manual approval — never auto-sent.
          </p>
        </div>

        <Link
          href="/comment"
          className="inline-flex items-center justify-center rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800"
        >
          Open CommentCraft V2 (OCR & Queue)
        </Link>
      </div>

      {migrationPending ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">
          Stage 6 SQL migration (<code>20261218160000_publishing_and_engagement.sql</code>) has not been applied yet; analysis works immediately and history persistence will activate after approval.
        </div>
      ) : null}

      {error ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      ) : null}

      {notice ? (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {notice}
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-12">
        <form
          onSubmit={handleAnalyze}
          className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-5"
        >
          <h2 className="text-base font-semibold text-slate-900">Analyze Post or Thread</h2>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              LinkedIn Post or Comment Thread Excerpt
            </label>
            <textarea
              required
              rows={7}
              value={postExcerpt}
              onChange={(e) => setPostExcerpt(e.target.value)}
              placeholder="Paste the LinkedIn post and/or top comments you want to respond to thoughtfully…"
              className="mt-1 w-full rounded-xl border border-slate-200 p-3 text-sm text-slate-800 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">Optional LinkedIn URL</label>
            <input
              type="url"
              value={sourceUrl}
              onChange={(e) => setSourceUrl(e.target.value)}
              placeholder="https://www.linkedin.com/posts/..."
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700">Intent</label>
              <select
                value={intent}
                onChange={(e) => setIntent(e.target.value as EngageIntentId)}
                className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-2 text-sm"
              >
                {ENGAGE_INTENTS.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Tone / Style</label>
              <select
                value={style}
                onChange={(e) => setStyle(e.target.value as EngageStyle)}
                className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-2 text-sm"
              >
                {ENGAGE_STYLES.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              Optional Angle / Focus Question
            </label>
            <input
              value={focusQuestion}
              onChange={(e) => setFocusQuestion(e.target.value)}
              placeholder="e.g., Ask how they validated accuracy on production traffic"
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={analyzing || postExcerpt.trim().length < 10}
            className="w-full rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:bg-slate-300"
          >
            {analyzing ? "Analyzing Discussion…" : "Generate Discussion Intelligence"}
          </button>
        </form>

        <div className="space-y-4 lg:col-span-7">
          {!intelligence ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
              Paste a LinkedIn post or thread on the left to generate a grounded discussion summary,
              3–4 sharp follow-up questions, and editable human-review reply drafts.
            </div>
          ) : (
            <>
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
                <h2 className="text-base font-semibold text-slate-900">Discussion Summary</h2>
                <p className="text-sm text-slate-700 leading-relaxed">{intelligence.discussionSummary}</p>

                {intelligence.keyClaims.length > 0 ? (
                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Grounded Claims in Excerpt
                    </h3>
                    <ul className="mt-1.5 list-disc space-y-1 pl-5 text-xs text-slate-700">
                      {intelligence.keyClaims.map((claim, idx) => (
                        <li key={idx}>{claim}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Follow-Up Questions
                  </h3>
                  <div className="mt-2 space-y-2">
                    {intelligence.followUpQuestions.map((q, idx) => (
                      <div
                        key={idx}
                        className="flex items-start justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50 px-3 py-2"
                      >
                        <p className="text-xs text-slate-800">{q}</p>
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard?.writeText(q);
                            setNotice("Copied follow-up question to clipboard.");
                          }}
                          className="shrink-0 text-[11px] font-medium text-indigo-600 hover:underline"
                        >
                          Copy
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <h2 className="text-sm font-semibold text-slate-900">
                  Reply Drafts (Edit & Approve Manually)
                </h2>
                {intelligence.suggestions.map((sug) => (
                  <div
                    key={sug.id}
                    className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="rounded-md bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
                        {sug.angle}
                      </span>
                      <span className="text-xs text-slate-500">{sug.rationale}</span>
                    </div>
                    <textarea
                      rows={3}
                      value={draftEdits[sug.id] ?? sug.comment}
                      onChange={(e) =>
                        setDraftEdits((prev) => ({ ...prev, [sug.id]: e.target.value }))
                      }
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-sm text-slate-800 focus:border-indigo-500 focus:bg-white focus:outline-none"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        disabled={savingDraft}
                        onClick={() => void handleSaveChosenReply(sug.id)}
                        className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:bg-slate-300"
                      >
                        Save & Copy Reply
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-base font-semibold text-slate-900">Recent Discussion Records</h2>
        {loadingRecords ? (
          <p className="mt-2 text-xs text-slate-500">Loading saved engagement sessions…</p>
        ) : records.length === 0 ? (
          <p className="mt-2 text-xs text-slate-500">No saved engagement intelligence records yet.</p>
        ) : (
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            {records.map((rec) => (
              <button
                key={rec.id}
                type="button"
                onClick={() => loadRecordIntoViewer(rec)}
                className="rounded-xl border border-slate-100 bg-slate-50 p-3.5 text-left transition hover:border-indigo-200 hover:bg-indigo-50/40"
              >
                <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                  <span>
                    {rec.intent} · {rec.style}
                  </span>
                  <span>{new Date(rec.created_at).toLocaleDateString()}</span>
                </div>
                <p className="mt-1 text-xs font-medium text-slate-900 line-clamp-2">
                  {rec.discussion_summary || rec.post_excerpt}
                </p>
                {rec.selected_comment ? (
                  <p className="mt-1 text-[11px] text-emerald-700 line-clamp-1">
                    Saved reply: {rec.selected_comment}
                  </p>
                ) : null}
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

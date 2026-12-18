"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  ANALYTICS_FORMATS,
  HOOK_STYLES,
  type AnalyticsFormat,
  type AnalyticsRecommendationsOutput,
  type AnalyticsSnapshotRow,
  type AnalyticsSummary,
} from "@/lib/studio/analyse/domain";

type PublicationOption = {
  id: string;
  source_title: string | null;
  publish_status: string;
  published_at: string | null;
  deliverable_id?: string | null;
};

type ProjectOption = {
  id: string;
  title: string;
  topic: string;
};

type AnalyseResponse = {
  migrationPending: boolean;
  snapshots: AnalyticsSnapshotRow[];
  totalSnapshotCount: number;
  summary: AnalyticsSummary;
  inventoryStats: {
    publishedPosts: number;
    publishedVideos: number;
    activeDrafts: number;
    studioDeliverables: number;
  };
  formatDistribution: Record<string, number>;
  recentPublications: PublicationOption[];
  projects: ProjectOption[];
};

const SAMPLE_CSV = [
  "title,format,topic,hook_style,impressions,reactions,comments,reposts,clicks,captured_at",

].join("\n");

export default function AnalyseHubClient() {
  const [data, setData] = useState<AnalyseResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [activeTab, setActiveTab] = useState<"overview" | "import" | "recommendations">("overview");

  // Single snapshot form
  const [publicationId, setPublicationId] = useState("");
  const [projectId, setProjectId] = useState("");
  const [title, setTitle] = useState("");
  const [format, setFormat] = useState<AnalyticsFormat>("text");
  const [topic, setTopic] = useState("");
  const [hookStyle, setHookStyle] = useState("concrete_data");
  const [impressions, setImpressions] = useState("0");
  const [reactions, setReactions] = useState("0");
  const [comments, setComments] = useState("0");
  const [reposts, setReposts] = useState("0");
  const [clicks, setClicks] = useState("0");
  const [audienceNotes, setAudienceNotes] = useState("");
  const [savingSnapshot, setSavingSnapshot] = useState(false);

  // Bulk CSV import
  const [csvText, setCsvText] = useState("");
  const [importingCsv, setImportingCsv] = useState(false);

  // AI Recommendations
  const [focusGoal, setFocusGoal] = useState("");
  const [recommendations, setRecommendations] = useState<AnalyticsRecommendationsOutput | null>(null);
  const [generatingRecs, setGeneratingRecs] = useState(false);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/studio/analyse", { cache: "no-store" });
      const json = (await response.json()) as AnalyseResponse & { error?: string };
      if (!response.ok) throw new Error(json.error || "Could not load Analytics Hub.");
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load Analytics Hub.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  function handleSelectPublication(pubId: string) {
    setPublicationId(pubId);
    const match = data?.recentPublications.find((p) => p.id === pubId);
    if (match?.source_title && !title.trim()) {
      setTitle(match.source_title);
    }
  }

  function handleSelectProject(projId: string) {
    setProjectId(projId);
    const match = data?.projects.find((p) => p.id === projId);
    if (match) {
      if (!title.trim()) setTitle(match.title);
      if (!topic.trim() && match.topic) setTopic(match.topic);
    }
  }

  async function handleSaveSnapshot(event: FormEvent) {
    event.preventDefault();
    setSavingSnapshot(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/studio/analyse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "record_snapshot",
          publicationId: publicationId || null,
          projectId: projectId || null,
          title,
          format,
          topic,
          hookStyle,
          source: "user_import",
          impressions: Number(impressions || 0),
          reactions: Number(reactions || 0),
          comments: Number(comments || 0),
          reposts: Number(reposts || 0),
          clicks: Number(clicks || 0),
          audienceNotes,
        }),
      });
      const json = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(json.error || "Could not save analytics snapshot.");
      setTitle("");
      setTopic("");
      setImpressions("0");
      setReactions("0");
      setComments("0");
      setReposts("0");
      setClicks("0");
      setAudienceNotes("");
      setNotice("Saved user-recorded performance snapshot.");
      await loadAnalytics();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save analytics snapshot.");
    } finally {
      setSavingSnapshot(false);
    }
  }

  async function handleImportCsv(event: FormEvent) {
    event.preventDefault();
    setImportingCsv(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/studio/analyse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "import_csv", csvText }),
      });
      const json = (await response.json()) as { insertedCount?: number; error?: string };
      if (!response.ok) throw new Error(json.error || "Could not import CSV metrics.");
      setCsvText("");
      setNotice(`Imported ${json.insertedCount ?? 0} LinkedIn metric snapshots.`);
      await loadAnalytics();
      setActiveTab("overview");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not import CSV metrics.");
    } finally {
      setImportingCsv(false);
    }
  }

  async function handleDeleteSnapshot(id: string) {
    setError("");
    try {
      const response = await fetch(`/api/studio/analyse?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      const json = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(json.error || "Could not delete snapshot.");
      await loadAnalytics();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete snapshot.");
    }
  }

  async function handleGenerateRecommendations() {
    setGeneratingRecs(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/studio/analyse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "generate_recommendations", focusGoal }),
      });
      const json = (await response.json()) as {
        recommendations?: AnalyticsRecommendationsOutput;
        groundedInSnapshotCount?: number;
        error?: string;
      };
      if (!response.ok || !json.recommendations) {
        throw new Error(json.error || "Could not generate recommendations.");
      }
      setRecommendations(json.recommendations);
      setNotice(
        `Generated future content recommendations grounded in ${json.groundedInSnapshotCount ?? 0} recorded snapshots and your output inventory.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not generate recommendations.");
    } finally {
      setGeneratingRecs(false);
    }
  }

  const maxFormatImpressions = Math.max(
    1,
    ...(data?.summary.byFormat.map((b) => b.impressions) ?? [1]),
  );

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
      <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
            PostCraft Studio · Analyse
          </p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">
            Performance Intelligence & Recommendations
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Honest LinkedIn performance reporting built strictly from verified publication records and
            user-imported metrics — zero fabricated impressions or guesses.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link
            href="/publish"
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Publish Hub
          </Link>
          <Link
            href="/studio"
            className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
          >
            Open Content Studio
          </Link>
        </div>
      </div>

      {data?.migrationPending ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">
          Stage 7 SQL migration (<code>20261218180000_analytics_snapshots.sql</code>) is awaiting database approval. Published ledger counts and AI inventory guidance remain active.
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

      {loading && !data ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          Loading verified analytics and publication inventory…
        </div>
      ) : data ? (
        <>
          <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Verified Publications
              </div>
              <div className="mt-1.5 text-2xl font-bold text-slate-900">
                {data.inventoryStats.publishedPosts + data.inventoryStats.publishedVideos}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {data.inventoryStats.publishedPosts} posts/docs · {data.inventoryStats.publishedVideos} videos
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Imported Impressions
              </div>
              <div className="mt-1.5 text-2xl font-bold text-slate-900">
                {data.summary.totals.impressions.toLocaleString()}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                Across latest {data.summary.totals.snapshotCount} of {data.totalSnapshotCount} recorded snapshots
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Recorded Engagements
              </div>
              <div className="mt-1.5 text-2xl font-bold text-slate-900">
                {data.summary.totals.totalEngagements.toLocaleString()}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {data.summary.totals.reactions} reactions · {data.summary.totals.comments} comments ·{" "}
                {data.summary.totals.reposts} reposts
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Avg Engagement Rate
              </div>
              <div className="mt-1.5 text-2xl font-bold text-slate-900">
                {data.summary.totals.engagementRatePct !== null
                  ? `${data.summary.totals.engagementRatePct}%`
                  : "N/A"}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {data.inventoryStats.studioDeliverables} Studio deliverables · {data.inventoryStats.activeDrafts} drafts
              </div>
            </div>
          </section>

          <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
            {[
              { id: "overview" as const, label: "Comparisons & Signals" },
              { id: "import" as const, label: "Import Performance Metrics" },
              { id: "recommendations" as const, label: "Future Content Recommendations" },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`rounded-lg px-4 py-2 text-sm font-medium transition ${
                  activeTab === tab.id
                    ? "bg-slate-900 text-white"
                    : "bg-white text-slate-600 hover:bg-slate-100"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {activeTab === "overview" ? (
            <div className="space-y-6">
              {data.summary.totals.snapshotCount === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
                  <p className="text-sm font-medium text-slate-800">
                    No LinkedIn performance snapshots recorded yet.
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Log a post’s impressions, reactions, comments, and audience notes or paste a CSV export under{" "}
                    <strong>Import Performance Metrics</strong> to unlock format &amp; hook comparisons.
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveTab("import")}
                    className="mt-4 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                  >
                    Import First Metrics Snapshot
                  </button>
                </div>
              ) : (
                <>
                  <div className="grid gap-6 lg:grid-cols-2">
                    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                      <h2 className="text-base font-semibold text-slate-900">Content Format Comparison</h2>
                      <div className="mt-4 space-y-3">
                        {data.summary.byFormat.map((row) => (
                          <div key={row.key} className="space-y-1">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-semibold uppercase text-slate-800">
                                {row.key} ({row.snapshotCount})
                              </span>
                              <span className="text-slate-600">
                                {row.impressions.toLocaleString()} impr · {row.totalEngagements} eng (
                                {row.engagementRatePct !== null ? `${row.engagementRatePct}%` : "N/A"})
                              </span>
                            </div>
                            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                              <div
                                className="h-full rounded-full bg-indigo-600"
                                style={{
                                  width: `${Math.max(4, Math.round((row.impressions / maxFormatImpressions) * 100))}%`,
                                }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-5">
                      <div>
                        <h2 className="text-base font-semibold text-slate-900">Topic Performance</h2>
                        <div className="mt-2 space-y-2">
                          {data.summary.byTopic.map((row) => (
                            <div
                              key={row.key}
                              className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs"
                            >
                              <span className="font-medium text-slate-800">{row.key}</span>
                              <span className="text-slate-600">
                                {row.impressions.toLocaleString()} impr · {row.totalEngagements} eng
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div>
                        <h2 className="text-base font-semibold text-slate-900">Hook Effectiveness</h2>
                        <div className="mt-2 space-y-2">
                          {data.summary.byHookStyle.map((row) => (
                            <div
                              key={row.key}
                              className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs"
                            >
                              <span className="font-medium text-slate-800">{row.key}</span>
                              <span className="text-slate-600">
                                {row.engagementRatePct !== null ? `${row.engagementRatePct}% eng` : "N/A"} ·{" "}
                                {row.comments} comments
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                    <h2 className="text-base font-semibold text-slate-900">Recorded Snapshots & Audience Signals</h2>
                    <div className="mt-3 space-y-2.5">
                      {data.snapshots.map((snap) => (
                        <div
                          key={snap.id}
                          className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50 p-3.5"
                        >
                          <div>
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <span className="rounded bg-white px-2 py-0.5 font-semibold uppercase text-slate-700 border border-slate-200">
                                {snap.format}
                              </span>
                              {snap.topic ? <span className="text-indigo-700 font-medium">{snap.topic}</span> : null}
                              {snap.hook_style ? (
                                <span className="text-slate-500">hook: {snap.hook_style}</span>
                              ) : null}
                            </div>
                            <p className="mt-1 text-sm font-semibold text-slate-900">{snap.title}</p>
                            <p className="mt-1 text-xs text-slate-600">
                              {snap.impressions.toLocaleString()} impressions · {snap.reactions} reactions ·{" "}
                              {snap.comments} comments · {snap.reposts} reposts · {snap.clicks} clicks
                            </p>
                            {snap.audience_notes ? (
                              <p className="mt-1 text-xs text-slate-700 italic">
                                Audience note: &ldquo;{snap.audience_notes}&rdquo;
                              </p>
                            ) : null}
                          </div>

                          <button
                            type="button"
                            onClick={() => void handleDeleteSnapshot(snap.id)}
                            className="rounded-lg border border-rose-200 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50"
                          >
                            Remove
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>
          ) : null}

          {activeTab === "import" ? (
            <div className="grid gap-6 lg:grid-cols-2">
              <form
                onSubmit={handleSaveSnapshot}
                className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
              >
                <h2 className="text-base font-semibold text-slate-900">Record Post Performance Snapshot</h2>

                {data.recentPublications.length > 0 ? (
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Link Published Post (optional)
                    </label>
                    <select
                      value={publicationId}
                      onChange={(e) => handleSelectPublication(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-2 text-xs"
                    >
                      <option value="">-- Standalone / external LinkedIn post --</option>
                      {data.recentPublications.map((pub) => (
                        <option key={pub.id} value={pub.id}>
                          {(pub.source_title || "LinkedIn Post").slice(0, 70)} ({pub.publish_status})
                        </option>
                      ))}
                    </select>
                  </div>
                ) : null}

                {data.projects.length > 0 ? (
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Link Studio Project (optional)
                    </label>
                    <select
                      value={projectId}
                      onChange={(e) => handleSelectProject(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-2 text-xs"
                    >
                      <option value="">-- None --</option>
                      {data.projects.map((proj) => (
                        <option key={proj.id} value={proj.id}>
                          {proj.title.slice(0, 70)}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : null}

                <div>
                  <label className="block text-xs font-medium text-slate-700">Post Title</label>
                  <input
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g., Why Evals Beat Vibes in Agent Rollouts"
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700">Format</label>
                    <select
                      value={format}
                      onChange={(e) => setFormat(e.target.value as AnalyticsFormat)}
                      className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-2 text-xs"
                    >
                      {ANALYTICS_FORMATS.map((fmt) => (
                        <option key={fmt} value={fmt}>
                          {fmt}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700">Topic</label>
                    <input
                      value={topic}
                      onChange={(e) => setTopic(e.target.value)}
                      placeholder="AI Reliability"
                      className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700">Hook Style</label>
                    <select
                      value={hookStyle}
                      onChange={(e) => setHookStyle(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-2 text-xs"
                    >
                      {HOOK_STYLES.map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-5 gap-2">
                  {[
                    { label: "Impressions", val: impressions, set: setImpressions },
                    { label: "Reactions", val: reactions, set: setReactions },
                    { label: "Comments", val: comments, set: setComments },
                    { label: "Reposts", val: reposts, set: setReposts },
                    { label: "Clicks", val: clicks, set: setClicks },
                  ].map((field) => (
                    <div key={field.label}>
                      <label className="block text-[11px] font-medium text-slate-700">{field.label}</label>
                      <input
                        type="number"
                        min={0}
                        value={field.val}
                        onChange={(e) => field.set(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs"
                      />
                    </div>
                  ))}
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Audience Response Notes
                  </label>
                  <textarea
                    rows={3}
                    value={audienceNotes}
                    onChange={(e) => setAudienceNotes(e.target.value)}
                    placeholder="What questions did readers ask in the comments? Who engaged?"
                    className="mt-1 w-full rounded-lg border border-slate-200 p-2.5 text-xs"
                  />
                </div>

                <button
                  type="submit"
                  disabled={savingSnapshot}
                  className="w-full rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:bg-slate-300"
                >
                  {savingSnapshot ? "Saving Snapshot…" : "Save Metrics Snapshot"}
                </button>
              </form>

              <form
                onSubmit={handleImportCsv}
                className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-semibold text-slate-900">Bulk Import LinkedIn CSV</h2>
                  <button
                    type="button"
                    onClick={() => setCsvText(SAMPLE_CSV)}
                    className="text-xs font-medium text-indigo-600 hover:underline"
                  >
                    Fill CSV Headers
                  </button>
                </div>
                <p className="text-xs text-slate-500">
                  Paste CSV or tab-separated LinkedIn metrics containing at least <code>title</code> and{" "}
                  <code>impressions</code> columns (up to 50 rows per import).
                </p>

                <textarea
                  required
                  rows={11}
                  value={csvText}
                  onChange={(e) => setCsvText(e.target.value)}
                  placeholder={SAMPLE_CSV}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-800 focus:border-indigo-500 focus:bg-white focus:outline-none"
                />

                <button
                  type="submit"
                  disabled={importingCsv || !csvText.trim()}
                  className="w-full rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:bg-slate-300"
                >
                  {importingCsv ? "Importing CSV…" : "Import CSV Snapshots"}
                </button>
              </form>
            </div>
          ) : null}

          {activeTab === "recommendations" ? (
            <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                <div className="flex-1">
                  <h2 className="text-base font-semibold text-slate-900">
                    AI Future Content Recommendations
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Synthesizes next-week topics, formats, and hook tests grounded strictly in your verified metrics.
                  </p>
                  <input
                    value={focusGoal}
                    onChange={(e) => setFocusGoal(e.target.value)}
                    placeholder="Optional growth objective (e.g., more technical comments or newsletter signups)"
                    className="mt-3 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <button
                  type="button"
                  disabled={generatingRecs}
                  onClick={() => void handleGenerateRecommendations()}
                  className="shrink-0 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:bg-slate-300"
                >
                  {generatingRecs ? "Analysing Data…" : "Generate Recommendations"}
                </button>
              </div>

              {recommendations ? (
                <div className="mt-4 space-y-4 border-t border-slate-100 pt-4">
                  <div className="rounded-xl bg-slate-50 p-4">
                    <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Executive Readout
                    </div>
                    <p className="mt-1 text-sm text-slate-800">{recommendations.executiveReadout}</p>
                  </div>

                  <div className="grid gap-4 md:grid-cols-3">
                    <div className="rounded-xl border border-slate-100 p-4">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-indigo-700">
                        Double-Down Topics
                      </h3>
                      <ul className="mt-2 list-disc space-y-1.5 pl-4 text-xs text-slate-700">
                        {recommendations.doubleDownTopics.map((t, idx) => (
                          <li key={idx}>{t}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="rounded-xl border border-slate-100 p-4">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-indigo-700">
                        Format Guidance
                      </h3>
                      <ul className="mt-2 list-disc space-y-1.5 pl-4 text-xs text-slate-700">
                        {recommendations.formatGuidance.map((t, idx) => (
                          <li key={idx}>{t}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="rounded-xl border border-slate-100 p-4">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-indigo-700">
                        Hook Experiments
                      </h3>
                      <ul className="mt-2 list-disc space-y-1.5 pl-4 text-xs text-slate-700">
                        {recommendations.hookExperiments.map((t, idx) => (
                          <li key={idx}>{t}</li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-200 bg-indigo-50 p-4">
                    <div>
                      <div className="text-xs font-semibold uppercase text-indigo-800">Next Week Focus</div>
                      <p className="mt-0.5 text-sm font-medium text-indigo-950">
                        {recommendations.nextWeekFocus}
                      </p>
                    </div>
                    <Link
                      href="/studio"
                      className="rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                    >
                      Launch in Content Studio
                    </Link>
                  </div>
                </div>
              ) : null}
            </section>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

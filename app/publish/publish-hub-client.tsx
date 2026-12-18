"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
  groupCalendarByDate,
  STUDIO_CALENDAR_FORMATS,
  STUDIO_CALENDAR_STATUSES,
  type StudioCalendarFormat,
  type StudioCalendarItem,
  type StudioCalendarStatus,
} from "@/lib/studio/publish/domain";
import { deliverableToMarkdown, parseDeliverablePayload } from "@/lib/studio/creation/domain";
import type { StudioDeliverableFormat } from "@/lib/studio/projects-domain";

type QueueItem = {
  id: string;
  projectId: string;
  projectTitle: string;
  format: string;
  title: string;
  status: string;
  updatedAt: string;
  payload: Record<string, unknown> | null;
  snapshot:
    | {
        supported: true;
        format: string;
        title: string;
        commentary: string;
        summaryNote: string;
      }
    | {
        supported: false;
        format: string;
        reason: string;
        handoffLabel: string;
        handoffHref: string;
      };
};

type PublicationRow = {
  id: string;
  source_title: string | null;
  source_url: string | null;
  post_text: string;
  linkedin_post_id: string | null;
  publish_status: string;
  published_at: string | null;
  created_at: string;
};

type VideoExportRow = {
  id: string;
  title: string;
  caption: string | null;
  export_format: string | null;
  file_size_bytes: number | null;
  created_at: string;
};

type DraftRow = {
  id: string;
  title: string | null;
  content: string;
  source_url: string | null;
  status: string;
  updated_at: string;
};

type PublishHubData = {
  linkedinConnected: boolean;
  queue: QueueItem[];
  publications: PublicationRow[];
  videoExports: VideoExportRow[];
  drafts: DraftRow[];
  calendarItems: StudioCalendarItem[];
  calendarMigrationPending: boolean;
};

const FORMAT_STATUS_COLORS: Record<string, string> = {
  published: "bg-emerald-50 text-emerald-700 border-emerald-200",
  approved: "bg-indigo-50 text-indigo-700 border-indigo-200",
  scheduled: "bg-sky-50 text-sky-700 border-sky-200",
  ready: "bg-teal-50 text-teal-700 border-teal-200",
  planned: "bg-slate-100 text-slate-700 border-slate-200",
  draft: "bg-amber-50 text-amber-800 border-amber-200",
  publishing: "bg-blue-50 text-blue-700 border-blue-200",
  uncertain: "bg-orange-50 text-orange-800 border-orange-200",
  failed: "bg-rose-50 text-rose-700 border-rose-200",
  cancelled: "bg-slate-100 text-slate-500 border-slate-200",
};

function todayIsoDate(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function downloadTextFile(filename: string, contents: string) {
  const blob = new Blob([contents], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export default function PublishHubClient() {
  const [data, setData] = useState<PublishHubData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [activeTab, setActiveTab] = useState<"queue" | "calendar" | "history">("queue");

  // Queue editing / publishing states
  const [editedText, setEditedText] = useState<Record<string, string>>({});
  const [sourceUrlMap, setSourceUrlMap] = useState<Record<string, string>>({});
  const [publishingId, setPublishingId] = useState<string | null>(null);

  // Calendar creation form
  const [calTitle, setCalTitle] = useState("");
  const [calFormat, setCalFormat] = useState<StudioCalendarFormat>("text");
  const [calDate, setCalDate] = useState(todayIsoDate);
  const [calTime, setCalTime] = useState("09:00");
  const [calStatus, setCalStatus] = useState<StudioCalendarStatus>("planned");
  const [calDeliverableId, setCalDeliverableId] = useState("");
  const [calProjectId, setCalProjectId] = useState("");
  const [calNotes, setCalNotes] = useState("");
  const [savingCal, setSavingCal] = useState(false);

  const loadPublishData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/studio/publish", { cache: "no-store" });
      const json = (await response.json()) as PublishHubData & { error?: string };
      if (!response.ok) {
        throw new Error(json.error || "Could not load Publish Hub.");
      }
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load Publish Hub.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPublishData();
  }, [loadPublishData]);

  const calendarGroups = useMemo(
    () => groupCalendarByDate(data?.calendarItems ?? []),
    [data?.calendarItems],
  );

  async function handlePublishDeliverable(item: QueueItem) {
    if (!item.snapshot.supported) return;
    const textToPublish = (editedText[item.id] ?? item.snapshot.commentary).trim();
    if (!textToPublish) {
      setError("Post commentary cannot be empty.");
      return;
    }

    const confirmed = window.confirm(
      `Publish "${item.title}" (${item.format}) to your connected LinkedIn account now?\n\nReview carefully — this action submits directly to LinkedIn.`,
    );
    if (!confirmed) return;

    setPublishingId(item.id);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/studio/publish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          deliverableId: item.id,
          commentary: textToPublish,
          sourceUrl: sourceUrlMap[item.id] || undefined,
          approved: true,
        }),
      });
      const json = (await response.json()) as {
        ok?: boolean;
        id?: string | null;
        ideaMarkedUsed?: boolean;
        warning?: string | null;
        error?: string;
      };
      if (!response.ok) {
        throw new Error(json.error || "LinkedIn publish failed.");
      }
      setNotice(
        json.warning ||
          `Published "${item.title}" to LinkedIn${json.id ? ` (ID: ${json.id})` : ""}${
            json.ideaMarkedUsed ? " and marked its Idea Radar discovery used." : "."
          }`,
      );
      await loadPublishData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "LinkedIn publish failed.");
    } finally {
      setPublishingId(null);
    }
  }

  function prefillCalendarFromQueue(item: QueueItem) {
    setCalTitle(item.title);
    const matchedFormat = STUDIO_CALENDAR_FORMATS.includes(item.format as StudioCalendarFormat)
      ? (item.format as StudioCalendarFormat)
      : "text";
    setCalFormat(matchedFormat);
    setCalDeliverableId(item.id);
    setCalProjectId(item.projectId);
    setCalStatus(item.status === "approved" ? "approved" : "ready");
    setActiveTab("calendar");
    setNotice(`Loaded "${item.title}" into the Content Calendar scheduler.`);
  }

  async function handleCreateCalendarItem(event: FormEvent) {
    event.preventDefault();
    setSavingCal(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/studio/calendar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: calTitle,
          format: calFormat,
          scheduledDate: calDate,
          scheduledTime: calTime,
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata",
          status: calStatus,
          deliverableId: calDeliverableId || null,
          projectId: calProjectId || null,
          notes: calNotes,
        }),
      });
      const json = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(json.error || "Could not add calendar entry.");
      }
      setCalTitle("");
      setCalNotes("");
      setCalDeliverableId("");
      setCalProjectId("");
      setNotice("Scheduled human-approved slot on your Studio Content Calendar.");
      await loadPublishData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add calendar entry.");
    } finally {
      setSavingCal(false);
    }
  }

  async function handleUpdateCalendarStatus(id: string, status: StudioCalendarStatus) {
    setError("");
    try {
      const response = await fetch("/api/studio/calendar", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, status }),
      });
      const json = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(json.error || "Could not update calendar status.");
      await loadPublishData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update calendar status.");
    }
  }

  async function handleDeleteCalendarItem(id: string) {
    setError("");
    try {
      const response = await fetch(`/api/studio/calendar?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      const json = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(json.error || "Could not remove calendar entry.");
      await loadPublishData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove calendar entry.");
    }
  }

  function handleExportQueueItem(item: QueueItem) {
    if (item.payload && STUDIO_CALENDAR_FORMATS.includes(item.format as StudioCalendarFormat)) {
      const parsed = parseDeliverablePayload(
        item.format as StudioDeliverableFormat,
        item.payload,
        item.projectTitle,
      );
      const md = deliverableToMarkdown(item.title, parsed);
      downloadTextFile(`${item.title.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "deliverable"}.md`, md);
      return;
    }
    if (item.snapshot.supported) {
      downloadTextFile(
        `${item.title.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "post"}.txt`,
        item.snapshot.commentary,
      );
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
      <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
            PostCraft Studio · Publish
          </p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">
            Publish Hub & Content Calendar
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Human-approved LinkedIn publishing, deliverable scheduling, exports, and audit history.
            Automated unattended posting is permanently disabled.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-medium ${
              data?.linkedinConnected
                ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                : "border-amber-200 bg-amber-50 text-amber-800"
            }`}
          >
            {data?.linkedinConnected ? "LinkedIn Session Active" : "LinkedIn Not Connected"}
          </span>
          <Link
            href="/workspace"
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            Legacy Workspace
          </Link>
        </div>
      </div>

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

      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {[
          { id: "queue" as const, label: `Publishing Queue (${data?.queue.length ?? 0})` },
          { id: "calendar" as const, label: `Content Calendar (${data?.calendarItems.length ?? 0})` },
          {
            id: "history" as const,
            label: `History & Exports (${(data?.publications.length ?? 0) + (data?.videoExports.length ?? 0)})`,
          },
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

      {loading && !data ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          Loading Studio deliverables, calendar slots, and publication history…
        </div>
      ) : null}

      {data && activeTab === "queue" ? (
        <section className="space-y-4">
          {data.queue.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
              <p className="text-sm font-medium text-slate-800">No Studio deliverables yet.</p>
              <p className="mt-1 text-xs text-slate-500">
                Create and approve deliverables inside Content Studio, then return here to schedule or publish.
              </p>
              <Link
                href="/create"
                className="mt-4 inline-flex rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                Open Content Studio
              </Link>
            </div>
          ) : (
            data.queue.map((item) => {
              const currentText = item.snapshot.supported
                ? editedText[item.id] ?? item.snapshot.commentary
                : "";
              const badgeClass =
                FORMAT_STATUS_COLORS[item.status] ?? "bg-slate-100 text-slate-700 border-slate-200";
              const canDirectPublish =
                item.snapshot.supported &&
                (item.status === "approved" || item.status === "scheduled") &&
                data.linkedinConnected;

              return (
                <article
                  key={item.id}
                  className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold uppercase text-slate-700">
                          {item.format}
                        </span>
                        <span className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${badgeClass}`}>
                          {item.status}
                        </span>
                        <span className="text-xs text-slate-500">{item.projectTitle}</span>
                      </div>
                      <h2 className="mt-2 text-base font-semibold text-slate-900">{item.title}</h2>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/studio/${item.projectId}`}
                        className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        Edit in Studio
                      </Link>
                      <button
                        type="button"
                        onClick={() => prefillCalendarFromQueue(item)}
                        className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        Schedule Slot
                      </button>
                      <button
                        type="button"
                        onClick={() => handleExportQueueItem(item)}
                        className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        Export .md
                      </button>
                    </div>
                  </div>

                  {item.snapshot.supported ? (
                    <div className="mt-4 space-y-3">
                      <p className="text-xs text-slate-500">{item.snapshot.summaryNote}</p>
                      <textarea
                        value={currentText}
                        onChange={(e) =>
                          setEditedText((prev) => ({ ...prev, [item.id]: e.target.value }))
                        }
                        rows={5}
                        className="w-full rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-sm text-slate-800 focus:border-indigo-500 focus:bg-white focus:outline-none"
                      />
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <input
                          type="url"
                          placeholder="Optional canonical source URL for duplicate guard"
                          value={sourceUrlMap[item.id] ?? ""}
                          onChange={(e) =>
                            setSourceUrlMap((prev) => ({ ...prev, [item.id]: e.target.value }))
                          }
                          className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-700 sm:max-w-sm"
                        />
                        <div className="flex items-center gap-3">
                          <span className="text-xs text-slate-500">{currentText.length} / 3000 chars</span>
                          <button
                            type="button"
                            disabled={!canDirectPublish || publishingId === item.id}
                            onClick={() => void handlePublishDeliverable(item)}
                            className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-300"
                          >
                            {publishingId === item.id
                              ? "Publishing…"
                              : item.status === "published"
                                ? "Already Published"
                                : item.status === "draft"
                                  ? "Approve in Studio First"
                                  : !data.linkedinConnected
                                    ? "Connect LinkedIn First"
                                    : "Approve & Publish to LinkedIn"}
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
                      <p className="text-xs text-slate-600">{item.snapshot.reason}</p>
                      <Link
                        href={item.snapshot.handoffHref}
                        className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                      >
                        {item.snapshot.handoffLabel}
                      </Link>
                    </div>
                  )}
                </article>
              );
            })
          )}
        </section>
      ) : null}

      {data && activeTab === "calendar" ? (
        <section className="grid gap-6 lg:grid-cols-3">
          <form
            onSubmit={handleCreateCalendarItem}
            className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-1"
          >
            <div>
              <h2 className="text-base font-semibold text-slate-900">Schedule Content Slot</h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Track planned and approved dates. Publishing still requires your explicit click.
              </p>
            </div>

            {data.calendarMigrationPending ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                Stage 6 SQL migration (<code>20261218160000_publishing_and_engagement.sql</code>) is awaiting database approval.
              </div>
            ) : null}

            <div>
              <label className="block text-xs font-medium text-slate-700">Slot Title</label>
              <input
                required
                value={calTitle}
                onChange={(e) => setCalTitle(e.target.value)}
                placeholder="e.g., Agent Evals Carousel"
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700">Format</label>
                <select
                  value={calFormat}
                  onChange={(e) => setCalFormat(e.target.value as StudioCalendarFormat)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-2 text-sm"
                >
                  {STUDIO_CALENDAR_FORMATS.map((fmt) => (
                    <option key={fmt} value={fmt}>
                      {fmt}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Status</label>
                <select
                  value={calStatus}
                  onChange={(e) => setCalStatus(e.target.value as StudioCalendarStatus)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-2 text-sm"
                >
                  {STUDIO_CALENDAR_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700">Date</label>
                <input
                  type="date"
                  required
                  value={calDate}
                  onChange={(e) => setCalDate(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Time (24h)</label>
                <input
                  type="time"
                  required
                  value={calTime}
                  onChange={(e) => setCalTime(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-2 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">Notes</label>
              <textarea
                rows={3}
                value={calNotes}
                onChange={(e) => setCalNotes(e.target.value)}
                placeholder="Editorial checklist or reminder…"
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={savingCal}
              className="w-full rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:bg-slate-300"
            >
              {savingCal ? "Saving Slot…" : "Add to Content Calendar"}
            </button>
          </form>

          <div className="space-y-4 lg:col-span-2">
            {calendarGroups.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
                No scheduled calendar slots yet. Add a slot or pick a deliverable from the queue.
              </div>
            ) : (
              calendarGroups.map((group) => (
                <div key={group.date} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <h3 className="text-sm font-bold text-slate-900">{group.date}</h3>
                  <div className="mt-3 space-y-2.5">
                    {group.items.map((slot) => (
                      <div
                        key={slot.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50 p-3"
                      >
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-semibold text-slate-600">
                              {slot.scheduled_time} ({slot.timezone})
                            </span>
                            <span className="rounded bg-white px-2 py-0.5 text-xs font-medium uppercase text-slate-700 border border-slate-200">
                              {slot.format}
                            </span>
                            <span
                              className={`rounded-full border px-2 py-0.5 text-xs font-medium ${
                                FORMAT_STATUS_COLORS[slot.status] ?? "bg-slate-100 text-slate-700"
                              }`}
                            >
                              {slot.status}
                            </span>
                          </div>
                          <p className="mt-1 text-sm font-medium text-slate-900">{slot.title}</p>
                          {slot.notes ? <p className="mt-0.5 text-xs text-slate-600">{slot.notes}</p> : null}
                        </div>

                        <div className="flex items-center gap-2">
                          <select
                            aria-label={`Update status for ${slot.title}`}
                            value={slot.status}
                            onChange={(e) =>
                              void handleUpdateCalendarStatus(slot.id, e.target.value as StudioCalendarStatus)
                            }
                            className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs"
                          >
                            {STUDIO_CALENDAR_STATUSES.map((st) => (
                              <option key={st} value={st}>
                                {st}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => void handleDeleteCalendarItem(slot.id)}
                            className="rounded-lg border border-rose-200 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50"
                          >
                            Remove
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      ) : null}

      {data && activeTab === "history" ? (
        <section className="space-y-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-base font-semibold text-slate-900">LinkedIn Publications</h2>
            {data.publications.length === 0 ? (
              <p className="mt-3 text-sm text-slate-500">No LinkedIn publication records yet.</p>
            ) : (
              <div className="mt-4 space-y-3">
                {data.publications.map((pub) => (
                  <div
                    key={pub.id}
                    className="rounded-xl border border-slate-100 bg-slate-50 p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-900">
                        {pub.source_title || "LinkedIn Post"}
                      </span>
                      <div className="flex items-center gap-2">
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                            FORMAT_STATUS_COLORS[pub.publish_status] ?? "bg-slate-100 text-slate-700"
                          }`}
                        >
                          {pub.publish_status}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            downloadTextFile(
                              `publication-${pub.id.slice(0, 8)}.txt`,
                              pub.post_text,
                            )
                          }
                          className="rounded border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-100"
                        >
                          Export .txt
                        </button>
                      </div>
                    </div>
                    <p className="mt-2 whitespace-pre-line text-xs text-slate-600 line-clamp-4">
                      {pub.post_text}
                    </p>
                    <p className="mt-2 text-[11px] text-slate-400">
                      {pub.published_at ? `Published: ${new Date(pub.published_at).toLocaleString()}` : `Created: ${new Date(pub.created_at).toLocaleString()}`}
                      {pub.linkedin_post_id ? ` · LinkedIn ID: ${pub.linkedin_post_id}` : ""}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="grid gap-6 md:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-base font-semibold text-slate-900">Legacy Drafts ({data.drafts.length})</h2>
              <div className="mt-3 space-y-2.5">
                {data.drafts.length === 0 ? (
                  <p className="text-sm text-slate-500">No workspace drafts found.</p>
                ) : (
                  data.drafts.map((draft) => (
                    <div key={draft.id} className="rounded-xl border border-slate-100 bg-slate-50 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-800">
                          {draft.title || "Untitled draft"}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            downloadTextFile(`draft-${draft.id.slice(0, 8)}.md`, draft.content)
                          }
                          className="text-xs font-medium text-indigo-600 hover:underline"
                        >
                          Export
                        </button>
                      </div>
                      <p className="mt-1 text-xs text-slate-600 line-clamp-2">{draft.content}</p>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-base font-semibold text-slate-900">
                Story Studio Video Exports ({data.videoExports.length})
              </h2>
              <div className="mt-3 space-y-2.5">
                {data.videoExports.length === 0 ? (
                  <p className="text-sm text-slate-500">No video MP4 exports recorded yet.</p>
                ) : (
                  data.videoExports.map((vid) => (
                    <div key={vid.id} className="rounded-xl border border-slate-100 bg-slate-50 p-3">
                      <p className="text-xs font-semibold text-slate-800">{vid.title}</p>
                      <p className="mt-1 text-[11px] text-slate-500">
                        {(vid.export_format || "mp4").toUpperCase()} ·{" "}
                        {vid.file_size_bytes ? `${Math.round(vid.file_size_bytes / 1024)} KB` : "Render stored"} ·{" "}
                        {new Date(vid.created_at).toLocaleDateString()}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </section>
      ) : null}
    </div>
  );
}

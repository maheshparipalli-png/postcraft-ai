"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import {
  DELIVERABLE_FORMAT_METADATA,
  STUDIO_PROJECT_STATUSES,
  type StudioProjectStatus,
} from "@/lib/studio/projects-domain";

type ProjectSummary = {
  id: string;
  title: string;
  topic: string;
  source_kind: string;
  status: StudioProjectStatus;
  summary: string;
  updated_at: string;
};

type ProjectDetail = ProjectSummary & {
  sources: Array<{
    id: string;
    url: string | null;
    title: string;
    publisher: string;
    content_source: string;
    extracted_text: string;
    verified: boolean;
  }>;
  deliverables: Array<{
    id: string;
    format: string;
    title: string;
    status: string;
    updated_at: string;
  }>;
};

export default function StudioClient({ initialProjectId }: { initialProjectId: string | null }) {
  const router = useRouter();
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [selectedProject, setSelectedProject] = useState<ProjectDetail | null>(null);
  const [migrationPending, setMigrationPending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [newTitle, setNewTitle] = useState("");
  const [newUrl, setNewUrl] = useState("");
  const [newSummary, setNewSummary] = useState("");
  const [creating, setCreating] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  async function refreshProjects() {
    const res = await fetch("/api/studio/projects", { cache: "no-store" });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || "Could not load Studio projects.");
    setMigrationPending(Boolean(data.migrationPending));
    setProjects(Array.isArray(data.projects) ? data.projects : []);
  }

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        await refreshProjects();
        if (initialProjectId) {
          const detailRes = await fetch(`/api/studio/projects/${encodeURIComponent(initialProjectId)}`, { cache: "no-store" });
          const detailData = await detailRes.json();
          if (!detailRes.ok) throw new Error(detailData?.error || "Could not open project.");
          if (active) setSelectedProject(detailData.project as ProjectDetail);
        } else if (active) {
          setSelectedProject(null);
        }
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : "Could not load Studio.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, [initialProjectId]);

  async function handleCreateProject(event: FormEvent) {
    event.preventDefault();
    setError("");
    setCreating(true);
    try {
      const res = await fetch("/api/studio/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: newTitle, sourceUrl: newUrl, summary: newSummary }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Could not create project.");
      router.push(`/studio/${data.project.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create project.");
    } finally {
      setCreating(false);
    }
  }

  async function handleStatusChange(nextStatus: StudioProjectStatus) {
    if (!selectedProject) return;
    setUpdatingStatus(true);
    setError("");
    try {
      const res = await fetch(`/api/studio/projects/${encodeURIComponent(selectedProject.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Could not update status.");
      setSelectedProject({ ...selectedProject, status: data.project.status });
      setProjects((prev) => prev.map((item) => (item.id === selectedProject.id ? { ...item, status: data.project.status } : item)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update status.");
    } finally {
      setUpdatingStatus(false);
    }
  }

  return (
    <main className="mx-auto max-w-7xl px-5 py-8 sm:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-neutral-300 pb-6">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-neutral-500">Create · Unified Content Studio</p>
          <h1 className="mt-2 font-serif text-3xl font-semibold text-neutral-950">
            {selectedProject ? selectedProject.title : "One Idea, Multiple LinkedIn Formats"}
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-neutral-600">
            Keep your source material, verified perspective, and format deliverables organized under one shared project.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/settings/brand" className="rounded-full border border-neutral-300 bg-white px-4 py-2 text-xs font-medium text-neutral-800 hover:border-neutral-900">
            Brand &amp; Voice
          </Link>
          {selectedProject && (
            <Link href="/studio" className="rounded-full bg-neutral-900 px-4 py-2 text-xs font-medium text-white hover:bg-neutral-800">
              + New Project
            </Link>
          )}
        </div>
      </div>

      {migrationPending && (
        <div className="mt-6 rounded-2xl border border-amber-300 bg-amber-50 px-5 py-4 text-sm text-amber-950">
          Studio project persistence requires migration <code>20261218103000_studio_foundation.sql</code>. Meanwhile, all format studios below remain directly available.
        </div>
      )}

      {error && (
        <div className="mt-6 rounded-2xl border border-red-300 bg-red-50 px-5 py-4 text-sm text-red-900">{error}</div>
      )}

      <div className="mt-8 grid gap-6 lg:grid-cols-12">
        <aside className="rounded-2xl border border-neutral-300 bg-white p-5 lg:col-span-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-[0.16em] text-neutral-500">Projects</h2>
            <Link href="/home" className="text-xs font-medium text-neutral-700 underline">Home</Link>
          </div>
          {loading ? (
            <p className="mt-4 text-sm text-neutral-500">Loading…</p>
          ) : !projects.length ? (
            <p className="mt-4 text-sm text-neutral-600">No projects saved yet.</p>
          ) : (
            <ul className="mt-3 grid gap-2">
              {projects.map((item) => {
                const active = selectedProject?.id === item.id;
                return (
                  <li key={item.id}>
                    <Link
                      href={`/studio/${item.id}`}
                      className={active
                        ? "block rounded-xl bg-neutral-900 px-3.5 py-2.5 text-white"
                        : "block rounded-xl border border-neutral-200 bg-[#faf9f6] px-3.5 py-2.5 text-neutral-800 hover:border-neutral-400"}
                    >
                      <div className="truncate text-sm font-medium">{item.title}</div>
                      <div className={active ? "mt-0.5 text-[11px] text-neutral-300" : "mt-0.5 text-[11px] text-neutral-500"}>
                        {item.source_kind} · {item.status}
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </aside>

        <section className="grid gap-6 lg:col-span-8">
          {selectedProject ? (
            <>
              <div className="rounded-2xl border border-neutral-300 bg-white p-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-neutral-500">Project Source &amp; State</span>
                    <h2 className="mt-1 font-serif text-xl font-semibold text-neutral-950">{selectedProject.topic || selectedProject.title}</h2>
                  </div>
                  <label className="flex items-center gap-2 text-xs font-medium text-neutral-700">
                    Status
                    <select
                      value={selectedProject.status}
                      disabled={updatingStatus}
                      onChange={(e) => void handleStatusChange(e.target.value as StudioProjectStatus)}
                      className="rounded-lg border border-neutral-300 bg-[#faf9f6] px-3 py-1.5 text-xs font-medium text-neutral-900"
                    >
                      {STUDIO_PROJECT_STATUSES.map((status) => (
                        <option key={status} value={status}>{status}</option>
                      ))}
                    </select>
                  </label>
                </div>

                {selectedProject.summary && (
                  <p className="mt-3 whitespace-pre-wrap rounded-xl bg-[#faf9f6] p-4 text-sm text-neutral-700">
                    {selectedProject.summary}
                  </p>
                )}

                {selectedProject.sources.length > 0 && (
                  <div className="mt-4 border-t border-neutral-200 pt-4">
                    <div className="text-xs font-semibold uppercase tracking-[0.14em] text-neutral-500">Attached Sources</div>
                    <ul className="mt-2 grid gap-2">
                      {selectedProject.sources.map((src) => (
                        <li key={src.id} className="rounded-xl border border-neutral-200 px-3.5 py-2.5 text-xs text-neutral-700">
                          <div className="font-semibold text-neutral-900">{src.title}</div>
                          <div className="mt-0.5 text-neutral-500">{src.publisher} · {src.content_source}{src.verified ? " · Verified" : ""}</div>
                          {src.url && <div className="mt-1 truncate text-neutral-600">{src.url}</div>}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              <div className="rounded-2xl border border-neutral-300 bg-white p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-serif text-xl font-semibold text-neutral-950">Multi-Format Production Matrix</h2>
                  <span className="text-xs text-neutral-500">Launch active tools directly or queue Stage 4 formats</span>
                </div>
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  {DELIVERABLE_FORMAT_METADATA.map((item) => (
                    <div key={item.format} className="flex flex-col justify-between rounded-xl border border-neutral-200 bg-[#faf9f6] p-4">
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-neutral-950">{item.label}</span>
                          <span className={item.availableNow ? "rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800" : "rounded-full bg-neutral-200 px-2 py-0.5 text-[10px] font-semibold text-neutral-600"}>
                            {item.stageTag}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-neutral-600">{item.shortDescription}</p>
                      </div>
                      <div className="mt-3">
                        <Link
                          href={item.launchHref}
                          className="inline-block rounded-full border border-neutral-300 bg-white px-3.5 py-1.5 text-xs font-medium text-neutral-800 hover:border-neutral-900"
                        >
                          {item.availableNow ? `Open ${item.label} →` : `Preview Workspace (${item.stageTag})`}
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          ) : (
            <div className="rounded-2xl border border-neutral-300 bg-white p-6">
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-neutral-500">New Project Intake</p>
              <h2 className="mt-1 font-serif text-xl font-semibold text-neutral-950">Create a Unified Content Project</h2>
              <form onSubmit={handleCreateProject} className="mt-4 grid gap-3">
                <input
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="Project title or thesis"
                  className="w-full rounded-xl border border-neutral-300 bg-[#faf9f6] px-4 py-2.5 text-sm text-neutral-900"
                />
                <input
                  type="url"
                  value={newUrl}
                  onChange={(e) => setNewUrl(e.target.value)}
                  placeholder="Article or YouTube URL (optional)"
                  className="w-full rounded-xl border border-neutral-300 bg-[#faf9f6] px-4 py-2.5 text-sm text-neutral-900"
                />
                <textarea
                  rows={4}
                  value={newSummary}
                  onChange={(e) => setNewSummary(e.target.value)}
                  placeholder="Paste source notes, experience, or core insights..."
                  className="w-full rounded-xl border border-neutral-300 bg-[#faf9f6] px-4 py-2.5 text-sm text-neutral-900"
                />
                <div className="flex justify-end pt-1">
                  <button
                    type="submit"
                    disabled={creating || migrationPending}
                    className="rounded-full bg-neutral-900 px-5 py-2.5 text-xs font-medium text-white hover:bg-neutral-800 disabled:opacity-50"
                  >
                    {creating ? "Creating…" : "Create Project →"}
                  </button>
                </div>
              </form>

              <div className="mt-8 border-t border-neutral-200 pt-6">
                <h3 className="text-xs font-semibold uppercase tracking-[0.16em] text-neutral-500">Direct Format Studios</h3>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  {DELIVERABLE_FORMAT_METADATA.filter((item) => item.availableNow).map((item) => (
                    <Link
                      key={item.format}
                      href={item.launchHref}
                      className="rounded-xl border border-neutral-200 bg-[#faf9f6] p-4 transition hover:border-neutral-900"
                    >
                      <div className="text-sm font-semibold text-neutral-950">{item.label} →</div>
                      <p className="mt-1 text-xs text-neutral-600">{item.shortDescription}</p>
                    </Link>
                  ))}
                </div>
              </div>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}

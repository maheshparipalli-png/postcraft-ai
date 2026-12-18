"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import {
  DELIVERABLE_FORMAT_METADATA,
  STUDIO_PROJECT_STATUSES,
  type StudioDeliverableFormat,
  type StudioProjectStatus,
} from "@/lib/studio/projects-domain";
import type { AnalyzedClaim, EditorialAngleOption } from "@/lib/studio/intelligence/domain";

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
    claims?: AnalyzedClaim[];
    verified: boolean;
  }>;
  strategy: {
    id: string;
    editorial_angles: EditorialAngleOption[];
    selected_angle: string;
    fact_gaps: string[];
    recommended_formats: StudioDeliverableFormat[];
    approved_at: string | null;
  } | null;
  deliverables: Array<{
    id: string;
    format: string;
    title: string;
    status: string;
    updated_at: string;
  }>;
};

const claimBadgeStyle: Record<string, string> = {
  verified_fact: "bg-emerald-100 text-emerald-900",
  source_opinion: "bg-sky-100 text-sky-900",
  user_perspective: "bg-violet-100 text-violet-900",
  hypothesis: "bg-amber-100 text-amber-900",
  unknown_gap: "bg-neutral-200 text-neutral-800",
};

export default function StudioClient({ initialProjectId }: { initialProjectId: string | null }) {
  const router = useRouter();
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [selectedProject, setSelectedProject] = useState<ProjectDetail | null>(null);
  const [migrationPending, setMigrationPending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [newTitle, setNewTitle] = useState("");
  const [newUrl, setNewUrl] = useState("");
  const [newSummary, setNewSummary] = useState("");
  const [creating, setCreating] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  const [analyzing, setAnalyzing] = useState(false);
  const [verifySources, setVerifySources] = useState(true);
  const [selectedAngle, setSelectedAngle] = useState("");
  const [selectedFormats, setSelectedFormats] = useState<StudioDeliverableFormat[]>(["text", "poster", "carousel"]);
  const [userPerspective, setUserPerspective] = useState("");
  const [approving, setApproving] = useState(false);

  async function refreshProjects() {
    const res = await fetch("/api/studio/projects", { cache: "no-store" });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || "Could not load Studio projects.");
    setMigrationPending(Boolean(data.migrationPending));
    setProjects(Array.isArray(data.projects) ? data.projects : []);
  }

  async function loadDetail(projectId: string) {
    const detailRes = await fetch(`/api/studio/projects/${encodeURIComponent(projectId)}`, { cache: "no-store" });
    const detailData = await detailRes.json();
    if (!detailRes.ok) throw new Error(detailData?.error || "Could not open project.");
    const detail = detailData.project as ProjectDetail;
    setSelectedProject(detail);
    setSelectedAngle(detail.strategy?.selected_angle || detail.strategy?.editorial_angles?.[0]?.angle || "");
    if (Array.isArray(detail.strategy?.recommended_formats) && detail.strategy.recommended_formats.length) {
      setSelectedFormats(detail.strategy.recommended_formats);
    }
  }

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        await refreshProjects();
        if (initialProjectId && active) {
          await loadDetail(initialProjectId);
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

  async function runIntelligence() {
    if (!selectedProject) return;
    setAnalyzing(true);
    setError("");
    setNotice("");
    try {
      const res = await fetch(`/api/studio/projects/${encodeURIComponent(selectedProject.id)}/analyze`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ verifySources }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Content Intelligence analysis failed.");
      await loadDetail(selectedProject.id);
      setNotice("Editorial analysis, evidence tags, and format recommendations updated.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Content Intelligence analysis failed.");
    } finally {
      setAnalyzing(false);
    }
  }

  function toggleFormat(format: StudioDeliverableFormat) {
    setSelectedFormats((prev) =>
      prev.includes(format) ? prev.filter((item) => item !== format) : [...prev, format],
    );
  }

  async function approveStrategy() {
    if (!selectedProject) return;
    setApproving(true);
    setError("");
    setNotice("");
    try {
      const res = await fetch(`/api/studio/projects/${encodeURIComponent(selectedProject.id)}/analyze`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          selectedAngle,
          recommendedFormats: selectedFormats,
          userPerspective,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Could not approve strategy.");
      await loadDetail(selectedProject.id);
      setUserPerspective("");
      setNotice("Editorial angle and target formats approved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not approve strategy.");
    } finally {
      setApproving(false);
    }
  }

  const allClaims = selectedProject?.sources.flatMap((src) => (Array.isArray(src.claims) ? src.claims : [])) ?? [];

  return (
    <main className="mx-auto max-w-7xl px-5 py-8 sm:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-neutral-300 pb-6">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-neutral-500">Create · Unified Content Studio</p>
          <h1 className="mt-2 font-serif text-3xl font-semibold text-neutral-950">
            {selectedProject ? selectedProject.title : "One Idea, Multiple LinkedIn Formats"}
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-neutral-600">
            Validate sources, separate verified facts from opinions and gaps, choose an editorial perspective, and coordinate multiple LinkedIn formats.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/discover/inspiration" className="rounded-full border border-neutral-300 bg-white px-4 py-2 text-xs font-medium text-neutral-800 hover:border-neutral-900">
            Inspiration Library
          </Link>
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
          Studio project persistence requires migration <code>20261218103000_studio_foundation.sql</code>.
        </div>
      )}

      {error && <div className="mt-6 rounded-2xl border border-red-300 bg-red-50 px-5 py-4 text-sm text-red-900">{error}</div>}
      {notice && <div className="mt-6 rounded-2xl border border-emerald-300 bg-emerald-50 px-5 py-4 text-sm text-emerald-900">{notice}</div>}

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
                    <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-neutral-500">1. Source Intake &amp; Grounding</span>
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
                  <ul className="mt-4 grid gap-2">
                    {selectedProject.sources.map((src) => (
                      <li key={src.id} className="rounded-xl border border-neutral-200 px-3.5 py-2.5 text-xs text-neutral-700">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-neutral-900">{src.title}</span>
                          <span className={src.verified ? "rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800" : "rounded-full bg-neutral-200 px-2 py-0.5 text-[10px] font-semibold text-neutral-700"}>
                            {src.verified ? "Verified source" : src.content_source}
                          </span>
                        </div>
                        {src.url && <div className="mt-1 truncate text-neutral-500">{src.url}</div>}
                      </li>
                    ))}
                  </ul>
                )}

                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-neutral-200 pt-4">
                  <label className="flex items-center gap-2 text-xs text-neutral-700">
                    <input
                      type="checkbox"
                      checked={verifySources}
                      onChange={(e) => setVerifySources(e.target.checked)}
                    />
                    Verify linked external article / YouTube URLs before analyzing
                  </label>
                  <button
                    type="button"
                    disabled={analyzing}
                    onClick={() => void runIntelligence()}
                    className="rounded-full bg-neutral-900 px-5 py-2 text-xs font-medium text-white hover:bg-neutral-800 disabled:opacity-50"
                  >
                    {analyzing ? "Analyzing Evidence & Angles…" : "Run Content Intelligence"}
                  </button>
                </div>
              </div>

              <div className="rounded-2xl border border-neutral-300 bg-white p-6">
                <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-neutral-500">2. Content Intelligence &amp; Strategy</span>
                <h2 className="mt-1 font-serif text-xl font-semibold text-neutral-950">Evidence Classification &amp; Editorial Perspective</h2>

                {allClaims.length > 0 && (
                  <div className="mt-4 grid gap-2">
                    <div className="text-xs font-semibold text-neutral-700">Separated Facts, Opinions &amp; Gaps</div>
                    {allClaims.map((claim, idx) => (
                      <div key={idx} className="rounded-xl border border-neutral-200 bg-[#faf9f6] p-3 text-xs">
                        <span className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold ${claimBadgeStyle[claim.category] || "bg-neutral-200 text-neutral-800"}`}>
                          {claim.category.replace("_", " ")}
                        </span>
                        <p className="mt-1.5 text-neutral-900">{claim.statement}</p>
                        <p className="mt-0.5 text-neutral-500">Ref: {claim.evidenceRef}</p>
                      </div>
                    ))}
                  </div>
                )}

                {selectedProject.strategy?.fact_gaps && selectedProject.strategy.fact_gaps.length > 0 && (
                  <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50/70 p-4">
                    <div className="text-xs font-semibold text-amber-950">Missing Evidence / Clarifying Questions (Never Invented)</div>
                    <ul className="mt-1.5 list-disc pl-4 text-xs text-amber-900">
                      {selectedProject.strategy.fact_gaps.map((gap, i) => (
                        <li key={i}>{gap}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {selectedProject.strategy?.editorial_angles && selectedProject.strategy.editorial_angles.length > 0 && (
                  <div className="mt-4 grid gap-2">
                    <div className="text-xs font-semibold text-neutral-700">Suggested Editorial Angles</div>
                    {selectedProject.strategy.editorial_angles.map((option, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setSelectedAngle(option.angle)}
                        className={selectedAngle === option.angle
                          ? "rounded-xl border-2 border-neutral-900 bg-[#faf9f6] p-3.5 text-left"
                          : "rounded-xl border border-neutral-200 bg-white p-3.5 text-left hover:border-neutral-400"}
                      >
                        <div className="text-sm font-semibold text-neutral-950">{option.angle}</div>
                        <p className="mt-1 text-xs text-neutral-700">{option.thesis}</p>
                        {option.why && <p className="mt-1 text-[11px] text-neutral-500">Why it resonates: {option.why}</p>}
                      </button>
                    ))}
                  </div>
                )}

                <div className="mt-4 grid gap-3">
                  <label className="grid gap-1 text-xs font-medium text-neutral-700">
                    Selected Editorial Angle / Thesis
                    <input
                      value={selectedAngle}
                      onChange={(e) => setSelectedAngle(e.target.value)}
                      placeholder="Run Content Intelligence or write your chosen LinkedIn perspective..."
                      className="rounded-xl border border-neutral-300 bg-[#faf9f6] px-3.5 py-2 text-sm text-neutral-900"
                    />
                  </label>
                  <label className="grid gap-1 text-xs font-medium text-neutral-700">
                    Add First-Hand Context / Clarifications (Optional)
                    <textarea
                      rows={2}
                      value={userPerspective}
                      onChange={(e) => setUserPerspective(e.target.value)}
                      placeholder="Add verified personal experience or answers to the fact gaps above..."
                      className="rounded-xl border border-neutral-300 bg-[#faf9f6] px-3.5 py-2 text-sm text-neutral-900"
                    />
                  </label>

                  <div>
                    <div className="text-xs font-medium text-neutral-700">Recommended Target Formats</div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {DELIVERABLE_FORMAT_METADATA.map((item) => {
                        const checked = selectedFormats.includes(item.format);
                        return (
                          <button
                            key={item.format}
                            type="button"
                            onClick={() => toggleFormat(item.format)}
                            className={checked
                              ? "rounded-full bg-neutral-900 px-3 py-1 text-xs font-medium text-white"
                              : "rounded-full border border-neutral-300 px-3 py-1 text-xs text-neutral-700 hover:border-neutral-900"}
                          >
                            {item.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                    <span className="text-xs text-neutral-500">
                      {selectedProject.strategy?.approved_at
                        ? `Approved ${new Date(selectedProject.strategy.approved_at).toLocaleString()}`
                        : "Approve strategy before producing deliverables"}
                    </span>
                    <button
                      type="button"
                      disabled={approving}
                      onClick={() => void approveStrategy()}
                      className="rounded-full bg-[#175c49] px-5 py-2 text-xs font-semibold text-white hover:bg-[#124737] disabled:opacity-50"
                    >
                      {approving ? "Saving Approval…" : "Approve Strategy & Lock Formats"}
                    </button>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-neutral-300 bg-white p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-serif text-xl font-semibold text-neutral-950">3. Multi-Format Production Matrix</h2>
                  <span className="text-xs text-neutral-500">Launch active tools directly or queue Stage 4 formats</span>
                </div>
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  {DELIVERABLE_FORMAT_METADATA.map((item) => {
                    const prioritized = selectedFormats.includes(item.format);
                    return (
                      <div key={item.format} className={prioritized ? "flex flex-col justify-between rounded-xl border-2 border-neutral-900 bg-[#faf9f6] p-4" : "flex flex-col justify-between rounded-xl border border-neutral-200 bg-[#faf9f6] p-4"}>
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-semibold text-neutral-950">{item.label}</span>
                            <span className={item.availableNow ? "rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800" : "rounded-full bg-neutral-200 px-2 py-0.5 text-[10px] font-semibold text-neutral-600"}>
                              {prioritized ? `${item.stageTag} · Selected` : item.stageTag}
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
                    );
                  })}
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

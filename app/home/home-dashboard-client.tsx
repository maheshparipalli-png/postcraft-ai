"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";

type DashboardData = {
  migrationPending: boolean;
  projects: Array<{
    id: string;
    title: string;
    topic: string;
    source_kind: string;
    status: string;
    summary: string;
    updated_at: string;
  }>;
  brandProfile: {
    display_name: string;
    headline: string;
    handle: string;
    audience: string;
    industry: string;
  } | null;
  seededBrandProfile: {
    displayName: string;
    handle: string;
  } | null;
  legacyDrafts: {
    posts: Array<{ id: string; title: string | null; status: string | null; updated_at: string | null; created_at: string }>;
    cardDrafts: Array<{ draft_id: string; title: string; origin: string; status: string; updated_at: string }>;
    videoProjects: Array<{ id: string; title: string; aspect_ratio: string; status: string; updated_at: string }>;
  };
  publishing: {
    publishedCount: number;
    recent: Array<{ id: string; source_title: string | null; publish_status: string; published_at: string | null; created_at: string }>;
  };
};

export default function HomeDashboardClient() {
  const router = useRouter();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [title, setTitle] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [summary, setSummary] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/studio/dashboard", { cache: "no-store" })
      .then(async (res) => {
        const payload = await res.json();
        if (!res.ok) throw new Error(payload?.error || "Could not load Studio dashboard.");
        if (active) setData(payload as DashboardData);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Could not load Studio dashboard.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  async function createProject(event: FormEvent) {
    event.preventDefault();
    setCreateError("");
    setCreating(true);
    try {
      const response = await fetch("/api/studio/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, sourceUrl, summary }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.error || "Could not create project.");
      router.push(`/studio/${payload.project.id}`);
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : "Could not create project.");
    } finally {
      setCreating(false);
    }
  }

  const brandName = data?.brandProfile?.display_name || data?.seededBrandProfile?.displayName || "";
  const brandHandle = data?.brandProfile?.handle || data?.seededBrandProfile?.handle || "";

  return (
    <main className="mx-auto max-w-6xl px-5 py-8 sm:px-8">
      <section className="flex flex-wrap items-end justify-between gap-4 border-b border-neutral-300 pb-6">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-neutral-500">PostCraft Studio · Home</p>
          <h1 className="mt-2 font-serif text-3xl font-semibold text-neutral-950">Content Command Center</h1>
          <p className="mt-2 max-w-2xl text-sm text-neutral-600">
            Start with one idea, article URL, or YouTube link and turn it into LinkedIn posts, PostCard visuals, PDF carousels, and stories.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/ideas" className="rounded-full border border-neutral-300 bg-white px-4 py-2 text-xs font-medium text-neutral-800 hover:border-neutral-900">
            Browse Idea Radar
          </Link>
          <Link href="/studio" className="rounded-full bg-neutral-900 px-4 py-2 text-xs font-medium text-white hover:bg-neutral-800">
            Open Content Studio →
          </Link>
        </div>
      </section>

      {data?.migrationPending && (
        <div className="mt-6 rounded-2xl border border-amber-300 bg-amber-50 px-5 py-4 text-sm text-amber-950">
          Stage 2 Studio tables (<code>workspaces</code>, <code>brand_profiles</code>, <code>content_projects</code>) are prepared in migration <code>20261218103000_studio_foundation.sql</code> and awaiting database apply. Existing Workspace posts, PostCard drafts, and Video projects remain active below.
        </div>
      )}

      {error && (
        <div className="mt-6 rounded-2xl border border-red-300 bg-red-50 px-5 py-4 text-sm text-red-900">
          {error}
        </div>
      )}

      <div className="mt-8 grid gap-6 lg:grid-cols-3">
        <section className="rounded-2xl border border-neutral-300 bg-white p-6 lg:col-span-2">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-neutral-500">Quick Start</p>
          <h2 className="mt-1 font-serif text-xl font-semibold text-neutral-950">Start one project from any idea or source</h2>

          <form onSubmit={createProject} className="mt-4 grid gap-3">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Working title or core thesis (optional if notes or URL provided)"
              className="w-full rounded-xl border border-neutral-300 bg-[#faf9f6] px-4 py-2.5 text-sm text-neutral-900 outline-none focus:border-neutral-900"
            />
            <input
              type="url"
              value={sourceUrl}
              onChange={(e) => setSourceUrl(e.target.value)}
              placeholder="Source article or YouTube URL (optional, https://...)"
              className="w-full rounded-xl border border-neutral-300 bg-[#faf9f6] px-4 py-2.5 text-sm text-neutral-900 outline-none focus:border-neutral-900"
            />
            <textarea
              rows={3}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="Paste your rough idea, personal experience, or source notes..."
              className="w-full rounded-xl border border-neutral-300 bg-[#faf9f6] px-4 py-2.5 text-sm text-neutral-900 outline-none focus:border-neutral-900"
            />
            {createError && <p className="text-xs font-medium text-red-700">{createError}</p>}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <span className="text-xs text-neutral-500">Saves one shared project so every format shares the same verified foundation.</span>
              <button
                type="submit"
                disabled={creating || Boolean(data?.migrationPending)}
                className="rounded-full bg-neutral-900 px-5 py-2.5 text-xs font-medium text-white hover:bg-neutral-800 disabled:opacity-50"
              >
                {creating ? "Creating project…" : "Create Studio Project →"}
              </button>
            </div>
          </form>
        </section>

        <aside className="grid gap-4">
          <div className="rounded-2xl border border-neutral-300 bg-white p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-neutral-500">Brand &amp; Voice</span>
              <Link href="/settings/brand" className="text-xs font-medium text-neutral-900 underline">Configure</Link>
            </div>
            <div className="mt-2 text-base font-semibold text-neutral-950">{brandName || "Profile not configured yet"}</div>
            <div className="mt-1 text-xs text-neutral-600">{brandHandle || "Add your LinkedIn handle, audience & tone rules"}</div>
            {data?.brandProfile?.audience && (
              <p className="mt-2 text-xs text-neutral-500">Audience: {data.brandProfile.audience}</p>
            )}
          </div>

          <div className="rounded-2xl border border-neutral-300 bg-white p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-neutral-500">LinkedIn Publishing</span>
              <Link href="/publish" className="text-xs font-medium text-neutral-900 underline">Publish Hub</Link>
            </div>
            <div className="mt-2 text-2xl font-semibold text-neutral-950">{loading ? "—" : data?.publishing.publishedCount ?? 0}</div>
            <div className="text-xs text-neutral-600">Published posts tracked in recent history</div>
          </div>
        </aside>
      </div>

      <section id="projects" className="mt-8 grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-neutral-300 bg-white p-6">
          <div className="flex items-center justify-between">
            <h2 className="font-serif text-xl font-semibold text-neutral-950">Recent Studio Projects</h2>
            <Link href="/studio" className="text-xs font-medium text-neutral-600 hover:text-neutral-950">View all</Link>
          </div>
          {loading ? (
            <p className="mt-4 text-sm text-neutral-500">Loading projects…</p>
          ) : !data?.projects.length ? (
            <p className="mt-4 text-sm text-neutral-600">No unified Studio projects yet. Start one above or launch a format directly under Create.</p>
          ) : (
            <ul className="mt-4 divide-y divide-neutral-200">
              {data.projects.map((project) => (
                <li key={project.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <Link href={`/studio/${project.id}`} className="block truncate text-sm font-medium text-neutral-950 hover:underline">
                      {project.title}
                    </Link>
                    <div className="mt-0.5 text-xs text-neutral-500">
                      {project.source_kind} · {project.status}
                    </div>
                  </div>
                  <Link href={`/studio/${project.id}`} className="shrink-0 rounded-full border border-neutral-300 px-3 py-1 text-xs font-medium text-neutral-700 hover:border-neutral-900">
                    Open
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-2xl border border-neutral-300 bg-white p-6">
          <div className="flex items-center justify-between">
            <h2 className="font-serif text-xl font-semibold text-neutral-950">Active Drafts Across Formats</h2>
            <Link href="/workspace" className="text-xs font-medium text-neutral-600 hover:text-neutral-950">Open Workspace</Link>
          </div>
          {loading ? (
            <p className="mt-4 text-sm text-neutral-500">Loading drafts…</p>
          ) : (
            <div className="mt-4 grid gap-3 text-xs text-neutral-700">
              <div className="flex items-center justify-between rounded-xl bg-[#faf9f6] px-4 py-3">
                <span>Text Writer posts ({data?.legacyDrafts.posts.length ?? 0} recent)</span>
                <Link href="/workspace" className="font-semibold text-neutral-900 underline">Manage</Link>
              </div>
              <div className="flex items-center justify-between rounded-xl bg-[#faf9f6] px-4 py-3">
                <span>PostCard V2 drafts ({data?.legacyDrafts.cardDrafts.length ?? 0} recent)</span>
                <Link href="/postcard-v2" className="font-semibold text-neutral-900 underline">Open PostCard</Link>
              </div>
              <div className="flex items-center justify-between rounded-xl bg-[#faf9f6] px-4 py-3">
                <span>Video Studio projects ({data?.legacyDrafts.videoProjects.length ?? 0} recent)</span>
                <Link href="/video" className="font-semibold text-neutral-900 underline">Open Video Studio</Link>
              </div>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}

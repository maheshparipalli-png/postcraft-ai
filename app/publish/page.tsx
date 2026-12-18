import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getBillingAccess } from "@/lib/billing/access";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Publish Hub | PostCraft Studio",
  description: "Review drafts, LinkedIn publication records, and manual publishing workflows.",
};

export const dynamic = "force-dynamic";

export default async function PublishHubPage() {
  const access = await getBillingAccess();
  if (!access.user) redirect("/login?next=/publish");
  if (!access.allowed) redirect("/billing");

  const supabase = await createClient();
  const [{ data: publications }, { data: videoPubs }, { data: drafts }] = await Promise.all([
    supabase
      .from("postcraft_publications")
      .select("id,source_title,source_url,publish_status,published_at,created_at")
      .eq("user_id", access.user.id)
      .order("created_at", { ascending: false })
      .limit(25),
    supabase
      .from("video_publications")
      .select("id,caption,status,published_at,created_at")
      .eq("user_id", access.user.id)
      .order("created_at", { ascending: false })
      .limit(15),
    supabase
      .from("posts")
      .select("id,title,status,updated_at")
      .eq("user_id", access.user.id)
      .eq("status", "draft")
      .order("updated_at", { ascending: false })
      .limit(15),
  ]);

  const pubRows = publications ?? [];
  const videoRows = videoPubs ?? [];
  const draftRows = drafts ?? [];

  return (
    <main className="mx-auto max-w-6xl px-5 py-8 sm:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-neutral-300 pb-6">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-neutral-500">Publish · Approval-Only LinkedIn Delivery</p>
          <h1 className="mt-2 font-serif text-3xl font-semibold text-neutral-950">Publish Hub &amp; History</h1>
          <p className="mt-2 max-w-2xl text-sm text-neutral-600">
            Review unpublished drafts and idempotent LinkedIn publishing history. Every post requires your explicit preview &amp; publish approval.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/workspace" className="rounded-full border border-neutral-300 bg-white px-4 py-2 text-xs font-medium text-neutral-800 hover:border-neutral-900">
            Drafts &amp; Workspace
          </Link>
          <Link href="/postcard-v2" className="rounded-full bg-neutral-900 px-4 py-2 text-xs font-medium text-white hover:bg-neutral-800">
            Open PostCard Publisher →
          </Link>
        </div>
      </div>

      <section className="mt-8 grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-neutral-300 bg-white p-6">
          <h2 className="font-serif text-xl font-semibold text-neutral-950">Ready Drafts ({draftRows.length})</h2>
          {!draftRows.length ? (
            <p className="mt-4 text-sm text-neutral-600">No text drafts queued. Write in Text Writer or start a Studio project.</p>
          ) : (
            <ul className="mt-4 divide-y divide-neutral-200">
              {draftRows.map((draft) => (
                <li key={draft.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-neutral-950">{draft.title || "Untitled draft"}</div>
                    <div className="text-xs text-neutral-500">Updated {new Date(draft.updated_at).toLocaleDateString()}</div>
                  </div>
                  <Link href="/workspace" className="rounded-full border border-neutral-300 px-3 py-1 text-xs font-medium text-neutral-700 hover:border-neutral-900">
                    Review
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-2xl border border-neutral-300 bg-white p-6">
          <h2 className="font-serif text-xl font-semibold text-neutral-950">Recent LinkedIn Publications ({pubRows.length + videoRows.length})</h2>
          {!pubRows.length && !videoRows.length ? (
            <p className="mt-4 text-sm text-neutral-600">No LinkedIn publications recorded yet.</p>
          ) : (
            <ul className="mt-4 divide-y divide-neutral-200 text-xs">
              {pubRows.map((item) => (
                <li key={item.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-neutral-950">{item.source_title || "LinkedIn post"}</div>
                    <div className="text-neutral-500">Status: {item.publish_status}</div>
                  </div>
                  <span className="shrink-0 text-neutral-500">
                    {item.published_at ? new Date(item.published_at).toLocaleDateString() : new Date(item.created_at).toLocaleDateString()}
                  </span>
                </li>
              ))}
              {videoRows.map((item) => (
                <li key={item.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-neutral-950">Video: {item.caption}</div>
                    <div className="text-neutral-500">Status: {item.status}</div>
                  </div>
                  <span className="shrink-0 text-neutral-500">
                    {item.published_at ? new Date(item.published_at).toLocaleDateString() : new Date(item.created_at).toLocaleDateString()}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </main>
  );
}

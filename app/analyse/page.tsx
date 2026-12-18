import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getBillingAccess } from "@/lib/billing/access";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Analyse | PostCraft Studio",
  description: "Honest publishing metrics and Stage 7 LinkedIn performance intelligence.",
};

export const dynamic = "force-dynamic";

export default async function AnalysePage() {
  const access = await getBillingAccess();
  if (!access.user) redirect("/login?next=/analyse");
  if (!access.allowed) redirect("/billing");

  const supabase = await createClient();
  const [{ data: pubs }, { data: posts }, { data: videoPubs }] = await Promise.all([
    supabase.from("postcraft_publications").select("id,publish_status").eq("user_id", access.user.id),
    supabase.from("posts").select("id,status").eq("user_id", access.user.id),
    supabase.from("video_publications").select("id,status").eq("user_id", access.user.id),
  ]);

  const publishedPosts = (pubs ?? []).filter((row) => row.publish_status === "published").length;
  const savedDrafts = (posts ?? []).filter((row) => row.status === "draft").length;
  const publishedVideos = (videoPubs ?? []).filter((row) => row.status === "published").length;

  return (
    <main className="mx-auto max-w-6xl px-5 py-8 sm:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-neutral-300 pb-6">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-neutral-500">Analyse · Verified Output Ledger</p>
          <h1 className="mt-2 font-serif text-3xl font-semibold text-neutral-950">Performance &amp; Growth Intelligence</h1>
          <p className="mt-2 max-w-2xl text-sm text-neutral-600">
            PostCraft never invents impressions or engagement numbers. Live verified publication counts appear below; format comparisons and imported LinkedIn analytics arrive in Stage 7.
          </p>
        </div>
        <Link href="/publish" className="rounded-full border border-neutral-300 bg-white px-4 py-2 text-xs font-medium text-neutral-800 hover:border-neutral-900">
          View Publish History
        </Link>
      </div>

      <section className="mt-8 grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-neutral-300 bg-white p-5">
          <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-neutral-500">Published Posts / Visuals</div>
          <div className="mt-2 text-3xl font-semibold text-neutral-950">{publishedPosts}</div>
        </div>
        <div className="rounded-2xl border border-neutral-300 bg-white p-5">
          <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-neutral-500">Published Videos</div>
          <div className="mt-2 text-3xl font-semibold text-neutral-950">{publishedVideos}</div>
        </div>
        <div className="rounded-2xl border border-neutral-300 bg-white p-5">
          <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-neutral-500">Active Text Drafts</div>
          <div className="mt-2 text-3xl font-semibold text-neutral-950">{savedDrafts}</div>
        </div>
      </section>
    </main>
  );
}

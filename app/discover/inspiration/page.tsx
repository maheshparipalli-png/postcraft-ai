import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getBillingAccess } from "@/lib/billing/access";

export const metadata: Metadata = {
  title: "Inspiration Library | PostCraft Studio",
  description: "Manual LinkedIn post import and structural analysis workspace (Stage 3).",
};

export const dynamic = "force-dynamic";

export default async function InspirationLibraryPage() {
  const access = await getBillingAccess();
  if (!access.user) redirect("/login?next=/discover/inspiration");
  if (!access.allowed) redirect("/billing");

  return (
    <main className="mx-auto max-w-5xl px-5 py-8 sm:px-8">
      <div className="border-b border-neutral-300 pb-6">
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-neutral-500">Discover · Manual Reference Workflow</p>
        <h1 className="mt-2 font-serif text-3xl font-semibold text-neutral-950">LinkedIn Inspiration Library</h1>
        <p className="mt-2 max-w-2xl text-sm text-neutral-600">
          Scheduled for Stage 3: manually import LinkedIn post URLs, pasted posts, screenshots, images, or PDF carousels to deconstruct hooks, structure, and CTAs without automated scraping.
        </p>
      </div>

      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        <Link href="/ideas" className="rounded-2xl border border-neutral-300 bg-white p-6 hover:border-neutral-900">
          <div className="text-sm font-semibold text-neutral-950">Open Idea Radar →</div>
          <p className="mt-1 text-xs text-neutral-600">Browse verified industry trends, story angles, and curated discoveries.</p>
        </Link>
        <Link href="/studio" className="rounded-2xl border border-neutral-300 bg-white p-6 hover:border-neutral-900">
          <div className="text-sm font-semibold text-neutral-950">Start a Project in Content Studio →</div>
          <p className="mt-1 text-xs text-neutral-600">Paste reference notes or a verified URL to coordinate multiple LinkedIn formats.</p>
        </Link>
      </div>
    </main>
  );
}

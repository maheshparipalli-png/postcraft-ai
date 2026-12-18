import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getBillingAccess } from "@/lib/billing/access";
import StudioClient from "../studio-client";

export const metadata: Metadata = {
  title: "Project Workspace | PostCraft Studio",
  description: "Manage project sources, editorial strategy, and multi-format deliverables.",
};

export const dynamic = "force-dynamic";

export default async function StudioProjectPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const access = await getBillingAccess();
  const { projectId } = await params;
  if (!access.user) redirect(`/login?next=/studio/${encodeURIComponent(projectId)}`);
  if (!access.allowed) redirect("/billing");
  return <StudioClient initialProjectId={projectId} />;
}

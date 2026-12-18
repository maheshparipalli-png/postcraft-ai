import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getBillingAccess } from "@/lib/billing/access";
import HomeDashboardClient from "./home-dashboard-client";

export const metadata: Metadata = {
  title: "Studio Home | PostCraft Studio",
  description: "Start a multi-format LinkedIn project from one idea, manage drafts, and configure Brand & Voice.",
};

export const dynamic = "force-dynamic";

export default async function StudioHomePage() {
  const access = await getBillingAccess();
  if (!access.user) redirect("/login?next=/home");
  if (!access.allowed) redirect("/billing");
  return <HomeDashboardClient />;
}

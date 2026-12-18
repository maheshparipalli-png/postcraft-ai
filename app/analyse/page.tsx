import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getBillingAccess } from "@/lib/billing/access";
import AnalyseHubClient from "./analyse-hub-client";

export const metadata: Metadata = {
  title: "Analyse & Growth Intelligence | PostCraft Studio",
  description: "Honest publishing metrics, format/topic comparisons, and data-grounded content recommendations.",
};

export const dynamic = "force-dynamic";

export default async function AnalysePage() {
  const access = await getBillingAccess();
  if (!access.user) redirect("/login?next=/analyse");
  if (!access.allowed) redirect("/billing");

  return <AnalyseHubClient />;
}

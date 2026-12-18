import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getBillingAccess } from "@/lib/billing/access";
import PublishHubClient from "./publish-hub-client";

export const metadata: Metadata = {
  title: "Publish Hub & Calendar | PostCraft Studio",
  description: "Human-approved LinkedIn publishing, content calendar, exports, and audit history.",
};

export const dynamic = "force-dynamic";

export default async function PublishHubPage() {
  const access = await getBillingAccess();
  if (!access.user) redirect("/login?next=/publish");
  if (!access.allowed) redirect("/billing");

  return <PublishHubClient />;
}

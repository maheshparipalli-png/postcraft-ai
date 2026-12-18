import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getBillingAccess } from "@/lib/billing/access";
import EngageHubClient from "./engage-hub-client";

export const metadata: Metadata = {
  title: "Engage Hub & CommentCraft | PostCraft Studio",
  description: "Discussion intelligence, follow-up questions, and human-reviewed LinkedIn reply drafts.",
};

export const dynamic = "force-dynamic";

export default async function EngageHubPage() {
  const access = await getBillingAccess();
  if (!access.user) redirect("/login?next=/engage");
  if (!access.allowed) redirect("/billing");

  return <EngageHubClient />;
}

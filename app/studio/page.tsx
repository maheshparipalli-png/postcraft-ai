import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getBillingAccess } from "@/lib/billing/access";
import StudioClient from "./studio-client";

export const metadata: Metadata = {
  title: "Content Studio | PostCraft Studio",
  description: "Turn one verified idea or source into multiple coordinated LinkedIn formats.",
};

export const dynamic = "force-dynamic";

export default async function StudioPage() {
  const access = await getBillingAccess();
  if (!access.user) redirect("/login?next=/studio");
  if (!access.allowed) redirect("/billing");
  return <StudioClient initialProjectId={null} />;
}

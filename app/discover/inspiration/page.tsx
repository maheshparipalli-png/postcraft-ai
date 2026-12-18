import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getBillingAccess } from "@/lib/billing/access";
import InspirationClient from "./inspiration-client";

export const metadata: Metadata = {
  title: "Inspiration Library | PostCraft Studio",
  description: "Manual LinkedIn post import and structural analysis workspace.",
};

export const dynamic = "force-dynamic";

export default async function InspirationLibraryPage() {
  const access = await getBillingAccess();
  if (!access.user) redirect("/login?next=/discover/inspiration");
  if (!access.allowed) redirect("/billing");
  return <InspirationClient />;
}

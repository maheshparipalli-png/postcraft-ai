import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getBillingAccess } from "@/lib/billing/access";
import BrandProfileClient from "./brand-profile-client";

export const metadata: Metadata = {
  title: "Brand & Voice Profile | PostCraft Studio",
  description: "Configure your audience, editorial voice, forbidden phrases, and sample posts.",
};

export const dynamic = "force-dynamic";

export default async function BrandProfilePage() {
  const access = await getBillingAccess();
  if (!access.user) redirect("/login?next=/settings/brand");
  if (!access.allowed) redirect("/billing");
  return <BrandProfileClient />;
}

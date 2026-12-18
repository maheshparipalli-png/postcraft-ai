import { redirect } from "next/navigation";
import { getBillingAccess } from "@/lib/billing/access";

export const dynamic = "force-dynamic";

export default async function StoryStudioRedirectPage() {
  const access = await getBillingAccess();
  if (!access.user) redirect("/login?next=/story-studio");
  if (!access.allowed) redirect("/billing");
  redirect("/video");
}

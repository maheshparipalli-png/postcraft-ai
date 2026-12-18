import { redirect } from "next/navigation";
import { getBillingAccess } from "@/lib/billing/access";
import Editor from "./editor";
export default async function Page() {
  const access = await getBillingAccess();
  if (!access.user) redirect("/login?next=/visual-explainer");
  if (!access.allowed) redirect("/billing");
  return <Editor owner={access.user.id} />;
}

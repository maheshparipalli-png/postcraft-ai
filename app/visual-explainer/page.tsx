import { redirect } from "next/navigation";
import { getBillingAccess } from "@/lib/billing/access";
import Editor from "./editor";
export default async function Page({ searchParams }: { searchParams: Promise<{ topic?: string; source?: string; sourceUrl?: string; auto?: string }> }) {
  const params = await searchParams;
  const access = await getBillingAccess();
  if (!access.user) redirect("/login?next=/visual-explainer");
  if (!access.allowed) redirect("/billing");
  return <Editor owner={access.user.id} initialTopic={typeof params.topic === "string" ? params.topic.slice(0, 1200) : ""} source={typeof params.source === "string" ? params.source.slice(0, 200) : ""} sourceUrl={typeof params.sourceUrl === "string" ? params.sourceUrl.slice(0, 2000) : ""} autoGenerate={params.auto === "1"} />;
}

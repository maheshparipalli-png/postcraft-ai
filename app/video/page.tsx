import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getBillingAccess } from "@/lib/billing/access";
import VideoStudioClient from "./video-studio-client";

export const metadata: Metadata = {
  title: "Video Studio | PostCraft",
  description: "Plan a rights-aware LinkedIn video, shape its scenes and prepare captions in PostCraft Video Studio.",
};

export default async function VideoPage() {
  const access = await getBillingAccess();
  if (!access.user) redirect("/login?next=/video");
  if (!access.allowed) redirect("/billing");
  return <VideoStudioClient />;
}

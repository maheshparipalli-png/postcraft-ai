import type { Metadata } from "next";
import VideoStudioClient from "./video-studio-client";

export const metadata: Metadata = {
  title: "Video Studio | PostCraft",
  description: "Plan a rights-aware LinkedIn video, shape its scenes and prepare captions in PostCraft Video Studio.",
};

export default function VideoPage() {
  return <VideoStudioClient />;
}

import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Idea Radar | PostCraft AI",
  description: "Explore fresh reporting and research ranked for useful professional conversations.",
};

export default function IdeasRadarLayout({ children }: { children: ReactNode }) {
  return children;
}

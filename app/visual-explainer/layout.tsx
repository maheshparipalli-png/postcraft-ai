import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "AI Visual Explainer | PostCraft AI",
  description: "Create and review a visual explainer storyboard for LinkedIn.",
};

export default function VisualExplainerLayout({ children }: { children: ReactNode }) {
  return children;
}

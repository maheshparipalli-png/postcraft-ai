import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Trends | PostCraft AI",
  description: "Explore current Google Trends and public professional conversations for LinkedIn ideas.",
};

export default function TrendsLayout({ children }: { children: ReactNode }) {
  return children;
}

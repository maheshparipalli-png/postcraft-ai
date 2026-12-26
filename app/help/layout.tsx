import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Help Centre | PostCraft AI",
  description: "Answers and support for discovering, writing, designing, and managing LinkedIn content in PostCraft AI.",
};

export default function HelpLayout({ children }: { children: ReactNode }) {
  return children;
}

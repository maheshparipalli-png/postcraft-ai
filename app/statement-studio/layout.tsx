import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Statement Studio | PostCraft AI",
  description: "Discover, write, and design concise LinkedIn statements in PostCraft AI.",
};

export default function StatementStudioLayout({ children }: { children: ReactNode }) {
  return children;
}

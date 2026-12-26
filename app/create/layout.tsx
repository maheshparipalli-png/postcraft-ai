import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Write | PostCraft AI",
  description: "Shape your own words into a clear, source-faithful LinkedIn post.",
};

export default function WriteLayout({ children }: { children: ReactNode }) {
  return children;
}

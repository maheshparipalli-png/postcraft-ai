import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Angle Studio | PostCraft AI",
  description: "Find a source-grounded professional point of view for your LinkedIn content.",
};

export default function AngleStudioLayout({ children }: { children: ReactNode }) {
  return children;
}

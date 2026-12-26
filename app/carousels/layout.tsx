import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Carousel Studio | PostCraft AI",
  description: "Build, edit, and review a source-grounded LinkedIn carousel.",
};

export default function CarouselStudioLayout({ children }: { children: ReactNode }) {
  return children;
}

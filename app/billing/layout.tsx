import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Billing and plan | PostCraft AI",
  description: "Review your PostCraft AI subscription, trial, and billing status.",
};

export default function BillingLayout({ children }: { children: ReactNode }) {
  return children;
}

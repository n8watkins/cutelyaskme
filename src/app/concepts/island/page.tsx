import type { Metadata } from "next";
import { Island } from "@/components/concepts/island/Island";

// A saved concept for the home page. Nothing links to it, search engines are
// told to skip it, and it stores nothing.
export const metadata: Metadata = {
  title: "Island concept - Cutely Ask Me",
  description: "An early idea for the home page. Nothing you do here is saved.",
  robots: { index: false, follow: false },
};

export default function IslandConceptPage() {
  return <Island />;
}

import type { ReactNode } from "react";
import { bagel } from "@/app/fonts";

/** What every page of the ask flow stands in: its big letters, and nothing else. */
export function FlowPage({ children }: { children: ReactNode }) {
  return <main className={`${bagel.variable} flex flex-1 flex-col`}>{children}</main>;
}

import { auth } from "@clerk/nextjs/server";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { FlowPage } from "@/components/flow/FlowPage";
import { LiveAskerSide } from "@/components/flow/LiveAskerSide";
import { loadAskerView } from "@/lib/asks";
import { nowIn } from "@/lib/flow/times";
import { isOver } from "@/lib/flow/views";

export const metadata: Metadata = {
  title: "Your ask - Cutely Ask Me",
  robots: { index: false, follow: false },
};

// Behind the sign-in (src/proxy.ts). Someone else's ask doesn't exist here.
export default async function YourAskPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { userId } = await auth();
  const view = userId ? await loadAskerView(id, userId) : null;
  if (!view) notFound();

  const now = nowIn(view.timeZone);
  // Afterwards it's a memory, and those have their own page.
  if (view.state === "set" && view.planId && view.date && isOver(view.date, now)) redirect(`/plan/${view.planId}`);

  return (
    <FlowPage>
      <LiveAskerSide view={view} guess={now} />
    </FlowPage>
  );
}

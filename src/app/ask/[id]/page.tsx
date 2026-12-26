import { auth } from "@clerk/nextjs/server";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { FlowPage } from "@/components/flow/FlowPage";
import { LiveAskerSide } from "@/components/flow/LiveAskerSide";
import { askerView, findOwnAsk, isMemory } from "@/lib/asks";
import { nowIn } from "@/lib/flow/times";

export const metadata: Metadata = {
  title: "Your ask - Cutely Ask Me",
  robots: { index: false, follow: false },
};

// Behind the sign-in (src/proxy.ts). Someone else's ask doesn't exist here.
export default async function YourAskPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { userId } = await auth();
  const saved = userId ? await findOwnAsk(id, userId) : null;
  if (!saved) notFound();
  if (saved.plan && isMemory(saved, new Date())) redirect(`/plan/${saved.plan.id}`);

  return (
    <FlowPage>
      <LiveAskerSide view={askerView(saved, new Date())} guess={nowIn(saved.ask.timezone)} />
    </FlowPage>
  );
}

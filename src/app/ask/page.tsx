import { auth } from "@clerk/nextjs/server";
import type { Metadata } from "next";
import { FlowPage } from "@/components/flow/FlowPage";
import { LiveNewAsk } from "@/components/flow/LiveNewAsk";
import { likelyNow } from "@/lib/flow/times";

export const metadata: Metadata = {
  title: "Ask someone out - Cutely Ask Me",
  description: "Make a cute ask, send the link, and get a date that suits you both.",
};

export default async function AskPage() {
  const { userId } = await auth();
  return (
    <FlowPage>
      <LiveNewAsk guess={likelyNow()} signedIn={userId !== null} />
    </FlowPage>
  );
}

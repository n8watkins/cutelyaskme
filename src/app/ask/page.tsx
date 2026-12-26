import { auth } from "@clerk/nextjs/server";
import type { Metadata } from "next";
import { FlowPage } from "@/components/flow/FlowPage";
import { LiveNewAsk } from "@/components/flow/LiveNewAsk";
import { nowIn } from "@/lib/flow/times";

export const metadata: Metadata = {
  title: "Ask someone out - Cutely Ask Me",
  description: "Make a cute ask, send the link, and get a date that suits you both.",
};

/** A guess for the first moment. After that the page goes by the device's own clock. */
const MOST_LIKELY_ZONE = "America/Los_Angeles";

export default async function AskPage() {
  const { userId } = await auth();
  return (
    <FlowPage>
      <LiveNewAsk guess={nowIn(MOST_LIKELY_ZONE)} signedIn={userId !== null} />
    </FlowPage>
  );
}

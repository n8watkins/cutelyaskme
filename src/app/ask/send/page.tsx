import type { Metadata } from "next";
import { FlowPage } from "@/components/flow/FlowPage";
import { SendDraft } from "@/components/flow/SendDraft";
import { likelyNow } from "@/lib/flow/times";

export const metadata: Metadata = {
  title: "Sending your ask - Cutely Ask Me",
  robots: { index: false, follow: false },
};

// Behind the sign-in (src/proxy.ts), so whoever gets here can send.
export default function SendAskPage() {
  return (
    <FlowPage>
      <SendDraft guess={likelyNow()} />
    </FlowPage>
  );
}

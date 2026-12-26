"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { SEND_ASK_PATH } from "@/lib/auth-routes";
import { Refused, sendAsk } from "@/lib/flow/api";
import { keepDraft, type Now } from "./hooks";
import { NewAsk, type AskDraft } from "./NewAsk";

/** Where an ask waits on this phone until it's sent, also while they sign in. */
export const ASK_DRAFT = "cutely:ask";

/** Once it's sent, the next one starts empty. Nobody has to write their own name twice. */
export function startOver(from: string) {
  keepDraft(ASK_DRAFT, { to: "", from, look: null, times: [] } satisfies AskDraft);
}

export function deviceZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/** /ask, for anyone. Signing in comes last, once there is something to send. */
export function LiveNewAsk({ guess, signedIn }: { guess: Now; signedIn: boolean }) {
  const router = useRouter();
  const sentBy = useRef<string | null>(null);
  // Not before this screen is gone, or they'd see the card go blank on the way out.
  useEffect(
    () => () => {
      if (sentBy.current !== null) startOver(sentBy.current);
    },
    [],
  );

  return (
    <NewAsk
      guess={guess}
      draftKey={ASK_DRAFT}
      inAddress
      sendLabel="Get my link"
      sendNote={signedIn ? undefined : "You sign in next, so the answer finds you."}
      onSend={async (ask) => {
        try {
          const { id } = await sendAsk(ask, deviceZone());
          sentBy.current = ask.from;
          router.push(`/ask/${id}`);
        } catch (error) {
          if (!(error instanceof Refused && error.status === 401)) throw error;
          // That page has them sign in first, and then sends what's written here.
          router.push(SEND_ASK_PATH);
        }
      }}
    />
  );
}

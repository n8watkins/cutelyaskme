"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { sendAsk } from "@/lib/flow/api";
import { nowIn } from "@/lib/flow/times";
import { ASK_DRAFT, askFrom, lookOf, readAskDraft, startOver } from "./ask-draft";
import { deviceZone, readDraft, type Now } from "./hooks";
import { Desk, MainButton, QuietButton, Screen } from "./ui";

/** One request at a time, however often React starts this screen. */
let sending: Promise<string> | null = null;

/** Gives the page to go to next. */
async function sendWhatsWritten(): Promise<string> {
  const draft = readDraft(ASK_DRAFT, readAskDraft);
  const ask = draft && askFrom(draft, nowIn(deviceZone()));
  if (!ask) return "/ask";
  const { id } = await sendAsk(ask, deviceZone());
  startOver(ask.from);
  return `/ask/${id}`;
}

/** /ask/send, right after signing in: sends what they wrote before, without another tap. */
export function SendDraft({ guess }: { guess: Now }) {
  const router = useRouter();
  const [trouble, setTrouble] = useState<string | null>(null);
  const [look, setLook] = useState(() => lookOf(null, guess.today));

  const send = useCallback(async () => {
    setLook(lookOf(readDraft(ASK_DRAFT, readAskDraft), nowIn(deviceZone()).today));
    setTrouble(null);
    try {
      sending ??= sendWhatsWritten();
      router.replace(await sending);
    } catch (error) {
      setTrouble(error instanceof Error ? error.message : "That didn't work. Try again in a moment.");
    } finally {
      sending = null;
    }
  }, [router]);

  useEffect(() => {
    // After the first paint, because it changes what's on the screen.
    const timer = setTimeout(send);
    return () => clearTimeout(timer);
  }, [send]);

  return (
    <Desk look={look}>
      <Screen
        key={trouble ? "trouble" : "sending"}
        title={trouble ? "It hasn't left yet" : "Sealing the envelope"}
        lead={trouble ?? "One moment, your link is almost ready."}
        foot={
          trouble ? (
            <>
              <MainButton onClick={send}>Try again</MainButton>
              <QuietButton className="mt-2" onClick={() => router.replace("/ask")}>
                Back to the card
              </QuietButton>
            </>
          ) : null
        }
      />
    </Desk>
  );
}

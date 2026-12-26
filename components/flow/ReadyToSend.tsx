"use client";

import { formatName } from "@/lib/planner-copy";
import { ASK_DRAFT, EMPTY, lookOf, readAskDraft } from "./ask-draft";
import { AskCard } from "./AskCard";
import { useDraft, useNow, type Now } from "./hooks";
import { Desk, MainButton, Screen } from "./ui";

/** What's behind the sign-in when an ask is all written: the card, and one button in case they closed it. */
export function ReadyToSend({ guess, busy, onSignIn }: { guess: Now; busy: boolean; onSignIn: () => void }) {
  const [draft] = useDraft(ASK_DRAFT, EMPTY, readAskDraft);
  const look = lookOf(draft, useNow(null, guess).today);
  return (
    <Desk look={look}>
      <Screen
        title="Your ask is ready"
        lead="Sign in to get your link. The answer comes back to your account."
        foot={
          <MainButton busy={busy} onClick={onSignIn}>
            Sign in
          </MainButton>
        }
      >
        {draft.to.trim() && draft.from.trim() ? (
          <div className="tilt-a mx-auto mt-3 w-full max-w-[330px]">
            <AskCard look={look} to={formatName(draft.to)} from={formatName(draft.from)} />
          </div>
        ) : null}
      </Screen>
    </Desk>
  );
}

"use client";

import { useRef, useState } from "react";
import { daysFrom, daysToShow, isAhead, sortTimes } from "@/lib/flow/times";
import type { Ask } from "@/lib/flow/types";
import { formatName } from "@/lib/planner-copy";
import { EMPTY, askFrom, lookOf, readAskDraft, type AskDraft } from "./ask-draft";
import { AskCard, AskForm } from "./AskCard";
import { useDraft, useNow, useSteps, useTrouble, type Now } from "./hooks";
import { Icon, type IconName } from "./icons";
import { LookPicker } from "./LookPicker";
import { TimeGrid } from "./TimeGrid";
import { Desk, MainButton, QuietButton, Screen, Trouble } from "./ui";

const STEPS = ["card", "times", "send"] as const;

/** Writing an ask: the card, when you're free, and off it goes. */
export function NewAsk({
  guess,
  timeZone = null,
  start = EMPTY,
  draftKey = null,
  inAddress = false,
  sendLabel,
  sendNote,
  onSend,
}: {
  guess: Now;
  /** Null is wherever this device is. */
  timeZone?: string | null;
  start?: AskDraft;
  /** Where to keep it on this device. Null keeps it only while the screen is open. */
  draftKey?: string | null;
  inAddress?: boolean;
  /** "Get my link", or signing in first. */
  sendLabel: string;
  sendNote?: string;
  /** Resolves once it's sent. Throws an Error with a message for the person. */
  onSend: (ask: Ask) => Promise<void>;
}) {
  const now = useNow(timeZone, guess);
  const [draft, setDraft] = useDraft(draftKey, start, readAskDraft);
  const [asked, setAsked] = useState(1);
  const [busy, setBusy] = useState(false);
  const toField = useRef<HTMLInputElement>(null);
  const fromField = useRef<HTMLInputElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const look = lookOf(draft, now.today);
  const to = formatName(draft.to);
  const from = formatName(draft.from);
  const named = draft.to.trim() !== "" && draft.from.trim() !== "";
  const times = draft.times.filter((time) => isAhead(time, now.today, now.minute));
  const { step, go, back } = useSteps(STEPS, {
    inAddress,
    draftKey,
    fits: (wanted) => (!named ? "card" : wanted === "send" && times.length === 0 ? "times" : wanted),
  });
  const [trouble, setTrouble] = useTrouble(step);
  const change = (part: Partial<AskDraft>) => {
    setTrouble(null);
    setDraft((latest) => ({ ...latest, ...part, id: undefined }));
  };

  if (step === "card") {
    const next = () => {
      const missing = !draft.to.trim() ? toField : !draft.from.trim() ? fromField : null;
      if (!missing) return go("times");
      setTrouble(missing === toField ? "Who is it for? Write their name on the card." : "Sign it with your name.");
      missing.current?.focus();
    };
    return (
      <Desk look={look}>
        <Screen
          key="card"
          step={{ at: 1, of: 3 }}
          title="Ask someone out"
          lead="Pick a look, then write the two names."
          foot={
            <>
              <Trouble>{trouble}</Trouble>
              <MainButton onClick={next}>Next, when you&apos;re free</MainButton>
            </>
          }
        >
          <LookPicker today={now.today} value={look} onChange={(id) => change({ look: id })} />
          <AskForm
            look={look}
            to={draft.to}
            from={draft.from}
            onTo={(name) => change({ to: name })}
            onFrom={(name) => change({ from: name })}
            toRef={toField}
            fromRef={fromField}
          />
        </Screen>
      </Desk>
    );
  }

  if (step === "times") {
    const next = () => {
      if (times.length > 0) return go("send");
      setTrouble("Stamp at least one time you could do.");
    };
    const weeks = daysToShow(times, now.today, asked * 7) / 7;
    const showMore = () => {
      setAsked(weeks + 1);
      // The button can be gone by then, so go on from the first of the new days.
      requestAnimationFrame(() => {
        const days = grid.current?.querySelectorAll('[role="group"]');
        days?.[weeks * 7]?.querySelector("button")?.focus({ preventScroll: true });
      });
    };
    return (
      <Desk look={look}>
        <Screen
          key="times"
          step={{ at: 2, of: 3 }}
          onBack={back}
          title="When are you free?"
          lead={`Stamp every time that could work. ${to} picks from these.`}
          foot={
            <>
              <Trouble>{trouble}</Trouble>
              <MainButton onClick={next}>
                {times.length === 0 ? "Next" : times.length === 1 ? "Next, with 1 time" : `Next, with ${times.length} times`}
              </MainButton>
            </>
          }
        >
          <div ref={grid}>
            <TimeGrid
              days={daysFrom(now.today, weeks * 7)}
              now={now}
              on={times}
              onChange={(next) => change({ times: sortTimes(next) })}
            />
          </div>
          {weeks < 3 ? (
            <QuietButton className="mt-5" onClick={showMore}>
              Show the week after
            </QuietButton>
          ) : null}
        </Screen>
      </Desk>
    );
  }

  const send = async () => {
    setBusy(true);
    setTrouble(null);
    try {
      await onSend(askFrom(draft, now)!);
    } catch (error) {
      setTrouble(error instanceof Error ? error.message : "That didn't work. Try again in a moment.");
      setBusy(false);
    }
  };
  return (
    <Desk look={look}>
      <Screen
        key="send"
        step={{ at: 3, of: 3 }}
        onBack={back}
        title={`Ready for ${to}`}
        lead="This is the card they open."
        foot={
          <>
            <Trouble>{trouble}</Trouble>
            {sendNote ? <p className="mb-3 text-center font-bold text-[var(--soft)]">{sendNote}</p> : null}
            <MainButton busy={busy} onClick={send}>
              {busy ? "Sealing the envelope" : sendLabel}
            </MainButton>
          </>
        }
      >
        <div className="tilt-a mx-auto mt-3 w-full max-w-[330px]">
          <AskCard look={look} to={to} from={from} />
        </div>
        <h2 className="mt-7 text-xl font-black">Then what?</h2>
        <ol className="mt-3 grid gap-3 font-bold leading-snug">
          <Then icon="heart">{to} says yes and picks what sounds fun.</Then>
          <Then icon="pin">You each say roughly where you&apos;re coming from.</Then>
          <Then icon="calendar">We find a time and places in the middle. You choose.</Then>
        </ol>
      </Screen>
    </Desk>
  );
}

function Then({ icon, children }: { icon: IconName; children: React.ReactNode }) {
  return (
    <li className="flex items-center gap-3">
      <Icon name={icon} className="h-6 w-6" />
      <span>{children}</span>
    </li>
  );
}

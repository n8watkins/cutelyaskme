"use client";

import { useId, useState } from "react";
import type { Area } from "@/lib/areas";
import { ideasFor } from "@/lib/flow/sheet";
import { dayName, daysFrom, isAhead, isTimeKey, sortTimes } from "@/lib/flow/times";
import { MAX_PICKS, NEEDS, REACHES, type Answer, type Need, type Reach, type TimeKey } from "@/lib/flow/types";
import { isOver, type AskedView } from "@/lib/flow/views";
import { clock, NEED_NAMES } from "@/lib/flow/words";
import type { LatLng } from "@/lib/geo";
import type { LookId } from "@/lib/looks";
import { AreaPicker, ReachPicker, type AreaSearch } from "./AreaPicker";
import { AskCard } from "./AskCard";
import { DateSet } from "./DateSet";
import { useDraft, useNow, useSteps, type Now } from "./hooks";
import { Icon } from "./icons";
import { IdeaSheet } from "./IdeaSheet";
import { StickerPile } from "./StickerPile";
import { OfferedTimes } from "./OfferedTimes";
import { TimeGrid } from "./TimeGrid";
import { TrayBar } from "./Tray";
import { Desk, MainButton, MainLink, Pick, QuietButton, Screen, Trouble, useArrival } from "./ui";
import { YesNo } from "./YesNo";

export type AskedApi = {
  reply: (answer: Answer) => Promise<void>;
  decline: (note: string) => Promise<void>;
  search?: AreaSearch;
  locate?: (point: LatLng) => Promise<Area | null>;
};

type Draft = {
  picks: string[];
  times: TimeKey[];
  /** They looked past the offered times and suggest their own. */
  other: boolean;
  area: Area | null;
  reach: Reach;
  needs: Need[];
  note: string;
};

const EMPTY: Draft = { picks: [], times: [], other: false, area: null, reach: 30, needs: [], note: "" };
const STEPS = ["card", "picks", "times", "from", "extras", "sorry"] as const;
const NOTE_LENGTH = 200;

function readDraft(saved: unknown): Draft {
  const { picks, times, other, area, reach, needs, note } = (saved ?? {}) as Partial<Record<keyof Draft, unknown>>;
  const place = area as Partial<Area> | null | undefined;
  return {
    picks: Array.isArray(picks) ? picks.filter((id) => typeof id === "string").slice(0, MAX_PICKS) : [],
    times: Array.isArray(times) ? times.filter(isTimeKey) : [],
    other: other === true,
    area:
      typeof place?.label === "string" && typeof place.lat === "number" && typeof place.lng === "number"
        ? { label: place.label, lat: place.lat, lng: place.lng }
        : null,
    reach: REACHES.find((minutes) => minutes === reach) ?? EMPTY.reach,
    needs: Array.isArray(needs) ? NEEDS.filter((need) => needs.includes(need)) : [],
    note: typeof note === "string" ? note.slice(0, NOTE_LENGTH) : "",
  };
}

/** The link, on the phone of whoever was asked. No account, and nothing to install. */
export function AskedSide({
  view,
  guess,
  api,
  link,
  draftKey = null,
  inAddress = false,
  askHref = "/ask",
  keepHref = null,
}: {
  view: AskedView;
  guess: Now;
  api: AskedApi;
  /** This page's own address, for their calendar. */
  link: string;
  draftKey?: string | null;
  inAddress?: boolean;
  /** Where they'd make an ask of their own. Null in the demo. */
  askHref?: string | null;
  /** Where they can keep the date once it has been, with their photos. */
  keepHref?: string | null;
}) {
  const { ask } = view;
  const { from, look } = ask;
  const now = useNow(view.timeZone, guess);
  const [draft, setDraft, forget] = useDraft(draftKey, EMPTY, readDraft);
  const { step: wanted, go, back } = useSteps(STEPS, inAddress);
  const [trouble, setTrouble] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** What they just sent, until the server says the same. */
  const [done, setDone] = useState<{ state: "sent" | "no"; picks: string[] } | null>(null);

  const change = (part: Partial<Draft>) => {
    setTrouble(null);
    setDraft((latest) => ({ ...latest, ...part }));
  };
  const offered = sortTimes(ask.times.filter((time) => isAhead(time, now.today, now.minute)));
  const times = draft.times.filter((time) => isAhead(time, now.today, now.minute));
  const ideas = ideasFor(offered.length > 0 ? offered : ask.times);
  const state = view.state === "open" && done ? done.state : view.state;

  if (state === "no") {
    return (
      <Desk look={look}>
        <Screen
          key="no"
          title={`${from} knows`}
          lead="Thanks for telling them. A kind no beats no answer."
        >
          {askHref ? (
            <a href={askHref} className="inline-flex min-h-11 items-center font-extrabold underline decoration-2 underline-offset-4">
              Got someone else in mind? Ask them out
            </a>
          ) : null}
        </Screen>
      </Desk>
    );
  }
  if (state === "off") {
    return (
      <Desk look={look}>
        <Screen key="off" title="The date is off" lead={`${from} had to call it off.`}>
          {view.date ? (
            <p className="paper tilt-b rounded-lg px-5 py-4 text-lg font-extrabold leading-snug">
              It was {dayName(view.date.day)} at {clock(view.date.start)}. If it&apos;s in your calendar, you can take
              it out.
            </p>
          ) : null}
        </Screen>
      </Desk>
    );
  }
  if (state === "set" && view.date) {
    const over = isOver(view.date, now);
    return (
      <DateSet
        date={view.date}
        them={from}
        look={look}
        link={link}
        timeZone={view.timeZone}
        over={over}
        celebrate={draftKey ? `${draftKey}:set` : true}
        foot={over && keepHref ? <MainLink href={keepHref}>Keep it, with photos</MainLink> : undefined}
      />
    );
  }
  if (state === "sent" || state === "set") {
    const picks = done?.picks ?? view.picks;
    return (
      <Desk look={look}>
        <Screen
          key="sent"
          title={`Sent to ${from}`}
          lead={`${from} adds their own ideas, and then we find somewhere between you.`}
        >
          <StickerPile ids={picks} look={look} />
          <p className="paper tilt-b mt-8 rounded-lg px-5 py-4 text-lg font-extrabold leading-snug">
            The plan shows up right here, on this same link. Keep it somewhere handy.
          </p>
        </Screen>
      </Desk>
    );
  }

  const send = async (action: () => Promise<void>, after: "sent" | "no") => {
    setBusy(true);
    setTrouble(null);
    try {
      await action();
      setDone({ state: after, picks: draft.picks });
      forget();
    } catch (error) {
      setTrouble(error instanceof Error ? error.message : "That didn't send. Try again in a moment.");
    }
    setBusy(false);
  };

  // Opened halfway through on another phone: start from the first thing that's missing.
  const missing = draft.picks.length === 0 ? 1 : times.length === 0 ? 2 : draft.area ? 5 : 3;
  const step = wanted === "sorry" ? wanted : STEPS[Math.min(STEPS.indexOf(wanted), missing)];

  switch (step) {
    case "card":
      return (
        <Desk look={look}>
          <Question look={look} to={ask.to} from={from} onYes={() => go("picks")} onNo={() => go("sorry")} />
        </Desk>
      );

    case "sorry":
      return (
        <Desk look={look}>
          <Screen
            key="sorry"
            onBack={back}
            title="That's okay"
            lead={`Want to tell ${from} something? You don't have to.`}
            foot={
              <>
                <Trouble>{trouble}</Trouble>
                <MainButton busy={busy} onClick={() => send(() => api.decline(draft.note.trim()), "no")}>
                  Let {from} know
                </MainButton>
              </>
            }
          >
            <Note
              label={`A note for ${from}`}
              hint="Thanks for asking me, but..."
              value={draft.note}
              onChange={(note) => change({ note })}
            />
          </Screen>
        </Desk>
      );

    case "picks": {
      const toggle = (id: string) => {
        if (draft.picks.includes(id)) return change({ picks: draft.picks.filter((pick) => pick !== id) });
        if (draft.picks.length === MAX_PICKS) return setTrouble(`That's ${MAX_PICKS}. Put one back to swap it.`);
        change({ picks: [...draft.picks, id] });
      };
      return (
        <Desk look={look}>
          <Screen
            key="picks"
            step={{ at: 1, of: 4 }}
            onBack={back}
            title="What sounds fun?"
            lead={`Peel off up to ${MAX_PICKS}. ${from} picks some too.`}
            foot={
              <>
                <Trouble>{trouble}</Trouble>
                <TrayBar
                  picks={draft.picks}
                  max={MAX_PICKS}
                  look={look}
                  onRemove={toggle}
                  next="Next"
                  onNext={() =>
                    draft.picks.length > 0 ? go("times") : setTrouble("Pick at least one thing you'd like to do.")
                  }
                />
              </>
            }
          >
            <IdeaSheet ideas={ideas} picks={draft.picks} onToggle={toggle} look={look} />
          </Screen>
        </Desk>
      );
    }

    case "times": {
      const other = draft.other || offered.length === 0;
      return (
        <Desk look={look}>
          <Screen
            key="times"
            step={{ at: 2, of: 4 }}
            onBack={back}
            title={other ? "When could you?" : "Which of these work?"}
            lead={
              other
                ? `Stamp the times you can do. ${from} picks one of them.`
                : `${from} is free then. Tap all the ones you could do.`
            }
            foot={
              <>
                <Trouble>{trouble}</Trouble>
                <MainButton
                  onClick={() => (times.length > 0 ? go("from") : setTrouble("Tap at least one time that works."))}
                >
                  Next
                </MainButton>
              </>
            }
          >
            {other ? (
              <TimeGrid
                days={daysFrom(now.today, 14)}
                now={now}
                on={times}
                onChange={(next) => change({ times: sortTimes(next) })}
              />
            ) : (
              <OfferedTimes offered={offered} on={times} onChange={(next) => change({ times: next })} />
            )}
            {offered.length > 0 ? (
              <QuietButton className="mt-6" onClick={() => change({ other: !other })}>
                {other ? `Back to ${from}'s times` : "None of these work for me"}
              </QuietButton>
            ) : null}
          </Screen>
        </Desk>
      );
    }

    case "from":
      return (
        <Desk look={look}>
          <Screen
            key="from"
            step={{ at: 3, of: 4 }}
            onBack={back}
            title="Where are you coming from?"
            lead="So we can meet in the middle."
            foot={
              <>
                <Trouble>{trouble}</Trouble>
                <MainButton
                  onClick={() => (draft.area ? go("extras") : setTrouble("Pick the part of town you'd leave from."))}
                >
                  Next
                </MainButton>
              </>
            }
          >
            <AreaPicker
              label="Where you're coming from"
              value={draft.area}
              onChange={(area) => change({ area })}
              search={api.search}
              locate={api.locate}
            />
            <p className="mt-4 flex items-start gap-2.5 font-bold leading-snug">
              <Icon name="lock" className="mt-0.5 h-5 w-5" />
              <span>{from} never sees this, only about how long it takes you.</span>
            </p>
            <ReachPicker value={draft.reach} onChange={(reach) => change({ reach })} />
          </Screen>
        </Desk>
      );

    case "extras":
      return (
        <Desk look={look}>
          <Screen
            key="extras"
            step={{ at: 4, of: 4 }}
            onBack={back}
            title="Anything we should know?"
            lead={`${from} sees this part. Skip it if there's nothing.`}
            foot={
              <>
                <Trouble>{trouble}</Trouble>
                <MainButton
                  busy={busy}
                  onClick={() =>
                    send(
                      () =>
                        api.reply({
                          picks: draft.picks,
                          times,
                          area: draft.area!,
                          reach: draft.reach,
                          needs: draft.needs,
                          note: draft.note.trim(),
                        }),
                      "sent",
                    )
                  }
                >
                  {busy ? "Sending" : `Send it back to ${from}`}
                </MainButton>
              </>
            }
          >
            <div role="group" aria-label="What you need" className="flex flex-wrap gap-3">
              {NEEDS.map((need) => {
                const on = draft.needs.includes(need);
                return (
                  <Pick
                    key={need}
                    on={on}
                    onClick={() =>
                      change({ needs: on ? draft.needs.filter((other) => other !== need) : [...draft.needs, need] })
                    }
                  >
                    {NEED_NAMES[need]}
                  </Pick>
                );
              })}
            </div>
            <div className="mt-7">
              <Note
                label={`A note for ${from}`}
                hint="I'm so bad at bowling. Let's go bowling."
                value={draft.note}
                onChange={(note) => change({ note })}
              />
            </div>
          </Screen>
        </Desk>
      );
  }
}

function Note({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint: string;
  value: string;
  onChange: (note: string) => void;
}) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-2 block text-xl font-black">
        {label}
      </label>
      <textarea
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={hint}
        maxLength={NOTE_LENGTH}
        rows={3}
        className="field paper w-full resize-none rounded-lg px-4 py-3 text-lg font-bold leading-snug"
      />
    </div>
  );
}

/** The card, a Yes, a No that won't be caught, and under it a real way to say no. */
function Question({
  look,
  to,
  from,
  onYes,
  onNo,
}: {
  look: LookId;
  to: string;
  from: string;
  onYes: () => void;
  onNo: () => void;
}) {
  const heading = useArrival();
  return (
    <div className="mx-auto flex w-full max-w-[460px] flex-1 flex-col justify-center px-5 pb-4 pt-6">
      <h1 ref={heading} tabIndex={-1} className="sr-only">
        {to}, {from} is asking you out
      </h1>
      <AskCard look={look} to={to} from={from} />
      <YesNo onYes={onYes} />
      <QuietButton onClick={onNo}>I really can&apos;t make it</QuietButton>
    </div>
  );
}

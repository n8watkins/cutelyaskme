"use client";

import { useEffect, useRef, useState } from "react";
import { getActivity } from "@/lib/activities";
import type { Area } from "@/lib/areas";
import { applyChoice, toChoice, type Choice, type PlanSetting } from "@/lib/flow/plan";
import { isAhead, isTimeKey, sharedTimes } from "@/lib/flow/times";
import { MAX_PICKS, REACHES, type AskerHalf, type Plan, type Reach, type TimeKey } from "@/lib/flow/types";
import { dateView, type AskerView, type DateMode, type DateView, type Made } from "@/lib/flow/views";
import { ideaName, leftOutText, list, NEED_NAMES, timesText } from "@/lib/flow/words";
import type { LatLng } from "@/lib/geo";
import type { LookId } from "@/lib/looks";
import { AreaPicker, ReachPicker, type AreaSearch } from "./AreaPicker";
import { AskCard } from "./AskCard";
import { DateSet } from "./DateSet";
import { useDraft, useNoSteps, useNow, useSteps, useTrouble, type Now } from "./hooks";
import { Icon } from "./icons";
import { IdeaSheet } from "./IdeaSheet";
import { Finding } from "./Middle";
import { OfferedTimes } from "./OfferedTimes";
import { Party } from "./Party";
import { PlanEditor } from "./PlanEditor";
import { PlanTicket } from "./PlanTicket";
import { ShareLink } from "./ShareLink";
import { Sticker } from "./Sticker";
import { TrayBar } from "./Tray";
import { Desk, focusTitle, MainButton, MainLink, Pick, QuietButton, Screen, Trouble } from "./ui";

export type AskerApi = {
  plan: (half: AskerHalf) => Promise<Made>;
  set: (choice: Choice, mode: DateMode) => Promise<void>;
  /** Left out in the demo. */
  callOff?: () => Promise<void>;
  search?: AreaSearch;
  locate?: (point: LatLng) => Promise<Area | null>;
  /** The demo hands the link to the other phone on the page. */
  deliver?: () => void;
};

type Draft = {
  picks: string[];
  times: TimeKey[];
  area: Area | null;
  reach: Reach;
  mode: DateMode;
  /** What they changed on the plans that were made at that moment. */
  changes: { at: string; choices: Choice[] };
};

const EMPTY: Draft = { picks: [], times: [], area: null, reach: 30, mode: "share", changes: { at: "", choices: [] } };

const STEPS = ["reply", "add", "when", "from", "plans", "plan-1", "plan-2", "plan-3"] as const;
type Step = (typeof STEPS)[number];

/** Every plan has a screen of its own, and its id starts with the name of that. */
const stepOf = (plan: Plan) => plan.id.split("/")[0] as Step;

function isChoice(value: unknown): value is Choice {
  const { id, start, stops } = (value ?? {}) as Partial<Record<keyof Choice, unknown>>;
  return (
    typeof id === "string" &&
    typeof start === "number" &&
    Array.isArray(stops) &&
    stops.every((stop) => typeof stop?.id === "string" && (stop.place === null || typeof stop.place === "string"))
  );
}

function readHalf(saved: unknown): Draft {
  const { picks, times, area, reach, mode, changes } = (saved ?? {}) as Partial<Record<keyof Draft, unknown>>;
  const place = area as Partial<Area> | null | undefined;
  const { at, choices } = (changes ?? {}) as Partial<Record<keyof Draft["changes"], unknown>>;
  return {
    picks: Array.isArray(picks) ? picks.filter((id) => typeof id === "string").slice(0, MAX_PICKS) : [],
    times: Array.isArray(times) ? times.filter(isTimeKey) : [],
    area:
      typeof place?.label === "string" && typeof place.lat === "number" && typeof place.lng === "number"
        ? { label: place.label, lat: place.lat, lng: place.lng }
        : null,
    reach: REACHES.find((minutes) => minutes === reach) ?? EMPTY.reach,
    mode: mode === "surprise" ? mode : EMPTY.mode,
    changes:
      typeof at === "string" && Array.isArray(choices) ? { at, choices: choices.filter(isChoice) } : EMPTY.changes,
  };
}

/** The ask, on the phone of whoever sent it: waiting, planning, and the date. */
export function AskerSide({
  view,
  guess,
  api,
  link,
  draftKey = null,
  inAddress = false,
  newAskHref = "/ask",
  leftOutNote,
}: {
  view: AskerView;
  guess: Now;
  api: AskerApi;
  /** The link they send. */
  link: string;
  draftKey?: string | null;
  inAddress?: boolean;
  /** Null in the demo, which has its own way back to the start. */
  newAskHref?: string | null;
  /** Under the ideas that found no place. */
  leftOutNote?: string;
}) {
  const { ask } = view;
  /** Kept on this phone, so it doesn't ask them to send it again tomorrow. */
  const [sent, setSent] = useDraft(draftKey && `${draftKey}:sent`, false, Boolean);
  const [copied, setCopied] = useState(false);
  /** The date they just set, until the server says the same. */
  const [done, setDone] = useState<DateView | null>(null);
  useNoSteps(inAddress && (view.state !== "yes" || done !== null));

  if (view.state === "off") {
    return (
      <Desk look={ask.look}>
        <Screen
          key="off"
          title="The date is off"
          lead={`${ask.to} sees it when they open your link. A text from you is kinder.`}
          foot={
            <ShareLink them={ask.to} label={`Text ${ask.to}`} message="I'm so sorry, I have to call off our date." />
          }
        >
          {newAskHref ? (
            <a
              href={newAskHref}
              className="inline-flex min-h-11 items-center font-extrabold underline decoration-2 underline-offset-4"
            >
              Ask for another day
            </a>
          ) : null}
        </Screen>
      </Desk>
    );
  }

  const date = done ?? view.date;
  if (date) {
    return (
      <DateSet
        date={date}
        them={ask.to}
        look={ask.look}
        link={link}
        timeZone={view.timeZone}
        celebrate={done !== null}
        note={view.planId && api.callOff ? <CallOff them={ask.to} callOff={api.callOff} /> : null}
        foot={
          <ShareLink
            them={ask.to}
            label={`Tell ${ask.to}`}
            message="It's a date! The plan is here:"
            url={link}
            deliver={api.deliver}
          />
        }
      />
    );
  }

  if (view.state === "waiting") {
    return (
      <Desk look={ask.look}>
        <Screen
          key="waiting"
          title={copied ? `Now paste it to ${ask.to}` : sent ? `Now it's up to ${ask.to}` : `Send it to ${ask.to}`}
          lead={
            copied || sent
              ? `${ask.to}'s answer shows up right here. We'll email you too.`
              : `${ask.to} only needs this link. No app, no account.`
          }
          foot={
            <ShareLink
              them={ask.to}
              label={sent ? "Send it again" : `Text it to ${ask.to}`}
              message={`${ask.to}, I made you something:`}
              url={link}
              onShared={(how) => {
                setSent(true);
                setCopied(how === "copied");
              }}
              deliver={api.deliver}
            />
          }
        >
          <div className="tilt-b mx-auto mt-3 w-full max-w-[330px]">
            <AskCard look={ask.look} to={ask.to} from={ask.from} />
          </div>
        </Screen>
      </Desk>
    );
  }

  if (view.state === "no") {
    return (
      <Desk look={ask.look}>
        <Screen
          key="no"
          title={`${ask.to} can't make it`}
          lead="It took guts to ask, and now you know."
          foot={newAskHref ? <MainLink href={newAskHref}>Make another ask</MainLink> : null}
        >
          {view.note ? <Quote from={ask.to}>{view.note}</Quote> : null}
        </Screen>
      </Desk>
    );
  }

  return view.answer ? (
    <Planning
      view={view}
      answer={view.answer}
      guess={guess}
      api={api}
      draftKey={draftKey}
      inAddress={inAddress}
      newAskHref={newAskHref}
      leftOutNote={leftOutNote}
      onSet={(plan) => setDone(dateView(plan, "asker", "share"))}
    />
  ) : null;
}

/** Hard to do by accident, easy to find when something comes up. */
function CallOff({ them, callOff }: { them: string; callOff: () => Promise<void> }) {
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState<string | null>(null);
  const question = useRef<HTMLHeadingElement>(null);
  const opener = useRef<HTMLButtonElement>(null);

  // It opens at the bottom of the page, half behind the button that's always there.
  useEffect(() => {
    if (!sure) return;
    question.current?.focus({ preventScroll: true });
    question.current?.scrollIntoView({ block: "center" });
  }, [sure]);

  if (!sure) {
    return (
      <QuietButton ref={opener} className="mt-5" onClick={() => setSure(true)}>
        I have to call it off
      </QuietButton>
    );
  }
  return (
    <div className="paper mt-7 rounded-lg px-5 py-4">
      <h2 ref={question} tabIndex={-1} className="text-xl font-black outline-none">
        Call it off?
      </h2>
      <p className="mt-1 font-bold leading-snug">You can&apos;t turn this back on. {them} sees it on the same link.</p>
      <div className="mt-4 grid gap-3">
        <Trouble>{trouble}</Trouble>
        <Pick
          onClick={() => {
            setSure(false);
            requestAnimationFrame(() => opener.current?.focus());
          }}
        >
          Keep our date
        </Pick>
        <Pick
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setTrouble(null);
            try {
              await callOff();
            } catch (error) {
              setTrouble(error instanceof Error ? error.message : "That didn't work. Try again in a moment.");
              setBusy(false);
            }
          }}
        >
          {busy ? "Calling it off" : "Call it off"}
        </Pick>
      </div>
    </div>
  );
}

function Quote({ from, children }: { from: string; children: string }) {
  return (
    <figure className="paper tilt-a rounded-lg px-5 py-4">
      <blockquote dir="auto" className="break-words text-lg font-extrabold leading-snug">“{children}”</blockquote>
      <figcaption className="mt-1 font-bold text-[var(--faint)]">{from}</figcaption>
    </figure>
  );
}

function Planning({
  view,
  answer,
  guess,
  api,
  draftKey,
  inAddress,
  newAskHref,
  leftOutNote,
  onSet,
}: {
  view: AskerView;
  answer: NonNullable<AskerView["answer"]>;
  guess: Now;
  api: AskerApi;
  draftKey: string | null;
  inAddress: boolean;
  newAskHref: string | null;
  leftOutNote?: string;
  onSet: (plan: Plan) => void;
}) {
  const { ask, timeZone } = view;
  const { to, look } = ask;
  const now = useNow(timeZone, guess);
  const ahead = (time: TimeKey) => isAhead(time, now.today, now.minute);
  const theirs = answer.times.filter(ahead);
  const shared = sharedTimes(ask.times, theirs);
  const late = theirs.length === 0;

  const [start] = useState<Draft>(() => (view.made ? { ...EMPTY, ...view.made.half } : EMPTY));
  const [half, setHalf, forget] = useDraft(draftKey, start, readHalf);
  // Their own times count again only when none of the ones on the card worked.
  const times = shared.length > 0 ? shared : half.times.filter((time) => theirs.includes(time));

  const [made, setMade] = useState(view.made);
  // Newer ones come from another tab. Older ones can come with going back a page, and don't count.
  if (view.made && view.made.at > (made?.at ?? "")) setMade(view.made);
  const changes = made?.at === half.changes.at ? half.changes.choices : [];
  /** The plans with their changes, put together the way the server does it. */
  const plans = (made?.plans ?? []).map((plan) => {
    const choice = changes.find(({ id }) => id === plan.id);
    return (choice && applyChoice([plan], choice, { timeZone, asker: made!.half, asked: answer })) ?? plan;
  });

  const [home] = useState<Step>(view.made ? "plans" : "reply");
  const { step, go, back } = useSteps<Step>(STEPS, {
    inAddress,
    draftKey,
    home,
    before: { when: "reply", from: shared.length > 0 ? "reply" : "when", "plan-2": "plans", "plan-3": "plans" },
    fits: (wanted) => {
      if (late) return wanted;
      if (wanted === "when" && shared.length > 0) return "from";
      if (wanted === "from" && times.length === 0) return "when";
      if (!wanted.startsWith("plan")) return wanted;
      if (!made) return "reply";
      return plans.some((plan) => stepOf(plan) === wanted) ? wanted : "plans";
    },
  });
  useNoSteps(inAddress && late);
  const [finding, setFinding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useTrouble(step);

  const change = (part: Partial<Draft>) => {
    setTrouble(null);
    setHalf((latest) => ({ ...latest, ...part }));
  };

  const toggle = (id: string) => {
    if (half.picks.includes(id)) return change({ picks: half.picks.filter((pick) => pick !== id) });
    if (half.picks.length === MAX_PICKS) return setTrouble(`That's ${MAX_PICKS}. Put one back to swap it.`);
    change({ picks: [...half.picks, id] });
  };

  const find = async () => {
    if (!half.area) return setTrouble("Pick the part of town you'd leave from.");
    setTrouble(null);
    setFinding(true);
    try {
      setMade(await api.plan({ picks: half.picks, times, area: half.area, reach: half.reach }));
      if (step !== "plans") go("plans");
    } catch (error) {
      setTrouble(error instanceof Error ? error.message : "That didn't work. Try again in a moment.");
    }
    setFinding(false);
  };

  const set = async (plan: Plan) => {
    setBusy(true);
    setTrouble(null);
    try {
      await api.set(toChoice(plan), half.mode);
      onSet(plan);
      forget();
    } catch (error) {
      setTrouble(error instanceof Error ? error.message : "That didn't work. Try again in a moment.");
      setBusy(false);
    }
  };

  if (late) {
    return (
      <Desk look={look}>
        <Screen
          key="late"
          title="Those days have gone by"
          lead={`${to} said yes, but every day they picked is over. Send a new ask with days that are still ahead.`}
          foot={newAskHref ? <MainLink href={newAskHref}>Ask {to} again</MainLink> : null}
        />
      </Desk>
    );
  }

  if (finding) {
    return (
      <Desk look={look}>
        <Finding them={to} />
      </Desk>
    );
  }

  switch (step) {
    case "reply": {
      const added = half.picks.filter((id) => !answer.picks.includes(id));
      return (
        <Desk look={look}>
          <Screen
            key="reply"
            title={`${to} said yes!`}
            lead={
              shared.length > 0
                ? `You're both free ${timesText(shared)}.`
                : `None of your times worked for ${to}, but they sent some that do.`
            }
            foot={
              <>
                <Trouble>{trouble}</Trouble>
                <MainButton onClick={() => go(times.length === 0 ? "when" : "from")}>Next</MainButton>
              </>
            }
          >
            <Party when={half.picks.length === 0 && (draftKey ? `${draftKey}:yes` : true)} />
            {answer.note ? (
              <div className="mb-7">
                <Quote from={to}>{answer.note}</Quote>
              </div>
            ) : null}
            <h2 className="text-xl font-black">What {to} feels like doing</h2>
            <p className="mt-0.5 font-bold text-[var(--soft)]">Tap the ones you&apos;re into too.</p>
            <ul className="mt-4 grid grid-cols-3 gap-x-3 gap-y-5">
              {answer.picks.map((id) => (
                <li key={id}>
                  <Agree id={id} on={half.picks.includes(id)} look={look} onToggle={() => toggle(id)} />
                </li>
              ))}
            </ul>
            <h2 className="mt-8 text-xl font-black">And you?</h2>
            <ul className="mt-3 grid grid-cols-3 gap-x-3 gap-y-5">
              {added.map((id) => (
                <li key={id}>
                  <Agree
                    id={id}
                    on
                    look={look}
                    onToggle={(button) => {
                      focusTitle(button);
                      toggle(id);
                    }}
                  />
                </li>
              ))}
              {half.picks.length < MAX_PICKS ? (
                <li>
                  <button
                    type="button"
                    onClick={() => go("add")}
                    className="flex w-full flex-col items-center gap-1.5 rounded-2xl text-center"
                  >
                    <span className="grid aspect-square w-full max-w-[7.2rem] place-items-center p-[9%]">
                      <span className="stuck pick grid h-full w-full place-items-center rounded-full">
                        <Icon name="plus" className="h-9 w-9" />
                      </span>
                    </span>
                    <span className="text-[0.95rem] font-black leading-[1.15]">Add an idea</span>
                  </button>
                </li>
              ) : null}
            </ul>
            {answer.needs.length > 0 ? (
              <p className="paper mt-8 rounded-lg px-5 py-4 font-bold leading-snug">
                Good to know about {to}: {list(answer.needs.map((need) => NEED_NAMES[need].toLowerCase()))}. We plan
                around that.
              </p>
            ) : null}
          </Screen>
        </Desk>
      );
    }

    case "add":
      return (
        <Desk look={look}>
          <Screen
            key="add"
            onBack={back}
            title="What are you into?"
            lead={`Up to ${MAX_PICKS}, with the ones you agreed on.`}
            foot={
              <>
                <Trouble>{trouble}</Trouble>
                <TrayBar
                  picks={half.picks}
                  max={MAX_PICKS}
                  look={look}
                  onRemove={toggle}
                  next="Done"
                  onNext={back}
                />
              </>
            }
          >
            <IdeaSheet
              times={shared.length > 0 ? shared : theirs}
              picks={half.picks}
              onToggle={toggle}
              look={look}
              nothing={`Nothing called that when ${shared.length > 0 ? "you're both" : `${to} is`} free. Try another word.`}
            />
          </Screen>
        </Desk>
      );

    case "when":
      return (
        <Desk look={look}>
          <Screen
            key="when"
            onBack={back}
            title="Find a time"
            lead={`${to} can do these. Tap the ones you could do too.`}
            foot={
              <>
                <Trouble>{trouble}</Trouble>
                <MainButton onClick={() => (times.length > 0 ? go("from") : setTrouble("Tap at least one time that works."))}>
                  Next
                </MainButton>
              </>
            }
          >
            <OfferedTimes offered={theirs} on={half.times} onChange={(next) => change({ times: next })} />
          </Screen>
        </Desk>
      );

    case "from":
      return (
        <Desk look={look}>
          <Screen
            key="from"
            onBack={back}
            title="Where are you coming from?"
            lead={`We'll look for places between you and ${to}.`}
            foot={
              <>
                <Trouble>{trouble}</Trouble>
                <MainButton onClick={find}>Find our date</MainButton>
              </>
            }
          >
            <AreaPicker
              label="Where you're coming from"
              value={half.area}
              onChange={(area) => change({ area })}
              search={api.search}
              locate={api.locate}
            />
            <p className="mt-4 flex items-start gap-2.5 font-bold leading-snug">
              <Icon name="lock" className="mt-0.5 h-5 w-5" />
              <span>{to} never sees this. You don&apos;t see theirs either, only how long it takes each of you.</span>
            </p>
            <ReachPicker value={half.reach} onChange={(reach) => change({ reach })} />
          </Screen>
        </Desk>
      );

    case "plans": {
      const { leftOut } = made!;
      return (
        <Desk look={look}>
          <Screen
            key="plans"
            onBack={back}
            title={
              plans.length === 0 ? "Nothing fits yet" : plans.length === 1 ? "Here's your date" : `${NUMBERS[plans.length]} ways this could go`
            }
            lead={
              plans.length === 0
                ? "Try another idea, or go a little further."
                : "Open one to change it. Nothing is sent until you say so."
            }
            foot={
              trouble || plans.length === 0 ? (
                <>
                  <Trouble>{trouble}</Trouble>
                  {plans.length === 0 ? <MainButton onClick={() => go("reply")}>Change our ideas</MainButton> : null}
                </>
              ) : null
            }
          >
            <div className="grid gap-6">
              {plans.map((plan) => (
                <PlanTicket key={plan.id} plan={plan} them={to} look={look} onOpen={() => go(stepOf(plan))} />
              ))}
            </div>
            {leftOut.length > 0 ? (
              <div className="paper mt-8 rounded-lg px-5 py-4">
                <h2 className="font-black">Not this time</h2>
                <ul className="mt-1 grid gap-1 font-bold leading-snug text-[var(--faint)]">
                  {leftOut.map((left) => (
                    <li key={left.id}>
                      <span className="text-[var(--ink)]">{ideaName(left.id)}:</span> {leftOutText(left.why, to)}
                    </li>
                  ))}
                </ul>
                {leftOutNote && leftOut.some((left) => left.why === "place") ? (
                  <p className="mt-2.5 font-bold leading-snug">{leftOutNote}</p>
                ) : null}
              </div>
            ) : null}
            <div className="mt-6 grid gap-1">
              {half.area && leftOut.some(({ why }) => why === "failed") ? (
                <QuietButton onClick={find}>Look for places again</QuietButton>
              ) : null}
              {plans.length > 0 ? <QuietButton onClick={() => go("reply")}>Change our ideas</QuietButton> : null}
              {half.reach < 60 && (plans.length === 0 || leftOut.some(({ why }) => why === "place" || why === "far")) ? (
                <QuietButton onClick={() => go("from")}>I could go further</QuietButton>
              ) : null}
            </div>
          </Screen>
        </Desk>
      );
    }

    case "plan-1":
    case "plan-2":
    case "plan-3": {
      const plan = plans.find((entry) => stepOf(entry) === step)!;
      const setting: PlanSetting = { timeZone, asker: made!.half, asked: answer };
      const original = JSON.stringify(toChoice(made!.plans.find(({ id }) => id === plan.id)!));
      const others = changes.filter(({ id }) => id !== plan.id);
      const keep = (choices: Choice[]) => change({ changes: { at: made!.at, choices } });
      return (
        <Desk look={look}>
          <Screen
            key={step}
            onBack={back}
            title={plan.label}
            foot={
              <>
                <Trouble>{trouble}</Trouble>
                <MainButton busy={busy} onClick={() => set(plan)}>
                  {busy ? "Setting the date" : "Make it a date"}
                </MainButton>
              </>
            }
          >
            <PlanEditor
              plan={plan}
              setting={setting}
              them={to}
              look={look}
              mode={half.mode}
              onChange={(next) => keep([...others, toChoice(next)])}
              onUndo={JSON.stringify(toChoice(plan)) === original ? null : () => keep(others)}
              onMode={(mode) => change({ mode })}
            />
          </Screen>
        </Desk>
      );
    }
  }
}

const NUMBERS = ["No", "One", "Two", "Three"] as const;

/** One of their ideas. A heart means you're both into it. */
function Agree({
  id,
  on,
  look,
  onToggle,
}: {
  id: string;
  on: boolean;
  look: LookId;
  onToggle: (button: HTMLButtonElement) => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={(event) => onToggle(event.currentTarget)}
      className="idea relative flex h-full w-full flex-col items-center rounded-2xl pb-1 text-center"
    >
      <Sticker id={id} look={look} className="max-w-[7.2rem]" />
      {on ? (
        <span className="stick absolute -right-0.5 -top-1 grid h-9 w-9 place-items-center rounded-full border-[2.5px] border-white bg-[var(--main)] text-[var(--on-main)]">
          <Icon name="heart" filled className="h-5 w-5" />
        </span>
      ) : null}
      <span className="mt-1.5 text-[0.95rem] font-black leading-[1.15]">{getActivity(id)?.name}</span>
    </button>
  );
}

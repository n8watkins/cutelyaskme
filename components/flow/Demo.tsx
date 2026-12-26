"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from "react";
import { DEMO_ZONE, demoPlans, demoStory } from "@/lib/flow/demo";
import { startOfDemo } from "@/lib/flow/demo-start";
import { nowIn } from "@/lib/flow/times";
import type { Answer, Ask, Plan } from "@/lib/flow/types";
import { dateView, type DateMode, type Made } from "@/lib/flow/views";
import type { LookId } from "@/lib/looks";
import { applyChoice } from "@/lib/flow/plan";
import { AskedSide } from "./AskedSide";
import { AskerSide } from "./AskerSide";
import { useDraft } from "./hooks";
import { Icon } from "./icons";
import { NewAsk } from "./NewAsk";
import { Sticker } from "./Sticker";

/** Everything that would be on the server. */
type World = {
  ask: Ask;
  /** They have their link. */
  linked: boolean;
  /** How many texts have reached the other phone: the ask, then the date. */
  texts: 0 | 1 | 2;
  /** The last text they opened. */
  opened: 0 | 1 | 2;
  answer: Answer | null;
  no: string | null;
  made: Made | null;
  date: { plan: Plan; mode: DateMode } | null;
};

type Side = "yours" | "theirs";

/** Where they are in the demo, and how often they started over. */
type Game = { world: World; side: Side; run: number };
const asGame = (saved: unknown) => saved as Game;

const LINK = "cutelyaskme.app/invite/demo";
/** Long enough to see what it's doing. */
const THINKING = 1900;

const STEPS = ["The ask", "Sam's answer", "Your half", "The plans"] as const;

const never = () => () => {};

/**
 * On a phone, going back goes one screen back on the phone in front, the way it does in
 * the app. From a first screen it leaves the demo.
 */
function useBackInside(front: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const isInside = () => window.history.state?.demo === true;
    const enter = () => {
      if (!isInside() && !window.matchMedia("(min-width: 64rem)").matches) window.history.pushState({ demo: true }, "");
    };
    const back = () => {
      if (isInside()) return;
      const button = front.current?.querySelector<HTMLElement>('section.flex [aria-label="Back"]');
      if (!button) return window.history.back();
      enter();
      button.click();
    };
    document.addEventListener("click", enter);
    window.addEventListener("popstate", back);
    return () => {
      document.removeEventListener("click", enter);
      window.removeEventListener("popstate", back);
    };
  }, [front]);
}

const onlyHere = async () => {
  throw new Error("This demo only knows Los Angeles. The real app looks everywhere.");
};

type DemoProps = {
  /** Above everything on a computer. A phone has no room for it. */
  intro?: ReactNode;
  /** What to do next, once they've seen all of it. */
  next?: ReactNode;
};

/** The whole app on two phones, played by one person. Nothing is sent or kept. */
export function Demo(props: DemoProps) {
  // The demo is all about today, and only the browser knows which day that is.
  const live = useSyncExternalStore(never, () => true, () => false);
  return (
    <div className="demo flex h-dvh flex-col lg:h-auto lg:min-h-dvh">
      {live ? <Play {...props} /> : <p className="m-auto p-8 text-lg font-black">Setting up two phones</p>}
    </div>
  );
}

function Play({ intro, next }: DemoProps) {
  const [guess] = useState(() => nowIn(DEMO_ZONE));
  /** The card from the home page, if they wrote one there. */
  const [kept] = useState(startOfDemo);
  const [story] = useState(() => {
    const made = demoStory(guess.today);
    return { ...made, ask: { ...made.ask, ...kept } };
  });
  const [start] = useState<Game>({
    world: {
      ask: { ...story.ask, times: [] },
      linked: false,
      texts: 0,
      opened: 0,
      answer: null,
      no: null,
      made: null,
      date: null,
    },
    side: "yours",
    run: 0,
  });
  // Someone who looks at another page of ours can go on where they were, until tomorrow
  // or until they write another card.
  const key = `demo:${guess.today}:${JSON.stringify(kept)}`;
  const [{ world, side, run }, setGame] = useDraft(key, start, asGame);
  const { ask, answer, date } = world;
  const update = (part: Partial<World>) => setGame((now) => ({ ...now, world: { ...now.world, ...part } }));
  const setSide = (next: Side) => setGame((now) => ({ ...now, side: next }));
  const phonesInHand = useRef<HTMLDivElement>(null);
  useBackInside(phonesInHand);

  const replied = answer !== null || world.no !== null;
  const at = world.made ? 3 : replied ? 2 : world.texts > 0 ? 1 : 0;
  const turn: Side =
    world.texts === 0 ? "yours" : !replied ? "theirs" : world.no !== null || world.texts < 2 ? "yours" : "theirs";
  const over = world.no !== null || (world.texts === 2 && world.opened === 2);

  const jump = (step: number) => {
    const told = { ...start.world, ask: story.ask, linked: true, texts: 1, opened: 1 } as const;
    const answered = { ...told, answer: story.answer };
    setGame({
      world:
        step === 0
          ? start.world
          : step === 1
            ? { ...told, opened: 0 }
            : step === 2
              ? answered
              : { ...answered, made: demoPlans(guess.today, story.half, story.answer) },
      side: step === 1 ? "theirs" : "yours",
      run: run + 1,
    });
  };

  const yours = !world.linked ? (
    <NewAsk
      guess={guess}
      timeZone={DEMO_ZONE}
      start={{ ...ask, look: kept?.look ?? null }}
      draftKey={`${key}:${run}:ask`}
      sendLabel="Get my link"
      sendNote="In the app you sign in here, so the answer finds you."
      onSend={async (sent) => update({ ask: sent, linked: true })}
    />
  ) : (
    <AskerSide
      guess={guess}
      link={`https://${LINK}`}
      view={{
        id: "demo",
        token: "demo",
        ask,
        timeZone: DEMO_ZONE,
        state: date ? "set" : world.no !== null ? "no" : answer ? "yes" : "waiting",
        note: world.no ?? "",
        answer,
        made: world.made,
        date: date && dateView(date.plan, "asker", date.mode),
        planId: null,
      }}
      draftKey={`${key}:${run}:yours`}
      newAskHref={null}
      leftOutNote="This demo only knows about 200 places. The real app looks everywhere."
      api={{
        plan: async (half) => {
          await new Promise((done) => setTimeout(done, THINKING));
          const made = demoPlans(guess.today, half, answer!);
          update({ made });
          return made;
        },
        set: async (choice, mode) => {
          const { plans, half } = world.made!;
          const plan = applyChoice(plans, choice, { timeZone: DEMO_ZONE, asker: half, asked: answer! });
          if (!plan) throw new Error("That plan changed. Go back and open it again.");
          update({ date: { plan, mode } });
        },
        deliver: () => update({ texts: date ? 2 : 1 }),
        search: onlyHere,
      }}
    />
  );

  const unread = world.texts > world.opened;
  /** Their page changes once they've heard, so it all happens in order. */
  const known = world.texts === 2 ? date : null;
  const theirs =
    world.texts === 0 || unread ? (
      <Texts from={ask.from} look={ask.look} count={world.texts} onOpen={() => update({ opened: world.texts })} />
    ) : (
      <AskedSide
        guess={guess}
        view={{
          token: "demo",
          ask,
          timeZone: DEMO_ZONE,
          state: known ? "set" : answer ? "sent" : world.no !== null ? "no" : "open",
          picks: answer?.picks ?? [],
          date: known && dateView(known.plan, "asked", known.mode),
        }}
        link={`https://${LINK}`}
        draftKey={`${key}:${run}:theirs`}
        askHref={null}
        api={{
          reply: async (given) => update({ answer: given }),
          decline: async (note) => update({ no: note }),
          search: onlyHere,
        }}
      />
    );

  const names: Record<Side, string> = { yours: "Your phone", theirs: `${ask.to}'s phone` };
  const phones: [Side, ReactNode][] = [
    ["yours", yours],
    ["theirs", theirs],
  ];
  // After a no there's one more screen to see. After the date is set there isn't.
  const elsewhere = turn !== side && !(over && world.no === null);

  return (
    <div className="flex min-h-0 flex-1 flex-col lg:mx-auto lg:w-full lg:max-w-[1240px] lg:flex-row lg:items-center lg:justify-center lg:gap-12 lg:px-8 lg:py-8">
      <div className="shrink-0 lg:w-[19rem]">
        {intro ? <div className="hidden lg:block">{intro}</div> : null}
        <div className="flex items-center justify-between gap-3 px-4 py-1 lg:block lg:p-0">
          <p className="text-[0.92rem] font-bold leading-snug lg:text-lg">
            <b className="font-black">This is a demo.</b> You play both people, and nothing is sent.
          </p>
          <label className="demo-skip relative flex min-h-11 shrink-0 items-center gap-1 rounded-full px-3.5 text-[0.92rem] font-black lg:hidden">
            Skip to
            <Icon name="down" className="h-4 w-4" />
            <select
              value=""
              onChange={(event) => jump(Number(event.target.value))}
              className="absolute inset-0 cursor-pointer appearance-none opacity-0"
            >
              <option value="" disabled>
                Skip to
              </option>
              {STEPS.map((name, index) => (
                <option key={name} value={index}>
                  {name.replace("Sam", ask.to)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <ol className="mt-6 hidden gap-2 lg:grid">
          {STEPS.map((name, index) => (
            <li key={name}>
              <button
                type="button"
                aria-current={index === at ? "step" : undefined}
                onClick={() => jump(index)}
                className="demo-step flex min-h-12 w-full items-center gap-3 rounded-lg px-4 text-lg font-black"
              >
                <Icon name="heart" filled={index <= at} className="h-5 w-5" />
                {name.replace("Sam", ask.to)}
              </button>
            </li>
          ))}
        </ol>
        <p className="mt-4 hidden text-[0.95rem] font-bold leading-snug opacity-80 lg:block">
          {over
            ? `That's all of it. Tap "${STEPS[0]}" to start over.`
            : "Tap one to skip ahead with made-up answers. The demo knows a few real places in Los Angeles. The app looks everywhere."}
        </p>
        {over && next ? <div className="mt-5 hidden lg:block">{next}</div> : null}
      </div>

      <div role="tablist" aria-label="Whose phone" className="grid shrink-0 grid-cols-2 px-3 lg:hidden">
        {phones.map(([id]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={side === id}
            onClick={() => setSide(id)}
            className="demo-tab relative flex min-h-12 items-center justify-center gap-2 rounded-t-2xl px-2 font-black"
          >
            <span className="truncate">{names[id]}</span>
            {turn === id && elsewhere ? <span className="demo-dot h-2.5 w-2.5 rounded-full" /> : null}
          </button>
        ))}
      </div>

      <div ref={phonesInHand} className="flex min-h-0 flex-1 lg:flex-none lg:gap-10">
        {phones.map(([id, screen]) => (
          <section
            key={id}
            aria-label={names[id]}
            className={`min-h-0 min-w-0 flex-1 flex-col lg:flex lg:flex-none ${side === id ? "flex" : "hidden"}`}
          >
            <h2 className="mb-3 hidden items-center justify-center gap-2 text-lg font-black lg:flex">
              {names[id]}
              {turn === id && !over ? <span className="demo-dot h-2.5 w-2.5 rounded-full" /> : null}
            </h2>
            <Phone key={run} now={turn === id && !over}>
              {screen}
            </Phone>
          </section>
        ))}
      </div>

      {elsewhere || over ? (
        <div className="demo-next grid shrink-0 gap-2 px-4 pb-[max(0.8rem,env(safe-area-inset-bottom))] pt-3 lg:hidden">
          {elsewhere ? null : next}
          <button
            type="button"
            onClick={() => (elsewhere ? setSide(turn) : jump(0))}
            className="flex min-h-13 w-full items-center justify-center gap-2 rounded-full bg-white px-5 text-lg font-black text-[#2b1526]"
          >
            {!elsewhere ? "Start over" : turn === "theirs" ? `Now pick up ${ask.to}'s phone` : "Back to your phone"}
            {elsewhere ? <Icon name="next" className="h-5 w-5" /> : null}
          </button>
        </div>
      ) : null}
    </div>
  );
}

/** A computer shows both, so the one to tap next has a ring around it. */
function Phone({ now, children }: { now: boolean; children: ReactNode }) {
  return (
    <div className={`phone min-h-0 flex-1 lg:flex-none ${now ? "phone-now" : ""}`}>
      <div data-scroller className="phone-screen relative h-full overflow-y-auto overscroll-contain">
        {children}
      </div>
    </div>
  );
}

/** Their messages, because that's how a link really gets there. */
function Texts({ from, look, count, onOpen }: { from: string; look: LookId; count: number; onOpen: () => void }) {
  const scroller = useRef<HTMLDivElement>(null);
  return (
    <div ref={scroller} className="texts flex min-h-full flex-col px-4 pb-8 pt-5">
      <p className="text-center text-[0.95rem] font-bold text-[#5c5560]">{count === 0 ? "No new messages" : from}</p>
      {count === 0 ? (
        <p className="m-auto max-w-[15rem] text-center text-lg font-bold leading-snug text-[#5c5560]">
          Nothing here yet. When you send the ask, it lands on this phone.
        </p>
      ) : (
        <div className="mt-auto grid justify-items-start gap-2.5">
          <Bubble>{count === 1 ? "I made you something:" : "It's a date! The plan is here:"}</Bubble>
          <button
            type="button"
            onClick={onOpen}
            className="stick w-[17rem] overflow-hidden rounded-[1.3rem] bg-white text-left shadow-[0_1px_3px_rgb(0_0_0/0.18)]"
          >
            <span data-look={look} className="swatch grid h-36 place-items-center bg-[var(--desk)]">
              <Sticker id={count === 1 ? "ask" : "yes"} look={look} className="max-w-[8.5rem]" />
            </span>
            <span className="block px-4 py-3">
              <span className="block font-black leading-snug text-[#2b1526]">
                {count === 1 ? `${from} has a question for you` : `Your date with ${from}`}
              </span>
              <span className="block text-[0.9rem] font-bold text-[#6d6570]">Tap to open</span>
            </span>
          </button>
        </div>
      )}
    </div>
  );
}

function Bubble({ children }: { children: ReactNode }) {
  return (
    <p className="stick max-w-[17rem] rounded-[1.3rem] rounded-bl-md bg-[#e9e6ec] px-4 py-2.5 text-[1.05rem] font-semibold leading-snug text-[#2b1526]">
      {children}
    </p>
  );
}

"use client";

import Link from "next/link";
import { useRef, useState, type FocusEvent, type ReactNode } from "react";
import { AskForm } from "@/components/flow/AskCard";
import { Icon } from "@/components/flow/icons";
import { LookPicker } from "@/components/flow/LookPicker";
import { Sticker } from "@/components/flow/Sticker";
import { Desk, MainLink, QuietButton } from "@/components/flow/ui";
import { YesNo } from "@/components/flow/YesNo";
import { ACTIVITIES } from "@/lib/activities";
import { keepForDemo } from "@/lib/flow/demo-start";
import { BUILDER_URL, PORTFOLIO_URL, WAITLIST_URL } from "@/lib/landing";
import { getLook, looksFor, type LookId } from "@/lib/looks";
import { PlanNote } from "./PlanNote";
import { Route } from "./Route";
import { StickerSheet } from "./StickerSheet";
import "./landing.css";

/**
 * The home page for someone who isn't signed in: one ask, passed back and forth
 * down the page. What they type, pick and tap shows up in the next part.
 */
export function Landing({ today }: { today: string }) {
  const [look, setLook] = useState<LookId>(looksFor(today)[0].id);
  const [to, setTo] = useState("Sam");
  const [from, setFrom] = useState("Alex");
  const [yes, setYes] = useState(false);
  const [picks, setPicks] = useState<string[]>([]);
  const { question } = getLook(look);
  const toRef = useRef<HTMLInputElement>(null);
  const fromRef = useRef<HTMLInputElement>(null);
  const them = to.trim() || "Sam";
  const you = from.trim() || "Alex";
  const toDemo = () => keepForDemo({ to: them, from: you, look });

  // The two names are examples, so typing replaces them.
  const selectName = (event: FocusEvent) => {
    if (event.target instanceof HTMLInputElement && event.target.type === "text") event.target.select();
  };

  return (
    <Desk look={look} className="overflow-x-clip">
      <header className="mx-auto flex w-full max-w-[70rem] items-center justify-between px-5 pt-3 lg:px-10 lg:pt-5">
        <Link href="/" className="flow-name inline-flex min-h-11 items-center text-xl lg:text-2xl">
          Cutely Ask Me
        </Link>
        <Link href="/dashboard" className="inline-flex min-h-11 items-center text-lg font-extrabold underline decoration-2 underline-offset-4">
          Sign in
        </Link>
      </header>

      <main className="mx-auto w-full max-w-[70rem] px-5 lg:px-10">
        <section className="grid items-center gap-x-16 gap-y-9 pb-6 pt-5 lg:grid-cols-[1.12fr_1fr] lg:pt-8">
          <div className="min-w-0">
            <h1 className="flow-title home-title">
              <span className="block">Ask cutely.</span> <span className="block text-balance">Meet in the middle.</span>
            </h1>
            <p className="home-text mt-5 text-[var(--soft)]">
              Text them a card. They tap what sounds fun and when they&apos;re free, and you both get a real plan: a time, a
              place and a fair trip.
            </p>
            <Ctas className="mt-7" onDemo={toDemo} />
          </div>
          <div className="mx-auto w-full min-w-0 max-w-[24rem]" onFocus={selectName}>
            <AskForm look={look} to={to} from={from} onTo={setTo} onFrom={setFrom} toRef={toRef} fromRef={fromRef} />
            <div className="mt-5">
              <LookPicker today={today} value={look} onChange={setLook} wrap />
            </div>
            <p className="mt-2 text-balance text-center font-extrabold leading-snug">
              Write two names, pick a look, then follow the note down.
            </p>
          </div>
        </section>

        <Route to="left" />

        <Part
          side="left"
          title={<>{them} gets a link</>}
          text="It opens in their browser, with no app and no account. The No button is a joke that runs away. In the real thing there's a kind way to say no right under it."
        >
          <div role="group" aria-label="What they see" className="mx-auto max-w-[24rem]">
            <p className="paper tilt-b flow-name mx-auto mb-3 w-fit max-w-full text-balance rounded-2xl px-6 py-4 text-center text-2xl leading-tight">
              {them}, {question[0].toLowerCase() + question.slice(1)}
            </p>
            {yes ? (
              <div className="grid min-h-[clamp(12.5rem,28svh,15rem)] place-items-center content-center">
                <Sticker id="yes" look={look} className="stick max-w-[13rem]" />
                <p role="status" className="flow-name text-2xl">
                  {them} said yes!
                </p>
                <QuietButton onClick={() => setYes(false)}>Ask again</QuietButton>
              </div>
            ) : (
              <YesNo onYes={() => setYes(true)} />
            )}
          </div>
        </Part>

        <Route to="right" />

        <Part
          side="right"
          title={<>{them} taps what sounds fun</>}
          text={`Up to five of ${ACTIVITIES.length} ideas, then when they're free and roughly where they're coming from. We don't tell you where that is, only about how long it takes them.`}
        >
          <StickerSheet look={look} picks={picks} onPicks={setPicks} />
        </Part>

        <Route to="left" />

        <Part
          side="left"
          title="You get a date in the middle"
          text="Add what you'd like, and up to three plans come back: places for both of you, at a time that works, with a fair trip each. Swap a stop or keep it a surprise. Afterwards it's a scrapbook, with your photos in it."
        >
          <PlanNote look={look} them={them} picks={picks} />
        </Part>

        <Route to="middle" />

        <section className="pb-20 text-center lg:pb-28">
          <Sticker id="yes" look={look} className="mx-auto max-w-[13rem] lg:max-w-[16rem]" />
          <h2 className="flow-title home-part mx-auto">Someone on your mind?</h2>
          <p className="home-text mx-auto mt-4 text-[var(--soft)]">
            Join the waitlist and hear when it opens. We only email you about launch.
          </p>
          <Ctas className="mx-auto mt-7" onDemo={toDemo} />
        </section>
      </main>

      <footer className="mx-auto mt-auto flex w-full max-w-[70rem] flex-wrap items-center justify-between gap-x-8 px-5 pb-8 font-bold text-[var(--soft)] lg:px-10">
        <p>
          A small project by{" "}
          <a href={BUILDER_URL} className="inline-flex min-h-11 items-center underline underline-offset-4">
            n8builds.dev
          </a>
        </p>
        <a href={PORTFOLIO_URL} className="inline-flex min-h-11 items-center underline underline-offset-4">
          Portfolio
        </a>
      </footer>
    </Desk>
  );
}

/** `onDemo` runs before the demo opens, to take the names along. */
function Ctas({ className, onDemo }: { className: string; onDemo: () => void }) {
  return (
    <div className={`max-w-[27rem] ${className}`}>
      <div className="grid gap-4 min-[400px]:grid-cols-2">
        <MainLink href={WAITLIST_URL} className="whitespace-nowrap !px-4">
          Join the waitlist
        </MainLink>
        <Link
          href="/demo"
          onClick={onDemo}
          className="stuck pick flex min-h-14 items-center justify-center gap-2 whitespace-nowrap rounded-full px-4 text-lg font-extrabold"
        >
          Try the demo
          <Icon name="next" className="h-5 w-5" />
        </Link>
      </div>
      <p className="mt-4 text-balance text-[0.98rem] font-bold text-[var(--soft)]">
        In the demo you play both people, and nothing is sent.
      </p>
    </div>
  );
}

/** One leg of the way: what happens, next to the thing itself. */
function Part({ side, title, text, children }: { side: "left" | "right"; title: ReactNode; text: string; children: ReactNode }) {
  return (
    <section className="grid items-center gap-x-16 gap-y-7 lg:grid-cols-2">
      <div className={`min-w-0 ${side === "left" ? "lg:order-2" : ""}`}>
        <h2 className="flow-title home-part">{title}</h2>
        <p className="home-text mt-4 text-[var(--soft)]">{text}</p>
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

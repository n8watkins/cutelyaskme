"use client";

import { useEffect, useRef, type ComponentProps, type ReactNode } from "react";
import type { LookId } from "@/lib/looks";
import { Icon } from "./icons";
import "./flow.css";

/**
 * The desk everything lies on, in the colors of a look. It cuts off what sticks out
 * at the sides, or Safari lets the page wobble while the next screen slides in.
 */
export function Desk({ look, className = "", children }: { look: LookId; className?: string; children: ReactNode }) {
  return (
    <div data-look={look} className={`flow flex flex-col overflow-x-clip ${className}`}>
      {children}
    </div>
  );
}

/**
 * For the heading of a screen. A new screen starts at the top and hands its question
 * to a screen reader. Not the very first one: nobody went anywhere yet.
 */
export function useArrival() {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    // The page, or in the demo the phone it's on.
    const scroller = heading.current?.closest<HTMLElement>("[data-scroller]") ?? document.documentElement;
    if (scroller.dataset.moved) {
      scroller.scrollTo(0, 0);
      heading.current?.focus({ preventScroll: true });
    }
    scroller.dataset.moved = "true";
  }, []);
  return heading;
}

/** For when what they tapped is gone afterwards: the keyboard goes on from the title of the screen it was on. */
export function focusTitle(tapped: Element) {
  tapped.closest(".passed")?.querySelector("h1")?.focus({ preventScroll: true });
}

type ScreenProps = {
  title: ReactNode;
  lead?: ReactNode;
  step?: { at: number; of: number };
  onBack?: () => void;
  /** Stays in reach at the bottom, usually the one main button. */
  foot?: ReactNode;
  children?: ReactNode;
};

/** One question, one screen, one main button. Give it a `key` per step, or it won't count as a new one. */
export function Screen({ title, lead, step, onBack, foot, children }: ScreenProps) {
  const heading = useArrival();
  return (
    <div className="mx-auto flex w-full min-w-0 max-w-[460px] flex-1 flex-col px-5">
      <header className="flow-head flex shrink-0 items-center gap-3">
        {onBack ? (
          <button
            type="button"
            onClick={onBack}
            aria-label="Back"
            className="stuck pick -ml-0.5 grid h-11 w-11 shrink-0 place-items-center rounded-full"
          >
            <Icon name="back" className="h-5 w-5" />
          </button>
        ) : (
          <span className="flow-name text-lg text-[var(--on-desk)]">Cutely Ask Me</span>
        )}
        {step ? <Steps {...step} /> : null}
      </header>
      <div className="passed flex min-w-0 flex-1 flex-col pb-6">
        <h1 ref={heading} tabIndex={-1} className="flow-title mt-1">
          {title}
        </h1>
        {lead ? <p className="mt-2 text-[1.06rem] font-bold leading-snug text-[var(--soft)]">{lead}</p> : null}
        <div className="flow-body min-w-0 flex-1">{children}</div>
      </div>
      {foot ? <Foot>{foot}</Foot> : null}
    </div>
  );
}

function Foot({ children }: { children: ReactNode }) {
  return (
    <footer className="flow-foot sticky bottom-0 z-20 -mx-5 px-5">
      <div aria-hidden className="foot-fade absolute inset-x-0 bottom-0 top-[-1.5rem] -z-10" />
      {children}
    </footer>
  );
}

function Steps({ at, of }: { at: number; of: number }) {
  return (
    <div className="ml-auto flex items-center gap-1.5">
      <span className="sr-only">
        Step {at} of {of}
      </span>
      {Array.from({ length: of }, (_, index) => (
        <Icon
          key={index}
          name="heart"
          filled={index < at}
          className={`h-[1.15rem] w-[1.15rem] ${index < at ? "" : "opacity-45"}`}
        />
      ))}
    </div>
  );
}

const MAIN =
  "stuck main-button flex min-h-14 w-full items-center justify-center gap-2 rounded-full px-6 text-lg font-extrabold";

export function MainButton({ busy = false, className = "", children, ...props }: ComponentProps<"button"> & { busy?: boolean }) {
  return (
    <button
      type="button"
      {...props}
      aria-busy={busy || undefined}
      disabled={props.disabled || busy}
      className={`${MAIN} ${className}`}
    >
      {children}
    </button>
  );
}

/** The main button of a screen that leads to another page. */
export function MainLink({ className = "", ...props }: ComponentProps<"a">) {
  return <a {...props} className={`${MAIN} ${className}`} />;
}

/** A second choice under the main button. Plain text, so it never competes. */
export function QuietButton({ className = "", ...props }: ComponentProps<"button">) {
  return (
    <button
      type="button"
      {...props}
      className={`mx-auto flex min-h-11 items-center justify-center gap-2 rounded-full px-4 text-base font-extrabold underline decoration-2 underline-offset-4 ${className}`}
    />
  );
}

/** Something to choose, on or off. Without either it's a button that does something. */
export function Pick({ on, className = "", children, ...props }: ComponentProps<"button"> & { on?: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      {...props}
      className={`stuck pick inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full px-4 text-[0.98rem] font-extrabold ${className}`}
    >
      {children}
    </button>
  );
}

/**
 * One of a few that exclude each other. A real radio button underneath, so the
 * arrow keys work and a screen reader says "2 of 4".
 */
export function Radio({
  name,
  on,
  onPick,
  className = "",
  children,
}: {
  name: string;
  on: boolean;
  onPick: () => void;
  className?: string;
  children: ReactNode;
}) {
  return (
    <label className={`stuck pick relative cursor-pointer ${className}`}>
      <input type="radio" name={name} checked={on} onChange={onPick} className="sr-only" />
      {children}
    </label>
  );
}

/** What went wrong and what to do about it. Read out as soon as it appears. */
export function Trouble({ children }: { children: ReactNode }) {
  return (
    <div role="alert">
      {children ? (
        <p className="paper mb-3 rounded-lg px-4 py-3 text-[0.98rem] font-bold leading-snug">{children}</p>
      ) : null}
    </div>
  );
}

"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { noButtonLabels } from "@/lib/planner-copy";
import { party } from "./Party";

/** Room to keep between No and Yes, in pixels. Their white edges take 7 of it. */
const GAP = 12;
/** What a leaning No needs beside it, and how far its two ends may go up and down. */
const SIDES = 2;
const RISE = 3;

type Box = { x: number; y: number; width: number; height: number };

const between = (least: number, most: number) => least + Math.random() * Math.max(0, most - least);

/** Somewhere else in the box: over Yes, under it or, if there's room, beside it. */
function escape(room: { width: number; height: number }, yes: Box, no: Box): { x: number; y: number } {
  const right = room.width - no.width - SIDES;
  const bottom = room.height - no.height - RISE;
  const over = yes.y - GAP - RISE - no.height;
  const under = Math.min(bottom, yes.y + yes.height + GAP + RISE);
  let best = { x: no.x, y: no.y };
  let farthest = 0;
  for (let attempt = 0; attempt < 20 && farthest < 110; attempt += 1) {
    const x = between(SIDES, right);
    const beside = x + no.width + GAP <= yes.x || x >= yes.x + yes.width + GAP;
    const y = beside ? between(RISE, bottom) : Math.random() < 0.5 ? between(RISE, over) : between(under, bottom);
    const far = Math.hypot(x - no.x, y - no.y);
    if (far > farthest) {
      best = { x, y };
      farthest = far;
    }
  }
  return best;
}

/** Up to 4 degrees either way. A long one leans less, or its ends would land on Yes. */
function lean(width: number): string {
  const most = Math.min(4, (360 * RISE) / (Math.PI * width));
  return between(-most, most).toFixed(1);
}

/**
 * Yes, and a No that won't be caught. It's a joke, so there is always a real
 * way to say no right under it (see AskedSide).
 */
export function YesNo({ onYes }: { onYes: () => void }) {
  const room = useRef<HTMLDivElement>(null);
  const yes = useRef<HTMLButtonElement>(null);
  const no = useRef<HTMLButtonElement>(null);
  const [tries, setTries] = useState(0);
  const at = useRef({ x: 0, y: 0 });

  // Its words change with every try, so it moves once we know how wide it is.
  useLayoutEffect(() => {
    if (tries === 0 || !room.current || !yes.current || !no.current) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const button = no.current;
    const home = room.current.getBoundingClientRect();
    const box = (element: HTMLElement): Box => {
      const rect = element.getBoundingClientRect();
      return { x: rect.left - home.left, y: rect.top - home.top, width: rect.width, height: rect.height };
    };
    const next = escape(home, box(yes.current), {
      x: button.offsetLeft + at.current.x,
      y: button.offsetTop + at.current.y,
      width: button.offsetWidth,
      height: button.offsetHeight,
    });
    at.current = { x: next.x - button.offsetLeft, y: next.y - button.offsetTop };
    button.style.transform = `translate(${at.current.x}px, ${at.current.y}px) rotate(${lean(button.offsetWidth)}deg)`;
  }, [tries]);

  const dodge = () => setTries((count) => count + 1);

  return (
    <div ref={room} className="relative h-[clamp(12.5rem,28svh,15rem)] w-full">
      <button
        ref={yes}
        type="button"
        onClick={(event) => {
          void party(event.currentTarget, 60);
          onYes();
        }}
        className={`stuck main-button yes-button absolute top-1/2 h-16 -translate-x-1/2 -translate-y-1/2 rounded-full text-2xl font-black yes-${Math.min(tries, 4)}`}
      >
        Yes!
      </button>
      <button
        ref={no}
        type="button"
        // A mouse only has to come close. A finger has to try.
        onPointerEnter={(event) => {
          if (event.pointerType === "mouse") dodge();
        }}
        onClick={dodge}
        className="stuck pick no-button absolute right-0 top-1/2 -mt-[1.375rem] min-h-11 whitespace-nowrap rounded-full px-5 text-base font-extrabold"
      >
        {noButtonLabels[tries % noButtonLabels.length]}
      </button>
    </div>
  );
}

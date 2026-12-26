"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { noButtonLabels } from "@/lib/planner-copy";
import { party } from "./Party";

/** Room to keep between No and everything else, in pixels. */
const GAP = 14;
/** How far it leans, in degrees, and what its corners need beside it and above and below for that. */
const LEAN = 4;
const SIDES = 2;
const CORNERS = 8;

type Box = { x: number; y: number; width: number; height: number };

function touches(a: Box, b: Box) {
  return (
    a.x < b.x + b.width + GAP && b.x < a.x + a.width + GAP && a.y < b.y + b.height + GAP && b.y < a.y + a.height + GAP
  );
}

/** Somewhere else in the box: not on Yes, and not where it already is. */
function escape(room: { width: number; height: number }, yes: Box, no: Box): { x: number; y: number } {
  const maxX = Math.max(SIDES, room.width - no.width - SIDES);
  const maxY = Math.max(CORNERS, room.height - no.height - CORNERS);
  let best = { x: no.x > maxX / 2 ? SIDES : maxX, y: no.y > maxY / 2 ? CORNERS : maxY };
  let farthest = 0;
  for (let attempt = 0; attempt < 120; attempt += 1) {
    const spot = { x: SIDES + Math.random() * (maxX - SIDES), y: CORNERS + Math.random() * (maxY - CORNERS) };
    if (touches({ ...no, ...spot }, yes)) continue;
    const far = Math.hypot(spot.x - no.x, spot.y - no.y);
    if (far > farthest) {
      best = spot;
      farthest = far;
    }
    if (far > 110) break;
  }
  return best;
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
    button.style.transform = `translate(${at.current.x}px, ${at.current.y}px) rotate(${Math.round(Math.random() * 2 * LEAN - LEAN)}deg)`;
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
        className={`stuck main-button absolute left-1/2 top-1/2 h-16 w-44 max-[350px]:w-36 -translate-x-1/2 -translate-y-1/2 rounded-full text-2xl font-black yes-${Math.min(tries, 4)}`}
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

"use client";

import type { CreateTypes } from "canvas-confetti";
import { useEffect, useRef, useState } from "react";

/**
 * Draws on the page itself. By default the library draws in a worker, and Safari can
 * crash when someone leaves the page while that one is still busy.
 */
let confetti: CreateTypes | undefined;

/** Confetti out of an element, unless they asked their phone for less motion. */
export async function party(from: Element | null, amount = 90): Promise<void> {
  if (!from || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const box = from.getBoundingClientRect();
  confetti ??= (await import("canvas-confetti")).default.create(undefined, { resize: true });
  void confetti({
    particleCount: amount,
    spread: 75,
    startVelocity: 38,
    origin: { x: (box.left + box.width / 2) / innerWidth, y: Math.max(0.2, box.top / innerHeight) },
    colors: ["#ff7aaa", "#ffdf7e", "#9fe0be", "#7cc8f5", "#ffffff"],
    zIndex: 60,
  });
}

function firstTime(key: string): boolean {
  try {
    if (localStorage.getItem(key)) return false;
    localStorage.setItem(key, "1");
    return true;
  } catch {
    return false;
  }
}

/** Confetti where this is put. `true` is now, a key is only the first time this phone gets here. */
export function Party({ when }: { when: boolean | string }) {
  const spot = useRef<HTMLSpanElement>(null);
  // Only what it was at first counts, so nothing they tap later sets it off again.
  const [first] = useState(when);
  useEffect(() => {
    if (first === true || (first && firstTime(first))) void party(spot.current);
  }, [first]);
  return <span ref={spot} aria-hidden className="block" />;
}

"use client";

import { useCallback, useEffect, useRef, type RefObject } from "react";
import type { ScrollState } from "./world/world";

const clamp = (n: number) => Math.min(1, Math.max(0, n));

/**
 * Turns native scrolling into a place in the story. Sections marked
 * `data-scene` drive the camera: it holds while one fills the screen and
 * travels between them. Blocks marked `data-panel` fade as they leave, so the
 * island has the screen to itself on the way. `view` is as tall as the screen
 * with the browser's own bars on it, like the scenes are. The window's own
 * height won't do: it grows when the bars hide, and Safari changes it a moment
 * before the page follows.
 */
export function useScrollWorld(
  root: RefObject<HTMLElement | null>,
  view: RefObject<HTMLElement | null>,
  still: boolean,
  onMove: (state: ScrollState) => void,
) {
  const scroll = useRef<ScrollState>({ index: 0, t: 0, local: 0 });
  const scenes = useRef<{ id: string; top: number; end: number }[]>([]);
  // Where the page was last put, or where a button is taking it. Null once the visitor has moved
  // on. Before that, it counts more than where the page is: with Safari's old heights, a turned
  // phone's page can be too short to get there.
  const goal = useRef<{ index: number; local: number; y: number; there: boolean } | null>(null);
  const report = useRef(onMove);
  useEffect(() => {
    report.current = onMove;
  }, [onMove]);

  useEffect(() => {
    const main = root.current;
    if (!main) return;
    let panels: { node: HTMLElement; top: number; end: number }[] = [];
    const size = () => ({ width: document.documentElement.clientWidth, height: view.current?.clientHeight || window.innerHeight });
    let screen = size();
    // The text field in use, while all of it is on the screen. The keyboard mustn't push it off.
    let typing: HTMLInputElement | null = null;
    const lookForField = () => {
      const field = document.activeElement;
      typing = null;
      if (!(field instanceof HTMLInputElement) || field.type !== "text") return;
      const { top, bottom } = field.getBoundingClientRect();
      if (top >= 0 && bottom <= window.innerHeight) typing = field;
    };

    const update = () => {
      const y = window.scrollY;
      const all = scenes.current;
      let index = 0;
      while (index < all.length - 1 && y >= all[index + 1].top) index += 1;
      const here = all[index];
      const next = all[index + 1];
      if (!here) return;
      const local = here.end > here.top ? clamp((y - here.top) / (here.end - here.top)) : 0;
      const t = next && y > here.end ? clamp((y - here.end) / (next.top - here.end)) : 0;
      Object.assign(scroll.current, { index, t, local });
      report.current(scroll.current);

      for (const { node, top, end } of panels) {
        const away = (y < top ? top - y : y > end ? y - end : 0) / screen.height;
        const shown = still ? 1 : 1 - clamp((away - 0.1) / 0.42);
        node.style.opacity = shown === 1 ? "" : shown.toFixed(3);
      }
      lookForField();
    };
    const measure = () => {
      const y = window.scrollY;
      const span = (node: HTMLElement) => {
        const box = node.getBoundingClientRect();
        const top = box.top + y;
        return { node, id: node.id, top, end: top + Math.max(0, box.height - screen.height) };
      };
      scenes.current = [...main.querySelectorAll<HTMLElement>("[data-scene]")].map(span);
      panels = [...main.querySelectorAll<HTMLElement>("[data-panel]")].map(span);
    };
    /**
     * Every height on the page follows the screen's, so a new size means going back to the
     * same point in the story. The height can change on its own: in Safari a moment after
     * a turn, and in some apps' browsers when their bars hide or the keyboard opens.
     */
    const goBack = (turned: boolean, shorter: boolean) => {
      let { index, t, local } = goal.current ? { ...goal.current, t: 0 } : scroll.current;
      if (turned) {
        // The nearest scene, not the empty stretch between two.
        if (t > 0.5) [index, local] = [index + 1, 0];
        t = 0;
      }
      measure();
      const { top, end } = scenes.current[index];
      window.scrollTo({ top: t > 0 ? end + (scenes.current[index + 1].top - end) * t : top + (end - top) * local, behavior: "instant" });
      if (shorter) typing?.scrollIntoView({ block: "nearest", behavior: "instant" });
      goal.current = t > 0 ? null : { index, local, y: window.scrollY, there: true };
    };
    let turnedAt = -Infinity;
    const refresh = () => {
      const { width, height } = screen;
      screen = size();
      if (screen.width !== width) turnedAt = performance.now();
      // Heights that come a moment after the width are still part of the turn.
      if (screen.width !== width || screen.height !== height) goBack(performance.now() - turnedAt < 1000, screen.height < height);
      else measure();
      update();
    };
    const move = () => {
      const { width, height } = size();
      // A new size moves the page as well, and that isn't the visitor.
      if (width !== screen.width || height !== screen.height) return refresh();
      if (goal.current) {
        const there = Math.abs(window.scrollY - goal.current.y) <= 1;
        if (goal.current.there && !there) goal.current = null;
        else goal.current.there = there;
      }
      update();
    };
    // A glide is over when a finger, a wheel or a key takes over, or when it stops short.
    const endGlide = () => {
      if (!goal.current?.there) goal.current = null;
    };

    measure();
    update();
    const watcher = new ResizeObserver(refresh);
    watcher.observe(main);
    window.addEventListener("scroll", move, { passive: true });
    window.addEventListener("resize", refresh);
    main.addEventListener("focusin", lookForField);
    const enders = ["pointerdown", "wheel", "keydown", "scrollend"];
    for (const type of enders) window.addEventListener(type, endGlide, { capture: true, passive: true });
    return () => {
      watcher.disconnect();
      window.removeEventListener("scroll", move);
      window.removeEventListener("resize", refresh);
      main.removeEventListener("focusin", lookForField);
      for (const type of enders) window.removeEventListener(type, endGlide, { capture: true });
    };
  }, [root, view, still]);

  /** Scrolls to a scene, or to a point inside it. */
  const goTo = useCallback(
    (id: string, local = 0) => {
      const index = scenes.current.findIndex((one) => one.id === id);
      if (index < 0) return;
      const { top, end } = scenes.current[index];
      const y = top + (end - top) * local;
      goal.current = { index, local, y, there: false };
      window.scrollTo({ top: y, behavior: still ? "auto" : "smooth" });
    },
    [still],
  );

  return { scroll, goTo };
}

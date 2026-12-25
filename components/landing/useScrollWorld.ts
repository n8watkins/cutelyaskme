"use client";

import { useEffect, useRef, type RefObject } from "react";
import type { ScrollState } from "./world/world";

const clamp = (n: number) => Math.min(1, Math.max(0, n));

/**
 * Turns native scrolling into a place in the story. Sections marked
 * `data-scene` drive the camera: it holds while one fills the screen and
 * travels between them. Blocks marked `data-panel` fade as they leave, so the
 * island has the screen to itself on the way. `view` is as tall as the screen
 * with the browser's own bars on it.
 */
export function useScrollWorld(
  root: RefObject<HTMLElement | null>,
  view: RefObject<HTMLElement | null>,
  still: boolean,
  onMove: (state: ScrollState) => void,
) {
  const state = useRef<ScrollState>({ index: 0, t: 0, local: 0 });
  const report = useRef(onMove);
  useEffect(() => {
    report.current = onMove;
  }, [onMove]);

  useEffect(() => {
    const main = root.current;
    if (!main) return;
    let scenes: { top: number; end: number }[] = [];
    let panels: { node: HTMLElement; top: number; end: number }[] = [];
    const size = () => `${document.documentElement.clientWidth} ${view.current?.clientHeight}`;
    let was = size();

    const update = () => {
      const y = window.scrollY;
      const screen = window.innerHeight;
      let index = 0;
      while (index < scenes.length - 1 && y >= scenes[index + 1].top) index += 1;
      const here = scenes[index];
      const next = scenes[index + 1];
      if (!here) return;
      const local = here.end > here.top ? clamp((y - here.top) / (here.end - here.top)) : 0;
      const t = next && y > here.end ? clamp((y - here.end) / (next.top - here.end)) : 0;
      Object.assign(state.current, { index, t, local });
      report.current(state.current);

      for (const { node, top, end } of panels) {
        const away = (y < top ? top - y : y > end ? y - end : 0) / screen;
        const shown = still ? 1 : 1 - clamp((away - 0.1) / 0.42);
        node.style.opacity = shown === 1 ? "" : shown.toFixed(3);
      }
    };
    const measure = () => {
      const y = window.scrollY;
      const span = (node: HTMLElement) => {
        const box = node.getBoundingClientRect();
        const top = box.top + y;
        return { top, end: top + Math.max(0, box.height - window.innerHeight) };
      };
      scenes = [...main.querySelectorAll<HTMLElement>("[data-scene]")].map(span);
      panels = [...main.querySelectorAll<HTMLElement>("[data-panel]")].map((node) => ({ node, ...span(node) }));
    };
    const refresh = () => {
      // Turning a phone changes every height on the page. Stay with the scene that was on
      // the screen, also when Safari gives the new width first and the new heights later.
      const { index, t, local } = state.current;
      const turned = was !== (was = size());
      measure();
      const { top, end } = scenes[index];
      if (turned) window.scrollTo({ top: t > 0.5 ? scenes[index + 1].top : top + (end - top) * local, behavior: "instant" });
      update();
    };

    refresh();
    const watcher = new ResizeObserver(refresh);
    watcher.observe(main);
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", refresh);
    return () => {
      watcher.disconnect();
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", refresh);
    };
  }, [root, view, still]);

  return state;
}

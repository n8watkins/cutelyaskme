"use client";

import { useLayoutEffect, useRef } from "react";
import { getActivity } from "@/lib/activities";
import type { LookId } from "@/lib/looks";
import { Sticker } from "./Sticker";

type TrayProps = { picks: readonly string[]; max: number; look: LookId; onRemove: (id: string) => void };

/** The tray with the way on next to it, so the sheet keeps as much room as it can. */
export function TrayBar({ next, onNext, ...tray }: TrayProps & { next: string; onNext: () => void }) {
  return (
    <div className="paper flex items-center justify-between gap-2 rounded-full py-1.5 pl-3 pr-1.5">
      <Tray {...tray} />
      <button
        type="button"
        onClick={onNext}
        className="main-button min-h-13 rounded-full px-5 text-lg font-extrabold active:translate-y-0.5"
      >
        {next}
      </button>
    </div>
  );
}

/** Where the stickers you picked end up. Tap one to put it back. */
function Tray({ picks, max, look, onRemove }: TrayProps) {
  const tray = useRef<HTMLUListElement>(null);
  const before = useRef<readonly string[]>(picks);

  // A new sticker flies over from where it was peeled.
  useLayoutEffect(() => {
    const added = picks.find((id) => !before.current.includes(id));
    before.current = picks;
    if (!added || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const landed = tray.current?.querySelector<HTMLElement>(`[data-picked="${added}"]`);
    const peeled = tray.current?.closest(".flow")?.querySelector<HTMLElement>(`[data-idea="${added}"] .sticker`);
    if (!landed || !peeled) return;
    const to = landed.getBoundingClientRect();
    const from = peeled.getBoundingClientRect();
    if (to.width === 0 || from.width === 0) return;
    const x = from.left + from.width / 2 - to.left - to.width / 2;
    const y = from.top + from.height / 2 - to.top - to.height / 2;
    landed.animate(
      [
        { transform: `translate(${x}px, ${y}px) scale(${from.width / to.width}) rotate(-10deg)` },
        { transform: `translate(${x * 0.35}px, ${y * 0.5 - 26}px) scale(1.5) rotate(9deg)`, offset: 0.6 },
        { transform: "none" },
      ],
      { duration: 460, easing: "cubic-bezier(0.3, 0.9, 0.4, 1)" },
    );
  }, [picks]);

  return (
    <ul ref={tray} aria-label={`Your picks, ${picks.length} of ${max}`} className="flex min-w-0 flex-1 gap-1">
      {Array.from({ length: max }, (_, index) => {
        const id = picks[index];
        return (
          <li key={id ?? `empty-${index}`} className="aspect-square min-w-0 max-w-[3.2rem] flex-1">
            {id ? (
              <button
                type="button"
                data-picked={id}
                onClick={() => onRemove(id)}
                aria-label={`Put back ${getActivity(id)?.name ?? id}`}
                className="block h-full w-full rounded-2xl"
              >
                <Sticker id={id} look={look} />
              </button>
            ) : (
              <span aria-hidden className="block h-full w-full rounded-2xl border-[2.5px] border-dashed border-[var(--faint)] opacity-35" />
            )}
          </li>
        );
      })}
    </ul>
  );
}

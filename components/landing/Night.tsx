"use client";

import { useLayoutEffect, useRef } from "react";
import { ideaById, type IdeaId } from "@/lib/landing-ideas";
import { sheet } from "./ui";

const TIMES = ["5:30 PM", "7:15 PM", "9:40 PM"];

type NightProps = {
  stops: readonly IdeaId[];
  loved: readonly IdeaId[];
  active: number;
  onGo: (stop: number) => void;
};

/** The plan, told one stop at a time as the sun goes down. */
export function Night({ stops, loved, active, onGo }: NightProps) {
  const card = useRef<HTMLDivElement>(null);
  // The next stop starts at its name, not where the last one was scrolled to.
  useLayoutEffect(() => {
    if (card.current) card.current.scrollTop = 0;
  }, [active]);

  return (
    // Scrolls inside itself where it can't all fit, as on a phone held sideways.
    <div ref={card} className={`${sheet} mx-auto w-full max-w-md overflow-x-hidden overflow-y-auto p-5 pt-4 lg:mx-0`}>
      <div role="group" aria-label="Stops" className="relative grid grid-cols-3">
        <span aria-hidden className="absolute left-[16.6%] right-[16.6%] top-[0.95rem] h-1 rounded-full bg-petal" />
        <span
          aria-hidden
          className={`absolute left-[16.6%] right-[16.6%] top-[0.95rem] h-1 origin-left rounded-full bg-pink-strong transition-transform duration-500 ${["scale-x-0", "scale-x-50", "scale-x-100"][active]}`}
        />
        {stops.map((id, i) => (
          <button
            key={id}
            type="button"
            onClick={() => onGo(i)}
            aria-current={i === active ? "step" : undefined}
            aria-label={`${TIMES[i]}, ${ideaById[id].title}`}
            className="relative flex min-h-14 flex-col items-center gap-1 rounded-2xl pt-1.5 outline-none focus-visible:ring-4 focus-visible:ring-pink"
          >
            <span className={`grid size-6 place-items-center rounded-full border-4 transition duration-300 ${i <= active ? "border-pink-strong bg-white" : "border-petal bg-white"} ${i === active ? "scale-125" : ""}`} />
            <span className={`text-sm font-extrabold ${i === active ? "text-ink" : "text-muted"}`}>{TIMES[i]}</span>
          </button>
        ))}
      </div>
      <ol className="mt-3 grid">
        {stops.map((id, i) => {
          const idea = ideaById[id];
          return (
            <li
              key={id}
              data-active={i === active}
              className={`[grid-area:1/1] transition duration-500 ${i === active ? "opacity-100" : `pointer-events-none opacity-0 ${i < active ? "-translate-x-6" : "translate-x-6"}`}`}
            >
              <h3 className="text-balance text-[1.7rem] font-black leading-[1.08] tracking-[-0.02em]">{idea.title}</h3>
              <p className="mt-1.5 text-pretty text-lg font-semibold leading-snug">{idea.moment}</p>
              <p className="mt-3 font-semibold leading-snug text-muted">
                {loved.includes(id) ? "You picked this one." : "We filled this one in."} In Los Angeles it could be {idea.place}
                {idea.place.includes(idea.area) ? "" : `, ${idea.area}`}.
              </p>
            </li>
          );
        })}
      </ol>
      <p className="mt-3 text-sm font-bold text-muted">Real places, as examples. Nobody paid us.</p>
    </div>
  );
}

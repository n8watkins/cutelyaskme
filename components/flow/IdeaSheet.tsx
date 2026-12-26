"use client";

import { useId, useMemo, useState } from "react";
import type { Activity } from "@/lib/activities";
import { ideasFor, ideasIn, searchIdeas, tabsFor, type SheetTab } from "@/lib/flow/sheet";
import type { TimeKey } from "@/lib/flow/types";
import type { LookId } from "@/lib/looks";
import { Icon } from "./icons";
import { Sticker } from "./Sticker";

/** The sheet of stickers to pick ideas from. Peel one off and it lands in the tray. */
export function IdeaSheet({
  times,
  picks,
  onToggle,
  look,
  nothing,
}: {
  /** Only ideas that could happen at one of these. */
  times: readonly TimeKey[];
  picks: readonly string[];
  onToggle: (id: string) => void;
  look: LookId;
  /** What to say when a search finds nothing. */
  nothing: string;
}) {
  const key = times.join();
  const ideas = useMemo(() => ideasFor(key.split(",") as TimeKey[]), [key]);
  const [tab, setTab] = useState<SheetTab>("mix");
  const [typed, setTyped] = useState("");
  const searchId = useId();
  const searching = typed.trim().length > 0;
  const shown = searching ? searchIdeas(ideas, typed) : ideasIn(ideas, tab);

  return (
    <div>
      <div className="relative">
        <label htmlFor={searchId} className="sr-only">
          Search {ideas.length} ideas
        </label>
        <Icon name="search" className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-[var(--faint)]" />
        <input
          id={searchId}
          type="search"
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          placeholder={`Search ${ideas.length} ideas`}
          autoComplete="off"
          enterKeyHint="search"
          className="field paper h-12 w-full rounded-full pl-12 pr-4 text-[1.05rem] font-bold"
        />
      </div>

      {searching ? null : (
        <div className="no-scrollbar -mx-5 mt-4 flex gap-3 overflow-x-auto px-5 pb-3 pt-1">
          {tabsFor(ideas).map(({ id, name }) => (
            <button
              key={id}
              type="button"
              aria-pressed={id === tab}
              onClick={(event) => {
                setTab(id);
                event.currentTarget.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
              }}
              className="stuck pick min-h-11 shrink-0 rounded-full px-4 text-[0.95rem] font-extrabold"
            >
              {name}
            </button>
          ))}
        </div>
      )}

      <p aria-live="polite" className="sr-only">
        {searching ? `${shown.length} found` : ""}
      </p>
      {searching && shown.length === 0 ? (
        <p className="paper mt-5 rounded-lg px-4 py-4 font-bold leading-snug">
          {nothing}
        </p>
      ) : null}
      <ul className="mt-3 grid grid-cols-3 gap-x-3 gap-y-5">
        {shown.map((idea) => (
          <li key={idea.id}>
            <IdeaTile idea={idea} on={picks.includes(idea.id)} look={look} onToggle={() => onToggle(idea.id)} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function IdeaTile({ idea, on, look, onToggle }: { idea: Activity; on: boolean; look: LookId; onToggle: () => void }) {
  return (
    <button
      type="button"
      data-idea={idea.id}
      aria-pressed={on}
      onClick={onToggle}
      className={`idea relative flex h-full w-full flex-col items-center rounded-2xl pb-1 text-center ${on ? "peeled" : ""}`}
    >
      <Sticker id={idea.id} look={look} className="max-w-[7.2rem]" />
      {on ? (
        <span className="absolute inset-x-0 top-[2.4rem] grid place-items-center">
          <span className="stick grid h-9 w-9 place-items-center rounded-full bg-[var(--main)] text-[var(--on-main)]">
            <Icon name="check" className="h-5 w-5" />
          </span>
        </span>
      ) : null}
      <span className="mt-1.5 text-[0.95rem] font-black leading-[1.15]">{idea.name}</span>
    </button>
  );
}

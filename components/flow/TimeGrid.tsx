"use client";

import { getPart, isAhead, monthDay, PARTS, shortDay, dayName, timeKey, weekday } from "@/lib/flow/times";
import type { TimeKey } from "@/lib/flow/types";
import type { Part } from "@/lib/activities";
import { Icon, type IconName } from "./icons";
import { Pick } from "./ui";

const PART_ICONS: Record<Part, IconName> = { morning: "rise", afternoon: "sun", evening: "set", night: "moon" };
/** The day, then its four parts. A narrow phone needs the width for "Afternoon". */
const COLUMNS =
  "grid grid-cols-[4.1rem_repeat(4,minmax(0,1fr))] gap-x-2.5 max-[380px]:grid-cols-[3.4rem_repeat(4,minmax(0,1fr))]";
export const HOURS: Record<Part, string> = { morning: "9 to 12", afternoon: "12 to 5", evening: "5 to 9", night: "after 9" };

export type Now = { today: string; minute: number };

/** A week of days and times to stamp. */
export function TimeGrid({
  days,
  now,
  on,
  onChange,
}: {
  days: readonly string[];
  now: Now;
  on: readonly TimeKey[];
  onChange: (times: TimeKey[]) => void;
}) {
  const possible = (key: TimeKey) => isAhead(key, now.today, now.minute);
  const toggle = (key: TimeKey) => onChange(on.includes(key) ? on.filter((other) => other !== key) : [...on, key]);

  // A shortcut switches all of its times on, or off again when they all are.
  const shortcuts = [
    { name: "Every evening", keys: days.map((day) => timeKey(day, "evening")) },
    {
      name: "All weekend",
      keys: days
        .filter((day) => [0, 6].includes(weekday(day)))
        .flatMap((day) => (["morning", "afternoon", "evening"] as const).map((part) => timeKey(day, part))),
    },
  ].map((shortcut) => ({ ...shortcut, keys: shortcut.keys.filter(possible) }));

  return (
    <div>
      <div className="mb-5 flex flex-wrap gap-3">
        {shortcuts.map(({ name, keys }) => {
          const all = keys.length > 0 && keys.every((key) => on.includes(key));
          return (
            <Pick
              key={name}
              on={all}
              disabled={keys.length === 0}
              onClick={() =>
                onChange(all ? on.filter((key) => !keys.includes(key)) : [...new Set([...on, ...keys])])
              }
            >
              {name}
            </Pick>
          );
        })}
      </div>
      <div aria-hidden className={`mb-2 text-center ${COLUMNS}`}>
        <span />
        {PARTS.map((part) => (
          <span key={part.id} className="text-[0.8rem] font-black leading-tight max-[380px]:text-[0.7rem]">
            <Icon name={PART_ICONS[part.id]} className="mx-auto mb-1 h-5 w-5" />
            {part.name}
            <span className="block text-[0.72rem] font-bold text-[var(--soft)]">{HOURS[part.id]}</span>
          </span>
        ))}
      </div>
      <div className="grid gap-y-3">
        {days.map((day) => (
          <div
            key={day}
            role="group"
            aria-label={`${dayName(day)}, ${monthDay(day)}`}
            className={`items-center ${COLUMNS}`}
          >
            <span aria-hidden className="leading-tight">
              <span className="block text-[1.02rem] font-black">{day === now.today ? "Today" : shortDay(day)}</span>
              <span className="block text-[0.8rem] font-bold text-[var(--soft)]">{monthDay(day)}</span>
            </span>
            {PARTS.map((part) => {
              const key = timeKey(day, part.id);
              const chosen = on.includes(key);
              return possible(key) ? (
                <button
                  key={part.id}
                  type="button"
                  aria-pressed={chosen}
                  aria-label={getPart(part.id).name}
                  onClick={() => toggle(key)}
                  className="stuck pick grid h-12 place-items-center rounded-xl"
                >
                  {chosen ? <Icon name="heart" filled className="stick h-6 w-6" /> : null}
                </button>
              ) : (
                <span key={part.id} aria-hidden className="mx-auto h-1 w-4 rounded-full bg-[var(--on-desk)] opacity-25" />
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

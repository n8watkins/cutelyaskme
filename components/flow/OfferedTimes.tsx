"use client";

import { dayName, monthDay, PARTS, sortTimes, splitTime, timeKey } from "@/lib/flow/times";
import type { TimeKey } from "@/lib/flow/types";
import { HOURS } from "./TimeGrid";
import { Pick } from "./ui";

const COLUMNS = ["", "grid-cols-1", "grid-cols-2", "grid-cols-3", "grid-cols-2 min-[370px]:grid-cols-4"];

/** The times the other person can do, by day, each part of the day in its own column. */
export function OfferedTimes({
  offered,
  on,
  onChange,
}: {
  offered: readonly TimeKey[];
  on: readonly TimeKey[];
  onChange: (times: TimeKey[]) => void;
}) {
  const days = [...new Set(offered.map((time) => splitTime(time).date))];
  const parts = PARTS.filter(({ id }) => offered.some((time) => splitTime(time).part === id));
  return (
    <div className="grid gap-5">
      {days.map((day) => (
        <div key={day} role="group" aria-label={`${dayName(day)}, ${monthDay(day)}`}>
          <h2 className="mb-2.5 text-lg font-black">
            {dayName(day)} <span className="font-bold text-[var(--soft)]">{monthDay(day)}</span>
          </h2>
          <div className={`grid gap-2.5 ${COLUMNS[parts.length]}`}>
            {parts.map(({ id, name }) => {
              const time = timeKey(day, id);
              const chosen = on.includes(time);
              return offered.includes(time) ? (
                <Pick
                  key={id}
                  on={chosen}
                  className="min-h-14 flex-col !gap-0 !rounded-2xl !px-1 leading-tight"
                  onClick={() => onChange(chosen ? on.filter((other) => other !== time) : sortTimes([...on, time]))}
                >
                  {name}
                  <span className="text-[0.82rem] font-bold">{HOURS[id]}</span>
                </Pick>
              ) : (
                <span key={id} className={parts.length === 4 ? "hidden min-[370px]:block" : ""} />
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

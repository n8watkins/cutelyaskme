"use client";

import type { ReactNode } from "react";
import { eventFile, googleEvent } from "@/lib/flow/calendar";
import { dayName, monthDay } from "@/lib/flow/times";
import type { DateView } from "@/lib/flow/views";
import { clock, ideaName } from "@/lib/flow/words";
import type { LookId } from "@/lib/looks";
import { buildStopNavUrl } from "@/lib/nav-links";
import { Icon } from "./icons";
import { Party } from "./Party";
import { Sticker } from "./Sticker";
import { Desk, Pick, Screen } from "./ui";

/** "It's a date!", the same on both phones except for what stays a surprise. */
export function DateSet({
  date,
  them,
  look,
  link,
  timeZone,
  over = false,
  celebrate = false,
  note,
  foot,
}: {
  date: DateView;
  them: string;
  look: LookId;
  /** Where to find this again, for the calendar. */
  link: string;
  timeZone: string;
  /** It has been, so there's nothing left to put in a calendar. */
  over?: boolean;
  /** Confetti: `true` for the moment it's set, or a key for once per phone. */
  celebrate?: boolean | string;
  note?: ReactNode;
  foot?: ReactNode;
}) {
  const { stops } = date;
  const saveFile = () => {
    const url = URL.createObjectURL(new Blob([eventFile(date, them, link)], { type: "text/calendar" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "our-date.ics";
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };

  return (
    <Desk look={look}>
      <Screen
        title={over ? "That was your date" : "It's a date!"}
        lead={
          <>
            You and {them}, {dayName(date.day)} at {clock(date.start)}.
          </>
        }
        foot={foot}
      >
        <Party when={over ? false : celebrate} />
        <div className="paper rounded-2xl p-5">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
            <Sticker id="yes" look={look} className="tilt-c -my-2 max-w-[6.4rem] shrink-0" />
            <div className="min-w-0 flex-[1_1_7rem]">
              <p className="flow-name text-[1.7rem] leading-none">{monthDay(date.day)}</p>
              <p className="mt-1.5 text-lg font-black leading-tight">
                {clock(date.start)} to {clock(date.end)}
              </p>
              {date.near ? <p className="font-bold leading-snug text-[var(--faint)]">Around {date.near}</p> : null}
            </div>
          </div>
          {over ? null : (
            <>
              <p className="mt-5 flex items-center gap-2 font-black">
                <Icon name="calendar" className="h-5 w-5" />
                Add it to your calendar
              </p>
              <div className="mt-3 flex flex-wrap gap-3">
                <Pick className="flex-[1_1_6.5rem]" onClick={saveFile}>
                  Apple
                </Pick>
                <a
                  href={googleEvent(date, them, link, timeZone)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="stuck pick inline-flex min-h-11 flex-[1_1_6.5rem] items-center justify-center rounded-full px-4 text-[0.98rem] font-extrabold"
                >
                  Google
                </a>
              </div>
            </>
          )}

          {stops ? (
            <ol className="perforated mt-6 grid gap-4 pt-5">
              {stops.map((stop) => (
                <li key={stop.id} className="flex flex-wrap items-center gap-x-3.5 gap-y-2">
                  <Sticker id={stop.id} look={look} className="max-w-[4.4rem] shrink-0" />
                  <div className="min-w-0 flex-[1_1_6rem] break-words">
                    <p className="font-extrabold leading-tight text-[var(--faint)]">{clock(stop.start)}</p>
                    <p className="text-lg font-black leading-tight">{ideaName(stop.id)}</p>
                    {stop.place ? (
                      <p className="font-bold leading-snug">
                        {stop.place.name}
                        <span className="block text-[0.95rem] text-[var(--faint)]">{stop.place.address}</span>
                      </p>
                    ) : null}
                  </div>
                  {stop.place ? (
                    <a
                      href={buildStopNavUrl(stop.place)}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Directions to ${stop.place.name}`}
                      className="stuck pick grid h-11 w-11 shrink-0 place-items-center rounded-full"
                    >
                      <Icon name="pin" className="h-5 w-5" />
                    </a>
                  ) : null}
                </li>
              ))}
            </ol>
          ) : (
            <div className="perforated mt-6 pt-5">
              <p className="text-xl font-black leading-tight">Where? That&apos;s a surprise.</p>
              <p className="mt-1 font-bold leading-snug">
                {them} knows. {date.away ? `It's about ${date.away} min from where you said.` : ""}
              </p>
            </div>
          )}

          {date.hints.length > 0 ? (
            <ul className="perforated mt-6 grid gap-1.5 pt-5 font-bold leading-snug">
              {date.hints.map((hint) => (
                <li key={hint} className="flex gap-2">
                  <Icon name="heart" filled className="mt-0.5 h-4 w-4 text-[var(--main)]" />
                  {hint}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
        {note}
      </Screen>
    </Desk>
  );
}

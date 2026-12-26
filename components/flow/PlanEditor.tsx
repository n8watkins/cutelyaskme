"use client";

import { useId, useRef, useState } from "react";
import { isOpen } from "@/lib/flow/places";
import { canStartAt, costUpTo, dropStop, startPlanAt, swapPlace, type PlanSetting } from "@/lib/flow/plan";
import { dayName, monthDay, splitTime } from "@/lib/flow/times";
import type { Place, Plan, PlanStop } from "@/lib/flow/types";
import type { DateMode } from "@/lib/flow/views";
import { clock, costText, hoursText, ideaInText, ideaName, reasonText, tripText } from "@/lib/flow/words";
import type { LookId } from "@/lib/looks";
import { PRICE_LABELS } from "@/lib/venues";
import { Icon } from "./icons";
import { Middle } from "./Middle";
import { Sticker } from "./Sticker";
import { focusTitle, Pick, QuietButton, Radio } from "./ui";

const NUDGE = 15;

/** One plan, stop by stop. Everything on it can still change, and it all adds up again. */
export function PlanEditor({
  plan,
  setting,
  them,
  look,
  mode,
  onChange,
  onUndo,
  onMode,
}: {
  plan: Plan;
  setting: PlanSetting;
  them: string;
  look: LookId;
  mode: DateMode;
  onChange: (plan: Plan) => void;
  /** Null while it's still the way we made it. */
  onUndo: (() => void) | null;
  onMode: (mode: DateMode) => void;
}) {
  const sees = useId();
  const { date } = splitTime(plan.time);
  const nudge = (by: number) => onChange(startPlanAt(plan, plan.start + by, setting));

  return (
    <div>
      <div className="paper rounded-2xl p-5">
        <p className="flow-name text-[1.7rem] leading-none">
          {dayName(date)}, {monthDay(date)}
        </p>
        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3">
          <p aria-live="polite" className="text-lg font-black leading-tight">
            {clock(plan.start)}
            <span className="block whitespace-nowrap text-[0.92rem] font-bold text-[var(--faint)]">
              to about {clock(plan.end)}
            </span>
          </p>
          <span className="flex flex-wrap gap-2.5">
            <Pick
              className="px-3.5"
              disabled={!canStartAt(plan, plan.start - NUDGE)}
              onClick={() => nudge(-NUDGE)}
            >
              Earlier
            </Pick>
            <Pick
              className="px-3.5"
              disabled={!canStartAt(plan, plan.start + NUDGE)}
              onClick={() => nudge(NUDGE)}
            >
              Later
            </Pick>
          </span>
        </div>

        <ol className="perforated mt-5 pt-5">
          {plan.stops.map((stop, index) => (
            <Stop
              key={stop.id}
              stop={stop}
              them={them}
              look={look}
              onSwap={(place) => onChange(swapPlace(plan, index, place.id, setting))}
              onDrop={plan.stops.length > 1 ? () => onChange(dropStop(plan, index, setting)) : null}
            />
          ))}
        </ol>

        <div className="perforated mt-1 pt-5">
          {plan.trip ? <Middle trip={plan.trip} them={them} /> : null}
          <ul className="mt-3 grid gap-1.5 text-[0.98rem] font-bold leading-snug">
            {plan.why.map((why) => (
              <li key={why.kind + ("who" in why ? why.who : "")} className="flex gap-2">
                <Icon name="heart" filled className="mt-0.5 h-4 w-4 text-[var(--main)]" />
                {reasonText(why, them)}
              </li>
            ))}
            <li className="flex gap-2">
              <Icon name="heart" filled className="mt-0.5 h-4 w-4 text-[var(--main)]" />
              {costText(costUpTo(plan))}
            </li>
          </ul>
        </div>
      </div>
      {onUndo ? (
        <QuietButton
          className="mt-4"
          onClick={(event) => {
            focusTitle(event.currentTarget);
            onUndo();
          }}
        >
          Undo my changes
        </QuietButton>
      ) : null}

      <fieldset className="mt-8">
        <legend className="mb-3 text-xl font-black">What does {them} get to see?</legend>
        <div className="grid gap-4">
          <Radio name={sees} on={mode === "share"} onPick={() => onMode("share")} className="rounded-2xl px-5 py-3.5">
            <b className="block text-lg font-black">The whole plan</b>
            <span className="block font-bold leading-snug">Every stop, with times and directions.</span>
          </Radio>
          <Radio
            name={sees}
            on={mode === "surprise"}
            onPick={() => onMode("surprise")}
            className="rounded-2xl px-5 py-3.5"
          >
            <b className="block text-lg font-black">Just when to be ready</b>
            <span className="block font-bold leading-snug">
              The day, the time and what to wear. The places stay a surprise.
            </span>
          </Radio>
        </div>
      </fieldset>
    </div>
  );
}

function priceOf({ priceLevel, rating, reviews }: Place) {
  if (rating === 0) return PRICE_LABELS[priceLevel];
  const from = reviews ? ` (${reviews.toLocaleString("en-US")})` : "";
  return `${PRICE_LABELS[priceLevel]}, ${rating.toFixed(1)} stars${from}`;
}

function Stop({
  stop,
  them,
  look,
  onSwap,
  onDrop,
}: {
  stop: PlanStop;
  them: string;
  look: LookId;
  onSwap: (place: Place) => void;
  onDrop: (() => void) | null;
}) {
  const [open, setOpen] = useState(false);
  const swap = useRef<HTMLButtonElement>(null);
  const { place } = stop;
  const hours = hoursText(stop);
  const others = stop.others.filter((other) => isOpen(other, stop.start, stop.end));
  return (
    <li>
      {stop.hop ? (
        <p className="-mt-1 mb-4 flex items-center gap-2 pl-6 text-[0.95rem] font-extrabold text-[var(--faint)]">
          <Icon name={stop.hop.by === "walk" ? "walk" : "car"} className="h-5 w-5" />
          {stop.hop.minutes} min {stop.hop.by === "walk" ? "walk" : "drive"}
        </p>
      ) : null}
      <div className="mb-5 flex flex-wrap gap-x-3.5 gap-y-2">
        <div className="w-[4.6rem] shrink-0">
          <Sticker id={stop.id} look={look} />
        </div>
        <div className="min-w-0 flex-[1_1_9rem] break-words">
          <p className="font-extrabold leading-tight text-[var(--faint)]">{clock(stop.start)}</p>
          <p className="text-lg font-black leading-tight">{ideaName(stop.id)}</p>
          {place ? (
            <p className="font-bold leading-snug">
              {place.name}
              <span className="block text-[0.95rem] text-[var(--faint)]">
                {place.address}. {priceOf(place)}
              </span>
              {hours ? (
                <span className={`block text-[0.95rem] ${hours.shut ? "font-black text-[var(--ink)]" : "text-[var(--faint)]"}`}>
                  {hours.text}
                </span>
              ) : null}
            </p>
          ) : null}
          {stop.from === "us" ? (
            <p className="mt-1 text-[0.95rem] font-bold text-[var(--faint)]">Our idea, to round it off</p>
          ) : null}
          {others.length > 0 || onDrop ? (
            <div className="mt-3 flex flex-wrap gap-2.5">
              {others.length > 0 ? (
                <Pick ref={swap} aria-expanded={open} className="px-3.5" onClick={() => setOpen(!open)}>
                  <Icon name="swap" className="h-[1.1rem] w-[1.1rem]" />
                  Swap<span className="sr-only"> the place for {ideaInText(stop.id)}</span>
                </Pick>
              ) : null}
              {onDrop ? (
                <Pick
                  className="px-3.5"
                  onClick={(event) => {
                    focusTitle(event.currentTarget);
                    onDrop();
                  }}
                >
                  <Icon name="close" className="h-[1.1rem] w-[1.1rem]" />
                  Skip<span className="sr-only"> {ideaInText(stop.id)}</span>
                </Pick>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
      {open ? (
        <ul className="mb-6 grid gap-3">
          {others.map((other) => (
            <li key={other.id}>
              <button
                type="button"
                onClick={() => {
                  swap.current?.focus();
                  onSwap(other);
                  setOpen(false);
                }}
                className="stuck pick w-full rounded-2xl px-4 py-2.5 text-left"
              >
                <span className="block font-black">{other.name}</span>
                <span className="block text-[0.95rem] font-bold leading-snug">
                  {other.address}. {priceOf(other)}
                </span>
                <span className="block text-[0.95rem] font-bold leading-snug">{tripText(other.away, them)}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </li>
  );
}

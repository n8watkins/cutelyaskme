import type { Answer, Ask, AskerHalf, Hop, LeftOut, Place, Plan } from "./types";
import { daysBetween, splitTime } from "./times";
import { hints } from "./words";

// What each side's screens are told about an ask. Built on the server, read in
// the browser, so this is where the privacy rules in docs/ask-flow.md live.

/** The plans, what they were made from, and when that was. */
export type Made = { plans: Plan[]; leftOut: LeftOut[]; half: AskerHalf; at: string };

export type AskerView = {
  id: string;
  /** The end of the link they send. */
  token: string;
  ask: Ask;
  timeZone: string;
  /** Nobody has answered, they can't make it, they said yes, the date is set, or it was called off. */
  state: "waiting" | "no" | "yes" | "set" | "off";
  /** What came with a no. */
  note: string;
  /** What they sent back, without where they're coming from. */
  answer: Omit<Answer, "area"> | null;
  made: Made | null;
  /** Once the date is set, also when it was called off later. */
  date: DateView | null;
  planId: string | null;
};

/**
 * What the link shows. The asker has the same link, so once an answer is in,
 * this has the picks and nothing else about the person who sent them.
 */
export type AskedView = {
  token: string;
  ask: Ask;
  timeZone: string;
  /** Late is when every day they picked went by without a date. */
  state: "open" | "no" | "sent" | "late" | "set" | "off";
  picks: string[];
  /** Once the date is set, also when it was called off later. */
  date: DateView | null;
};

/** Show them the whole plan, or keep the places a surprise until they're there. */
export type DateMode = "share" | "surprise";

export type SetStop = {
  id: string;
  start: number;
  end: number;
  hop: Hop | null;
  place: Pick<Place, "name" | "address" | "lat" | "lng"> | null;
};

/** The date once it's set, the way one of the two sees it. */
export type DateView = {
  day: string;
  start: number;
  end: number;
  near: string | null;
  /** About how long the trip to the first stop takes whoever is looking. */
  away: number | null;
  /** What to wear or bring. */
  hints: string[];
  /** Null while it's a surprise. */
  stops: SetStop[] | null;
};

export function dateView(plan: Plan, who: "asker" | "asked", mode: DateMode): DateView {
  const secret = who === "asked" && mode === "surprise";
  return {
    day: splitTime(plan.time).date,
    start: plan.start,
    end: plan.end,
    near: plan.near,
    away: plan.trip?.[who] ?? null,
    hints: hints(plan, secret),
    stops: secret
      ? null
      : plan.stops.map(({ id, start, end, hop, place }) => ({
          id,
          start,
          end,
          hop,
          place: place && { name: place.name, address: place.address, lat: place.lat, lng: place.lng },
        })),
  };
}

/** The date has been. One that runs past midnight ends on the day after. */
export function isOver(date: DateView, now: { today: string; minute: number }): boolean {
  return daysBetween(date.day, now.today) * 1440 + now.minute > date.end;
}

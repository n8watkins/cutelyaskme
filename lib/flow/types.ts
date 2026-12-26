import type { Activity, Part } from "../activities";
import type { Area } from "../areas";
import type { LookId } from "../looks";
import type { Venue } from "../venues";

// What goes back and forth between the two people. "Asker" is whoever sends the
// ask, "asked" is whoever gets it.
//
//   the ask ->  the answer  ->  the asker's half  ->  up to three plans  ->  one plan

/** A day and a part of it, "2027-01-02/evening". Both people pick from these. */
export type TimeKey = `${string}/${Part}`;

export const REACHES = [15, 30, 45, 60] as const;
/** How many minutes someone is happy to travel. */
export type Reach = (typeof REACHES)[number];

export const NEEDS = [
  "no-alcohol",
  "vegetarian",
  "vegan",
  "gluten-free",
  "halal",
  "cheap",
  "quiet",
  "step-free",
] as const;
export type Need = (typeof NEEDS)[number];

export const MAX_PICKS = 5;
/** Letters in a note. */
export const MAX_NOTE = 280;

/** The note as the asker writes it. */
export type Ask = { to: string; from: string; look: LookId; times: TimeKey[] };

/** What comes back. The area is only ever used to work out travel times. */
export type Answer = {
  picks: string[];
  times: TimeKey[];
  area: Area;
  reach: Reach;
  needs: Need[];
  note: string;
};

/** What the asker adds once they have a yes. Their times can have changed since the ask. */
export type AskerHalf = { picks: string[]; times: TimeKey[]; area: Area; reach: Reach };

/** About how many minutes each of them needs to get somewhere. */
export type Trip = { asker: number; asked: number };

export type Place = Omit<Venue, "hours"> & {
  away: Trip;
  /** When it's open that day, in minutes after midnight. Left out when we don't know. */
  open?: { start: number; end: number }[];
};

/** Whose idea a stop was. "us" is something small we added to round it off. */
export type From = "both" | "asker" | "asked" | "us";

export type Hop = { minutes: number; by: "walk" | "drive" };

export type PlanStop = {
  /** An id from lib/activities.ts. */
  id: string;
  from: From;
  /** Minutes after midnight on the plan's day. A late one can pass 1440. */
  start: number;
  end: number;
  place: Place | null;
  /** Getting here from the stop before. Null for the first, and at home. */
  hop: Hop | null;
  /** Other places for the same idea, best first. */
  others: Place[];
};

export type Reason =
  | { kind: "both"; ids: string[] }
  | { kind: "each"; asker: string; asked: string }
  | { kind: "sunset"; at: number }
  | { kind: "far"; who: "asker" | "asked" }
  | { kind: "needs"; needs: Need[] };

export type Plan = {
  id: string;
  /** What sets this one apart from the others. */
  label: string;
  time: TimeKey;
  start: number;
  end: number;
  /** The part of town it happens in, when we know its name. */
  near: string | null;
  /** Minutes to the first stop. Null when nothing has a place. */
  trip: Trip | null;
  stops: PlanStop[];
  why: Reason[];
};

/** Something they wanted that didn't make it into any plan, and why. */
export type LeftOut = {
  id: string;
  why: "time" | "season" | "dark" | "light" | "needs" | "place" | "closed" | "failed" | "limit" | "far" | "room";
};

export type Wanted = { activity: Activity; from: From };

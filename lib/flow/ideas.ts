import { getActivity, seasonsOn, type Activity } from "../activities";
import type { Sky } from "./sky";
import { daysBetween, getPart, HEADS_UP_MINUTES, isFreeAfter, lastStart, partAt, splitTime, weekday } from "./times";
import type { From, Hop, LeftOut, Need, TimeKey, Wanted } from "./types";

// Step one of making a plan: which ideas, in what order, starting when. No
// places yet, so this costs nothing. Only the ideas that make it into a plan
// are looked up afterwards.

/** A plan without places: when it starts, and the stops in order. */
export type Idea = { time: TimeKey; start: number; stops: Wanted[]; score: number };

export type IdeaInput = {
  today: string;
  /** The minute it is there now. Left out, all of today still counts. */
  minute?: number;
  /** Times both people can do. */
  times: readonly TimeKey[];
  asker: readonly string[];
  asked: readonly string[];
  needs: readonly Need[];
  sky: (date: string) => Sky | null;
};

/** Until we know the places, every trip between two stops counts as this long. */
const TYPICAL_HOP = 12;
const MAX_STOPS = 3;
/** A theme park is a whole day. Nothing else goes past this. */
const MAX_MINUTES = 330;
/** Plans share their lookups, so three plans stay within a day's allowance. */
const MAX_LOOKUPS = 6;

/** Small things that round off a plan when neither of them picked anything to eat or drink. */
const ROUND_OFFS: readonly string[] = [
  "coffee",
  "bakery",
  "hot-chocolate",
  "ice-cream",
  "boba",
  "dessert",
  "taco-truck",
  "ramen",
];

/** What someone said they need rules some ideas out. The food ones go into the search instead. */
export function suits(activity: Activity, needs: readonly Need[]): boolean {
  if (needs.includes("no-alcohol") && activity.drinks) return false;
  if (needs.includes("cheap") && activity.cost >= 2) return false;
  if (needs.includes("quiet") && activity.loud) return false;
  if (needs.includes("step-free") && activity.energy === 3) return false;
  return true;
}

export function inSeason(activity: Activity, date: string): boolean {
  if (!activity.season) return true;
  const now = seasonsOn(date);
  return activity.season.some((season) => now.includes(season));
}

/** Everything either of them picked, once each, with whose idea it was. */
export function wantedBy(asker: readonly string[], asked: readonly string[]): Wanted[] {
  const wanted: Wanted[] = [];
  for (const id of new Set([...asked, ...asker])) {
    const activity = getActivity(id);
    if (!activity) continue;
    const from: From = asker.includes(id) ? (asked.includes(id) ? "both" : "asker") : "asked";
    wanted.push({ activity, from });
  }
  return wanted;
}

/** Whether an idea works starting at this minute of that day. */
function worksAt(activity: Activity, start: number, sky: Sky | null): boolean {
  const end = start + activity.minutes;
  // The sun decides these, not the clock.
  if (activity.light === "sunset") return !!sky && start <= sky.sunset - 15 && end >= sky.sunset;
  if (activity.light === "sunrise") return !!sky && start <= sky.sunrise - 10 && end >= sky.sunrise + 10;
  // Half an hour either side of a part of the day is still that part of the day. Not for
  // a meal, though: coffee at five is fine, brunch at five isn't.
  const parts = [partAt(start), partAt(start + 30), partAt(activity.slot === "meal" ? start : start - 30)];
  if (!parts.some((part) => activity.parts.includes(part))) return false;
  if (activity.light === "day") return !sky || (start >= sky.sunrise && end <= sky.sunset + 10);
  if (activity.light === "dark") return !sky || start >= sky.dark;
  return true;
}

/** What the sky is like instead, when an idea needs the sun or the stars and they aren't there at that time. */
function wrongLight({ light, minutes }: Activity, time: TimeKey, sky: Sky | null): "dark" | "light" | null {
  if (!light || !sky) return null;
  const { part } = splitTime(time);
  const { from } = getPart(part);
  if (light === "day") return from + minutes > sky.sunset + 10 ? "dark" : null;
  if (light === "dark") return lastStart(part) < sky.dark ? "light" : null;
  if (light !== "sunset") return null;
  return from > sky.sunset - 15 ? "dark" : lastStart(part) + minutes < sky.sunset ? "light" : null;
}

/** When each stop starts, given when the first one does. */
function startsFrom(first: number, stops: readonly Wanted[], hops: readonly (Hop | null)[]) {
  const starts: number[] = [];
  let at = first;
  stops.forEach((stop, index) => {
    if (index > 0) at += hops[index]?.minutes ?? 0;
    starts.push(at);
    at += stop.activity.minutes;
  });
  return { starts, end: at };
}

/** The first minute of a day a date can still start. */
export function soonest({ today, minute }: Pick<IdeaInput, "today" | "minute">, date: string): number {
  return date === today && minute !== undefined ? minute + HEADS_UP_MINUTES : 0;
}

/**
 * The start closest to when we'd like to start that makes every stop work, or
 * null when nothing does. Always on a quarter of an hour.
 */
export function bestStart(
  time: TimeKey,
  stops: readonly Wanted[],
  hops: readonly (Hop | null)[],
  sky: Sky | null,
  freeAfter: boolean,
  earliest: number,
): number | null {
  const part = getPart(splitTime(time).part);
  const next = { morning: "afternoon", afternoon: "evening", evening: "night", night: "night" } as const;
  const over = freeAfter ? getPart(next[part.id]).over : part.over;
  // Sunrise is the one thing worth getting up for before the morning starts.
  const isEarly = part.id === "morning" && stops[0]?.activity.light === "sunrise";
  const early = isEarly && sky ? sky.sunrise - 30 : part.from;
  const from = Math.ceil(Math.max(earliest, Math.min(part.from, early)) / 15) * 15;
  const options: number[] = [];
  for (let at = from; at <= lastStart(part.id); at += 15) options.push(at);
  options.sort((a, b) => Math.abs(a - part.best) - Math.abs(b - part.best) || a - b);
  for (const start of options) {
    const { starts, end } = startsFrom(start, stops, hops);
    if (end > over) continue;
    if (stops.every((stop, index) => worksAt(stop.activity, starts[index], sky))) return start;
  }
  return null;
}

/** How natural an order feels: dinner at dinner time, nothing sweaty on a full stomach. */
function orderScore(stops: readonly Wanted[], starts: readonly number[]): number {
  let score = 0;
  stops.forEach(({ activity }, index) => {
    const start = starts[index];
    const before = stops[index - 1]?.activity;
    if (activity.slot === "meal") {
      const lunch = start >= 11 * 60 && start <= 14 * 60;
      const dinner = start >= 17 * 60 + 30 && start <= 20 * 60 + 30;
      if (lunch || dinner) score += 1;
      if (activity.cost === 3 && index < stops.length - 1) score -= 0.5;
      // Karaoke or a band comes after dinner, not before it.
      if (stops.slice(0, index).some((stop) => !stop.activity.parts.includes("afternoon"))) score -= 0.5;
    }
    // Something sweet or a drink belongs at the end, except the first coffee of the day.
    if (activity.slot === "treat" && stops.length > 1) {
      if (partAt(start) === "morning" ? index === 0 : index === stops.length - 1) score += 1;
      else score -= 0.5;
    }
    if (before?.slot === "meal" && activity.energy === 3) score -= 2;
    if (before?.energy === 3 && activity.cost === 3) score -= 1.5;
    // You don't go back out once you're home.
    if (before?.find.by === "home" && activity.find.by !== "home" && activity.find.by !== "anywhere") score -= 20;
    if (activity.id === "surprise" && index < stops.length - 1) score -= 3;
  });
  return score;
}

/** How good this mix of ideas is for these two people, whatever the order. */
function mixScore(stops: readonly Wanted[], input: IdeaInput): number {
  let score = 0;
  const ours = stops.filter((stop) => stop.from === "both").length;
  const mine = stops.filter((stop) => stop.from === "asker").length;
  const theirs = stops.filter((stop) => stop.from === "asked").length;
  score += ours * 5 + theirs * 2.4 + mine * 1.8;
  // Something in it for each of them.
  if (ours > 0 || (mine > 0 && theirs > 0)) score += 2;
  score -= stops.filter((stop) => stop.from === "us").length * 1.5;

  const slots = stops.map((stop) => stop.activity.slot);
  if (slots.includes("main") || slots.includes("extra")) score += 1.5;
  if (slots.includes("meal") || slots.includes("treat")) score += 1.5;

  const minutes = minutesOf(stops);
  if (minutes >= 100 && minutes <= 210) score += 1;
  if (minutes > 270) score -= 1.5;
  if (input.needs.includes("cheap")) score -= stops.reduce((sum, stop) => sum + stop.activity.cost, 0) * 0.3;
  return score;
}

function minutesOf(stops: readonly Wanted[]): number {
  return stops.reduce((sum, stop) => sum + stop.activity.minutes, 0);
}

function isMix(stops: readonly Wanted[]): boolean {
  const count = (slot: Activity["slot"]) => stops.filter((stop) => stop.activity.slot === slot).length;
  if (count("meal") > 1 || count("treat") > 1 || count("main") > 2) return false;
  // An evening in is only a plan when they both want one.
  return stops.every((stop) => stop.activity.find.by !== "home" || stop.from === "both");
}

function* choose<T>(items: readonly T[], size: number, from = 0): Generator<T[]> {
  if (size === 0) {
    yield [];
    return;
  }
  for (let index = from; index <= items.length - size; index += 1) {
    for (const rest of choose(items, size - 1, index + 1)) yield [items[index], ...rest];
  }
}

function orders<T>(items: readonly T[]): T[][] {
  if (items.length < 2) return [[...items]];
  return items.flatMap((item, index) =>
    orders([...items.slice(0, index), ...items.slice(index + 1)]).map((rest) => [item, ...rest]),
  );
}

/** The best order for a mix at this time, or null when no order works. */
function settle(time: TimeKey, mix: readonly Wanted[], input: IdeaInput): Idea | null {
  const { date, part } = splitTime(time);
  const sky = input.sky(date);
  const freeAfter = isFreeAfter(time, input.times);
  const hops = mix.map((_, index): Hop | null => (index ? { minutes: TYPICAL_HOP, by: "drive" } : null));
  let best: Idea | null = null;
  for (const stops of orders(mix)) {
    const start = bestStart(time, stops, hops, sky, freeAfter, soonest(input, date));
    if (start === null) continue;
    const { starts } = startsFrom(start, stops, hops);
    const score = orderScore(stops, starts) - Math.abs(start - getPart(part).best) / 120;
    if (!best || score > best.score) best = { time, start, stops, score };
  }
  if (!best) return null;

  const away = daysBetween(input.today, date);
  const day = weekday(date);
  let score = best.score + mixScore(mix, input);
  if (away === 0) score -= 0.8;
  if (away > 7) score -= 0.4;
  if ((day === 5 || day === 6) && part === "evening") score += 0.4;
  return { ...best, score };
}

function needsLookup(stop: Wanted): boolean {
  return stop.activity.find.by === "google" || stop.activity.find.by === "map";
}

/** Up to three ideas for a date, each different enough to be a real choice. */
export function makeIdeas(input: IdeaInput): { ideas: Idea[]; leftOut: LeftOut[] } {
  const wanted = wantedBy(input.asker, input.asked);
  const leftOut: LeftOut[] = [];
  const usable = wanted.filter(({ activity, from }) => {
    // Someone who asks for quiet and picks karaoke wants karaoke.
    if (from === "asker" && !suits(activity, input.needs)) {
      leftOut.push({ id: activity.id, why: "needs" });
      return false;
    }
    return true;
  });

  const all: Idea[] = [];
  for (const time of input.times) {
    const { date, part } = splitTime(time);
    const pool = usable.filter((stop) => inSeason(stop.activity, date));
    const seen = new Set(pool.map((stop) => stop.activity.id));
    const extras = ROUND_OFFS.flatMap((id): Wanted[] => {
      const activity = getActivity(id)!;
      const fits = activity.parts.includes(part) && suits(activity, input.needs) && !seen.has(id);
      return fits ? [{ activity, from: "us" }] : [];
    });
    for (let size = 1; size <= Math.min(MAX_STOPS, pool.length); size += 1) {
      for (const mix of choose(pool, size)) {
        if (!isMix(mix) || minutesOf(mix) > MAX_MINUTES) continue;
        const idea = settle(time, mix, input);
        const fed = mix.some((stop) => stop.activity.slot === "meal" || stop.activity.slot === "treat");
        if (idea && (size > 1 || mix[0].activity.minutes >= 120)) all.push(idea);
        // Nothing to eat or drink, or only one thing to do: add something small.
        if (size < MAX_STOPS && (!fed || size === 1)) {
          for (const extra of extras) {
            if (!isMix([...mix, extra]) || minutesOf([...mix, extra]) > MAX_MINUTES) continue;
            const rounded = settle(time, [...mix, extra], input);
            if (rounded) all.push(rounded);
          }
        }
      }
    }
  }

  const ideas = pickThree(all);
  const used = new Set(ideas.flatMap((idea) => idea.stops.map((stop) => stop.activity.id)));
  for (const { activity } of usable) {
    if (used.has(activity.id)) continue;
    if (all.some((idea) => idea.stops.some((stop) => stop.activity.id === activity.id))) {
      leftOut.push({ id: activity.id, why: "room" });
      continue;
    }
    const inTime = input.times.filter((time) => inSeason(activity, splitTime(time).date));
    const [light] = inTime.flatMap((time) => wrongLight(activity, time, input.sky(splitTime(time).date)) ?? []);
    leftOut.push({ id: activity.id, why: inTime.length === 0 ? "season" : (light ?? "time") });
  }
  return { ideas, leftOut };
}

function pickThree(all: readonly Idea[]): Idea[] {
  const picked: Idea[] = [];
  const looked = new Set<string>();
  // What they asked for, without the small things we added. The same dinner
  // with another dessert is not another plan.
  const asked = (idea: Idea) =>
    idea.stops
      .filter((stop) => stop.from !== "us")
      .map((stop) => stop.activity.id)
      .sort()
      .join();

  while (picked.length < 3) {
    let best: Idea | null = null;
    let bestScore = -Infinity;
    for (const idea of all) {
      if (picked.some((other) => other.time === idea.time && asked(other) === asked(idea))) continue;
      const fresh = idea.stops.filter((stop) => needsLookup(stop) && !looked.has(stop.activity.id));
      if (looked.size + fresh.length > MAX_LOOKUPS) continue;
      let score = idea.score;
      for (const other of picked) {
        const same = idea.stops.filter((stop) => other.stops.some((o) => o.activity.id === stop.activity.id));
        // The same thing on another day is a choice too, but a dull one.
        if (asked(other) === asked(idea)) score -= 6;
        for (const stop of same) score -= stop.activity.slot === "main" ? 3 : 1.5;
        if (idea.time === other.time) score -= 1.2;
        else if (splitTime(idea.time).date === splitTime(other.time).date) score -= 0.5;
      }
      if (score > bestScore) {
        best = idea;
        bestScore = score;
      }
    }
    if (!best) break;
    picked.push(best);
    for (const stop of best.stops) if (needsLookup(stop)) looked.add(stop.activity.id);
  }
  return picked;
}

import { getActivity, type Activity } from "../activities";
import { AREAS, nearestArea } from "../areas";
import type { LatLng } from "../geo";
import { dayIndexFromDate, openAround } from "../hours";
import type { Venue } from "../venues";
import { bestStart, makeIdeas, soonest, wantedBy, type Idea } from "./ideas";
import {
  choosePlaces,
  detour,
  hopsOf,
  isOpen,
  isTooLong,
  middleOf,
  rankPlaces,
  searchMiles,
  tripTo,
  type Side,
} from "./places";
import { skyOver, type Sky } from "./sky";
import { dayName, getPart, isAhead, isFreeAfter, lastStart, sharedTimes, splitTime } from "./times";
import type { Answer, AskerHalf, LeftOut, Need, Place, Plan, PlanStop, Reason, TimeKey, Wanted } from "./types";

// Turns two people's answers into up to three dates. In two steps, because
// looking up a place costs money and thinking doesn't:
//
//   const draft = draftPlans(input);           // which ideas, in what order
//   const places = await lookUp(draft.searches);  // only what the ideas need
//   const { plans } = finishPlans(draft, places);

export type PlanInput = {
  /** The first day a plan may use, "YYYY-MM-DD". */
  today: string;
  /** The minute it is there now. Left out, all of today still counts. */
  minute?: number;
  timeZone: string;
  asker: AskerHalf;
  asked: Answer;
};

/**
 * What it takes to work a plan's times out again after a change. This goes to
 * the asker's browser, so it has no area for the other person.
 */
export type PlanSetting = Pick<PlanInput, "timeZone" | "asker"> & { asked: Omit<Answer, "area"> };

export type Search = {
  id: string;
  find: Extract<Activity["find"], { by: "google" | "map" }>;
  /** What to type into the search, with any food they need. */
  words: string;
  near: LatLng;
  miles: number;
  /** The two of them, to tell which places are too far. */
  sides: readonly [asker: Side, asked: Side];
};

/** Ideas whose places couldn't be looked up: just now, or not anymore today. */
export type Missed = Record<string, "failed" | "limit">;

export type Draft = { input: PlanInput; ideas: Idea[]; searches: Search[]; leftOut: LeftOut[] };

const FOOD_NEEDS: readonly Need[] = ["vegetarian", "vegan", "gluten-free", "halal"];

function sideOf(half: { area: Side["area"]; reach: Side["reach"] }): Side {
  return { area: half.area, reach: half.reach };
}

/** The sun sets at the same minute all over town, so the asker's area will do. */
function skies({ asker, timeZone }: PlanSetting): (date: string) => Sky | null {
  const known = new Map<string, Sky | null>();
  return (date) => {
    if (!known.has(date)) known.set(date, skyOver(date, asker.area, timeZone));
    return known.get(date)!;
  };
}

export function draftPlans(input: PlanInput): Draft {
  const asker = sideOf(input.asker);
  const asked = sideOf(input.asked);
  const { today, minute } = input;
  const times = sharedTimes(input.asker.times, input.asked.times).filter((time) => isAhead(time, today, minute ?? 0));
  const { ideas, leftOut } = makeIdeas({
    today,
    minute,
    times,
    asker: input.asker.picks,
    asked: input.asked.picks,
    needs: input.asked.needs,
    sky: skies(input),
  });

  const near = middleOf(asker, asked);
  const miles = searchMiles(asker, asked);
  const food = input.asked.needs.filter((need) => FOOD_NEEDS.includes(need)).join(" ");
  const searches = new Map<string, Search>();
  for (const { activity } of ideas.flatMap((idea) => idea.stops)) {
    const { find } = activity;
    if (find.by !== "google" && find.by !== "map") continue;
    const words =
      find.by === "map" ? find.kind : activity.slot === "meal" && food ? `${food} ${find.query}` : find.query;
    searches.set(activity.id, { id: activity.id, find, words, near, miles, sides: [asker, asked] });
  }
  return { input, ideas, searches: [...searches.values()], leftOut };
}

/** A place with what matters on one day: when it's open, and how far it is for each of them. */
function onDay({ hours, ...place }: Venue, date: string, away: Place["away"]): Place {
  return hours?.length ? { ...place, away, open: openAround(hours, dayIndexFromDate(date)!) } : { ...place, away };
}

/** How many more minutes on the road a stop is worth. */
function worth(stop: Wanted, stops: readonly Wanted[]): number {
  if (stop.from === "us") return 12;
  // Without this one, would they still get something they picked?
  const another = stops.some((other) => other !== stop && (other.from === stop.from || other.from === "both"));
  return another ? 20 : 30;
}

/** Puts places into the ideas and works out the real times. */
export function finishPlans(
  draft: Draft,
  places: Readonly<Record<string, readonly Venue[] | undefined>>,
  missed: Readonly<Missed> = {},
): { plans: Plan[]; leftOut: LeftOut[] } {
  const { input } = draft;
  const asker = sideOf(input.asker);
  const asked = sideOf(input.asked);
  const sky = skies(input);
  const full: Plan[] = [];
  /** Down to one stop, because the others were nowhere near it. */
  const thin: Plan[] = [];
  const dropped = new Map<string, LeftOut["why"]>();

  draft.ideas.forEach((idea, index) => {
    const { date } = splitTime(idea.time);
    /** What there is for each stop, and null for one that needs no place. */
    const choices = new Map(
      idea.stops.map(({ activity }): [string, Place[] | null] => {
        const lookedUp = activity.find.by === "google" || activity.find.by === "map";
        const found = places[activity.id] ?? [];
        return [activity.id, lookedUp ? found.map((place) => onDay(place, date, tripTo(place, asker, asked))) : null];
      }),
    );
    let stops = [...idea.stops];
    const drop = (id: string, why: LeftOut["why"]) => {
      if (!dropped.has(id)) dropped.set(id, why);
      stops = stops.filter((stop) => stop.activity.id !== id);
    };
    for (const { activity } of idea.stops) {
      if (choices.get(activity.id)?.length === 0) drop(activity.id, missed[activity.id] ?? "place");
    }

    let plan: Omit<Plan, "id">;
    for (;;) {
      // A plan needs something in it that one of them asked for.
      if (!stops.some((stop) => stop.from !== "us")) return;
      const chosen = choosePlaces(stops.map((stop) => choices.get(stop.activity.id)!), asker, asked);

      // A stop that has them driving all over town goes, until the rest is close together.
      const over = stops.map((stop, at) => detour(chosen, at) - worth(stop, stops));
      const most = Math.max(...over);
      if (most > 0) {
        drop(stops[over.indexOf(most)].activity.id, "far");
        continue;
      }

      plan = lay(
        idea.time,
        stops.map((stop, at) => ({ id: stop.activity.id, from: stop.from, place: chosen[at], others: [] })),
        input,
        sky,
        idea.start,
        { earliest: soonest(input, date) },
      );
      // So do the places that are closed when they'd get there.
      const shut = plan.stops.find((stop) => stop.place && !isOpen(stop.place, stop.start, stop.end));
      if (!shut) break;
      const open = choices.get(shut.id)!.filter((place) => isOpen(place, shut.start, shut.end));
      choices.set(shut.id, open);
      if (open.length === 0) drop(shut.id, "closed");
    }
    plan.stops = plan.stops.map((stop) => ({
      ...stop,
      others: rankPlaces(choices.get(stop.id) ?? [], asker, asked)
        .filter((place) => place.id !== stop.place?.id && isOpen(place, stop.start, stop.end))
        .slice(0, 3),
    }));

    const lost = stops.length === 1 && idea.stops.length > 1;
    const same = (other: Plan) =>
      (lost || other.time === plan.time) &&
      other.stops.map((stop) => stop.id).join() === plan.stops.map((stop) => stop.id).join();
    if (![...full, ...thin].some(same)) (lost ? thin : full).push({ ...plan, id: `plan-${index + 1}` });
  });

  // With two dates to choose from, a third that's only a piece of one of them isn't another way it could go.
  const piece = (plan: Plan) =>
    full.some((other) => plan.stops.every((stop) => other.stops.some(({ id }) => id === stop.id)));
  const plans = [...full, ...thin.filter((plan) => full.length < 2 || !piece(plan))];
  label(plans);
  const kept = new Set(plans.flatMap((plan) => plan.stops.map((stop) => stop.id)));
  return {
    plans,
    leftOut: [
      ...draft.leftOut,
      ...[...dropped]
        .filter(([id]) => !kept.has(id) && wantedBy(input.asker.picks, input.asked.picks).some((w) => w.activity.id === id))
        .map(([id, why]): LeftOut => ({ id, why })),
    ],
  };
}

type Placed = Pick<PlanStop, "id" | "from" | "place" | "others">;

/** Works out every time in a plan from its stops and where they are. */
function lay(
  time: TimeKey,
  stops: readonly Placed[],
  input: PlanSetting,
  sky: (date: string) => Sky | null,
  fallback: number,
  { startAt, earliest = 0 }: { startAt?: number; earliest?: number } = {},
): Omit<Plan, "id"> {
  const { date } = splitTime(time);
  const hops = hopsOf(stops.map((stop) => stop.place));
  const wanted = stops.map((stop) => ({ activity: getActivity(stop.id)!, from: stop.from }));
  const both = sharedTimes(input.asker.times, input.asked.times);
  const today = sky(date);
  const start = startAt ?? bestStart(time, wanted, hops, today, isFreeAfter(time, both), earliest) ?? fallback;

  let at = start;
  const laid = stops.map((stop, index): PlanStop => {
    // Round the walk or drive up to five minutes, the way people read a clock.
    if (index > 0) at = Math.ceil((at + (hops[index]?.minutes ?? 0)) / 5) * 5;
    const begin = at;
    at += wanted[index].activity.minutes;
    return { ...stop, start: begin, end: at, hop: hops[index] };
  });

  const first = laid.find((stop) => stop.place)?.place ?? null;
  const trip = first?.away ?? null;
  return {
    label: "",
    time,
    start,
    end: at,
    near: first && partOfTown(first),
    trip,
    stops: laid,
    why: reasons(laid, trip, input, today),
  };
}

/** What people would call it. Its own town when we know it: the middle of Palms is nearer to downtown Culver City than the middle of Culver City is. */
function partOfTown(place: Place): string | null {
  const town = townIn(place.address);
  const known = AREAS.some((area) => area.label === (town ?? place.address));
  return known ? (town ?? place.address) : (nearestArea(place)?.label ?? town);
}

/** "2720 Main St, Santa Monica, CA 90405" is in Santa Monica. */
function townIn(address: string): string | null {
  const parts = address.split(",").map((part) => part.trim());
  return parts.length >= 3 ? parts[parts.length - (/^(USA|United States)$/i.test(parts.at(-1)!) ? 3 : 2)] : null;
}

function reasons(
  stops: readonly PlanStop[],
  trip: Plan["trip"],
  input: PlanSetting,
  sky: Sky | null,
): Reason[] {
  const why: Reason[] = [];
  const both = stops.filter((stop) => stop.from === "both").map((stop) => stop.id);
  const mine = stops.find((stop) => stop.from === "asker");
  const theirs = stops.find((stop) => stop.from === "asked");
  if (both.length > 0) why.push({ kind: "both", ids: both });
  else if (mine && theirs) why.push({ kind: "each", asker: mine.id, asked: theirs.id });
  if (sky && stops.some((stop) => getActivity(stop.id)?.light === "sunset")) {
    why.push({ kind: "sunset", at: sky.sunset });
  }
  const food = input.asked.needs.filter((need) => FOOD_NEEDS.includes(need));
  if (food.length > 0 && stops.some((stop) => getActivity(stop.id)?.slot === "meal")) {
    why.push({ kind: "needs", needs: food });
  }
  if (trip && isTooLong(trip.asker, input.asker.reach)) why.push({ kind: "far", who: "asker" });
  if (trip && isTooLong(trip.asked, input.asked.reach)) why.push({ kind: "far", who: "asked" });
  return why;
}

/** The most each of them might spend, or null when it could be a lot. */
export function costUpTo(plan: Pick<Plan, "stops">): number | null {
  const most = { 0: 0, 1: 20, 2: 50, 3: null } as const;
  let sum = 0;
  for (const { id } of plan.stops) {
    const activity = getActivity(id);
    if (!activity) continue;
    // One coffee or one cone, where the rest can be a whole meal or a ticket.
    const upTo = activity.slot === "treat" && activity.cost === 1 ? 10 : most[activity.cost];
    if (upTo === null) return null;
    sum += upTo;
  }
  return sum;
}

/** One true thing that sets each plan apart, so the three are easy to tell apart. */
function label(plans: Plan[]): void {
  const [first, ...rest] = plans;
  if (!first) return;
  first.label = "Best match";
  const taken = new Set<string>();
  const long = (plan: Plan) => plan.end - plan.start;
  const longest = (plan: Plan) => Math.max(plan.trip?.asker ?? 0, plan.trip?.asked ?? 0);
  for (const plan of rest) {
    const cost = costUpTo(plan);
    const firstCost = costUpTo(first);
    const part = splitTime(plan.time).part;
    const byDay = part === "morning" || part === "afternoon";
    const firstByDay = ["morning", "afternoon"].includes(splitTime(first.time).part);
    const sameDay = splitTime(plan.time).date === splitTime(first.time).date;
    const traits: [string, boolean][] = [
      ["Free", cost === 0],
      ["Costs the least", cost !== null && plans.every((o) => o === plan || (costUpTo(o) ?? Infinity) > cost)],
      ["In the daytime", byDay && !firstByDay],
      ["After dark", part === "night" || (!byDay && firstByDay)],
      ["Shortest trip", !!plan.trip && plans.every((o) => o === plan || longest(o) >= longest(plan) + 4)],
      ["Quick and easy", long(plan) <= 120 && long(first) > 120],
      ["Make a day of it", long(plan) >= 240 && long(first) < 240],
      ["Cheaper", cost !== null && (firstCost === null || cost < firstCost)],
      [`On ${dayName(splitTime(plan.time).date)} instead`, !sameDay],
      ["Something different", true],
    ];
    plan.label = traits.find(([name, holds]) => holds && !taken.has(name))?.[0] ?? "One more idea";
    taken.add(plan.label);
  }
}

/** The same plan, starting earlier or later. */
export function startPlanAt(plan: Plan, start: number, input: PlanSetting): Plan {
  const moved = lay(plan.time, plan.stops, input, skies(input), plan.start, { startAt: start });
  return { ...moved, id: plan.id, label: plan.label };
}

/** Whether a start is still inside the part of the day they both agreed on. */
export function canStartAt(plan: Plan, start: number): boolean {
  const { part } = splitTime(plan.time);
  return start >= Math.min(getPart(part).from, plan.start) && start <= lastStart(part);
}

/** The same plan with another place for one stop. The old one stays on offer. */
export function swapPlace(plan: Plan, index: number, placeId: string, input: PlanSetting): Plan {
  const stop = plan.stops[index];
  const next = stop?.others.find((place) => place.id === placeId);
  if (!stop || !next || !stop.place) return plan;
  const others = [stop.place, ...stop.others.filter((place) => place.id !== placeId)];
  const stops = plan.stops.map((entry, at) => (at === index ? { ...entry, place: next, others } : entry));
  const moved = lay(plan.time, stops, input, skies(input), plan.start, { startAt: plan.start });
  return { ...moved, id: plan.id, label: plan.label };
}

/** The same plan without one stop. The last stop can't go. */
export function dropStop(plan: Plan, index: number, input: PlanSetting): Plan {
  if (plan.stops.length < 2) return plan;
  const stops = plan.stops.filter((_, at) => at !== index);
  const moved = lay(plan.time, stops, input, skies(input), plan.start, { startAt: plan.start });
  return { ...moved, id: plan.id, label: plan.label };
}

/** A plan as the asker sends it back: which one, when, and where. */
export type Choice = { id: string; start: number; stops: { id: string; place: string | null }[] };

export function toChoice(plan: Plan): Choice {
  return {
    id: plan.id,
    start: plan.start,
    stops: plan.stops.map((stop) => ({ id: stop.id, place: stop.place?.id ?? null })),
  };
}

/**
 * The chosen plan with the asker's changes, built again from the plans we made.
 * Null when it asks for something that was never on offer.
 */
export function applyChoice(plans: readonly Plan[], choice: Choice, input: PlanSetting): Plan | null {
  let plan = plans.find((entry) => entry.id === choice.id);
  if (!plan || choice.stops.length === 0) return null;

  for (let index = 0; index < plan.stops.length; ) {
    const wanted = choice.stops[index];
    if (wanted?.id !== plan.stops[index].id) {
      if (plan.stops.length === 1) return null;
      plan = dropStop(plan, index, input);
      continue;
    }
    const now: string | null = plan.stops[index].place?.id ?? null;
    if (wanted.place !== now) {
      if (wanted.place === null) return null;
      plan = swapPlace(plan, index, wanted.place, input);
      if (plan.stops[index].place?.id !== wanted.place) return null;
    }
    index += 1;
  }
  if (plan.stops.length !== choice.stops.length) return null;
  if (choice.start === plan.start) return plan;
  return choice.start % 5 === 0 && canStartAt(plan, choice.start) ? startPlanAt(plan, choice.start, input) : null;
}

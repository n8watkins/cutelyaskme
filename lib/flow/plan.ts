import { getActivity, type Activity } from "../activities";
import { nearestArea } from "../areas";
import type { LatLng } from "../geo";
import { bestStart, makeIdeas, wantedBy, type Idea } from "./ideas";
import { choosePlaces, driveMinutes, hopBetween, middleOf, rankPlaces, searchMiles, type Side } from "./places";
import { skyOver, type Sky } from "./sky";
import { dayName, getPart, sharedTimes, splitTime, timeKey } from "./times";
import type { Answer, AskerHalf, Hop, LeftOut, Need, Place, Plan, PlanStop, Reason, TimeKey } from "./types";

// Turns two people's answers into up to three dates. In two steps, because
// looking up a place costs money and thinking doesn't:
//
//   const draft = draftPlans(input);           // which ideas, in what order
//   const places = await lookUp(draft.searches);  // only what the ideas need
//   const { plans } = finishPlans(draft, places);

export type PlanInput = {
  /** The first day a plan may use, "YYYY-MM-DD". */
  today: string;
  timeZone: string;
  /** The times the asker offered. */
  offered: readonly TimeKey[];
  asker: AskerHalf;
  asked: Answer;
};

export type Search = {
  id: string;
  find: Extract<Activity["find"], { by: "google" | "map" }>;
  /** What to type into the search, with any food they need. */
  words: string;
  near: LatLng;
  miles: number;
};

export type Draft = { input: PlanInput; ideas: Idea[]; searches: Search[]; leftOut: LeftOut[] };

const FOOD_NEEDS: readonly Need[] = ["vegetarian", "vegan", "gluten-free", "halal"];

function sideOf(half: { area: Side["area"]; reach: Side["reach"] }): Side {
  return { area: half.area, reach: half.reach };
}

function skies(input: PlanInput): (date: string) => Sky | null {
  const middle = middleOf(sideOf(input.asker), sideOf(input.asked));
  const known = new Map<string, Sky | null>();
  return (date) => {
    if (!known.has(date)) known.set(date, skyOver(date, middle, input.timeZone));
    return known.get(date)!;
  };
}

export function draftPlans(input: PlanInput): Draft {
  const asker = sideOf(input.asker);
  const asked = sideOf(input.asked);
  const times = sharedTimes(input.offered, input.asked.times).filter(
    (time) => splitTime(time).date >= input.today,
  );
  const { ideas, leftOut } = makeIdeas({
    today: input.today,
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
    searches.set(activity.id, { id: activity.id, find, words, near, miles });
  }
  return { input, ideas, searches: [...searches.values()], leftOut };
}

/** Puts places into the ideas and works out the real times. */
export function finishPlans(
  draft: Draft,
  places: Readonly<Record<string, readonly Place[] | undefined>>,
): { plans: Plan[]; leftOut: LeftOut[] } {
  const { input } = draft;
  const asker = sideOf(input.asker);
  const asked = sideOf(input.asked);
  const sky = skies(input);
  const plans: Plan[] = [];
  const nowhere = new Set<string>();

  draft.ideas.forEach((idea, index) => {
    // A stop we found no place for drops out. A plan needs something left in it.
    const stops = idea.stops.filter(({ activity }) => {
      const lookedUp = activity.find.by === "google" || activity.find.by === "map";
      const found = !lookedUp || (places[activity.id]?.length ?? 0) > 0;
      if (!found) nowhere.add(activity.id);
      return found;
    });
    if (!stops.some((stop) => stop.from !== "us")) return;

    const choices = stops.map(({ activity }) => places[activity.id] ?? null);
    const chosen = choosePlaces(choices, asker, asked);
    const plan = lay(
      idea.time,
      stops.map((stop, at) => ({
        id: stop.activity.id,
        from: stop.from,
        place: chosen[at],
        others: choices[at]
          ? rankPlaces(choices[at], asker, asked)
              .filter((place) => place.id !== chosen[at]?.id)
              .slice(0, 3)
          : [],
      })),
      input,
      sky,
      idea.start,
    );
    plans.push({ ...plan, id: `plan-${index + 1}` });
  });

  label(plans);
  const kept = new Set(plans.flatMap((plan) => plan.stops.map((stop) => stop.id)));
  return {
    plans,
    leftOut: [
      ...draft.leftOut,
      ...[...nowhere]
        .filter((id) => !kept.has(id) && wantedBy(input.asker.picks, input.asked.picks).some((w) => w.activity.id === id))
        .map((id): LeftOut => ({ id, why: "place" })),
    ],
  };
}

type Placed = Pick<PlanStop, "id" | "from" | "place" | "others">;

/** Works out every time in a plan from its stops and where they are. */
function lay(
  time: TimeKey,
  stops: readonly Placed[],
  input: PlanInput,
  sky: (date: string) => Sky | null,
  fallback: number,
  startAt?: number,
): Omit<Plan, "id"> {
  const { date, part } = splitTime(time);
  let last: Place | null = null;
  const hops = stops.map((stop): Hop | null => {
    const hop = last && stop.place ? hopBetween(last, stop.place) : null;
    if (stop.place) last = stop.place;
    return hop;
  });
  const wanted = stops.map((stop) => ({ activity: getActivity(stop.id)!, from: stop.from }));
  const both = sharedTimes(input.offered, input.asked.times);
  const next = { morning: "afternoon", afternoon: "evening", evening: "night", night: null } as const;
  const after = next[part];
  const today = sky(date);
  const start =
    startAt ??
    bestStart(time, wanted, hops, today, !!after && both.includes(timeKey(date, after))) ??
    fallback;

  let at = start;
  const laid = stops.map((stop, index): PlanStop => {
    // Round the walk or drive up to five minutes, the way people read a clock.
    if (index > 0) at = Math.ceil((at + (hops[index]?.minutes ?? 0)) / 5) * 5;
    const begin = at;
    at += wanted[index].activity.minutes;
    return { ...stop, start: begin, end: at, hop: hops[index] };
  });

  const first = laid.find((stop) => stop.place)?.place ?? null;
  const trip = first
    ? { asker: driveMinutes(input.asker.area, first), asked: driveMinutes(input.asked.area, first) }
    : null;
  return {
    label: "",
    time,
    start,
    end: at,
    near: first ? (nearestArea(first)?.label ?? townIn(first.address)) : null,
    trip,
    stops: laid,
    why: reasons(laid, trip, input, today),
  };
}

/** "2720 Main St, Santa Monica, CA 90405" is in Santa Monica. */
function townIn(address: string): string | null {
  const parts = address.split(",").map((part) => part.trim());
  return parts.length >= 3 ? parts[parts.length - (/^(USA|United States)$/i.test(parts.at(-1)!) ? 3 : 2)] : null;
}

function reasons(
  stops: readonly PlanStop[],
  trip: Plan["trip"],
  input: PlanInput,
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
  if (trip && trip.asker > input.asker.reach * 1.1) why.push({ kind: "far", who: "asker" });
  if (trip && trip.asked > input.asked.reach * 1.1) why.push({ kind: "far", who: "asked" });
  return why;
}

/** The most each of them might spend, or null when it could be a lot. */
export function costUpTo(plan: Pick<Plan, "stops">): number | null {
  const most = { 0: 0, 1: 20, 2: 50, 3: null } as const;
  let sum = 0;
  for (const stop of plan.stops) {
    const cost = most[getActivity(stop.id)?.cost ?? 0];
    if (cost === null) return null;
    sum += cost;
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
export function startPlanAt(plan: Plan, start: number, input: PlanInput): Plan {
  const moved = lay(plan.time, plan.stops, input, skies(input), plan.start, start);
  return { ...moved, id: plan.id, label: plan.label };
}

/** Whether a start is still inside the part of the day they both agreed on. */
export function canStartAt(plan: Plan, start: number): boolean {
  const part = getPart(splitTime(plan.time).part);
  return start >= Math.min(part.from, plan.start) && start <= part.to - 30;
}

/** The same plan with another place for one stop. The old one stays on offer. */
export function swapPlace(plan: Plan, index: number, placeId: string, input: PlanInput): Plan {
  const stop = plan.stops[index];
  const next = stop?.others.find((place) => place.id === placeId);
  if (!stop || !next || !stop.place) return plan;
  const others = [stop.place, ...stop.others.filter((place) => place.id !== placeId)];
  const stops = plan.stops.map((entry, at) => (at === index ? { ...entry, place: next, others } : entry));
  const moved = lay(plan.time, stops, input, skies(input), plan.start, plan.start);
  return { ...moved, id: plan.id, label: plan.label };
}

/** The same plan without one stop. The last stop can't go. */
export function dropStop(plan: Plan, index: number, input: PlanInput): Plan {
  if (plan.stops.length < 2) return plan;
  const stops = plan.stops.filter((_, at) => at !== index);
  const moved = lay(plan.time, stops, input, skies(input), plan.start, plan.start);
  return { ...moved, id: plan.id, label: plan.label };
}

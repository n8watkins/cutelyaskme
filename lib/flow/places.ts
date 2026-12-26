import { haversineMiles, type LatLng } from "../geo";
import { fallbackLeg } from "../route-legs";
import type { Area } from "../areas";
import type { Venue } from "../venues";
import type { Hop, Place, Reach, Trip } from "./types";

// Step two: which place for each stop. Fair for both of them first, then close
// together, then well liked.

export type Side = { area: Area; reach: Reach };

/** Nearer than this and you'd walk it. */
const WALK_MILES = 0.6;
/** Finding the car, parking, looking for the door. */
const PARKING_MINUTES = 3;
/** Nobody minds leaving this much before we said they would. */
const EARLY_OUT_MINUTES = 15;

/**
 * Where to look: on the line between the two of them, nearer to whoever wants
 * to travel less. Two people who'd both go 30 minutes meet in the middle.
 */
export function middleOf(asker: Side, asked: Side): LatLng {
  const share = asker.reach / (asker.reach + asked.reach);
  return {
    lat: asker.area.lat + (asked.area.lat - asker.area.lat) * share,
    lng: asker.area.lng + (asked.area.lng - asker.area.lng) * share,
  };
}

/** Never look wider around the middle than this, in miles. It would be the whole county. */
export const MOST_MILES = 12;

/** How wide to look around the middle, in miles. Never tiny. */
export function searchMiles(asker: Side, asked: Side): number {
  const apart = haversineMiles(asker.area, asked.area);
  return Math.min(MOST_MILES, Math.max(4, apart / 2));
}

/** A drive, as a round number people would say. An estimate, so call it "about". */
export function driveMinutes(from: LatLng, to: LatLng): number {
  return Math.max(3, Math.round(fallbackLeg(from, to, "drive").durationSec / 60) + PARKING_MINUTES);
}

/**
 * About how long it takes each of them to get to a place, to the nearest five
 * minutes. That is as exact as the estimate deserves, and it keeps the numbers
 * from pointing at anyone's street.
 */
export function tripTo(place: LatLng, asker: Side, asked: Side): Trip {
  const about = (minutes: number) => Math.max(5, Math.round(minutes / 5) * 5);
  return { asker: about(driveMinutes(asker.area, place)), asked: about(driveMinutes(asked.area, place)) };
}

/** Longer than someone said they'd go. The minutes are an estimate, so a few more don't count. */
export function isTooLong(minutes: number, reach: Reach): boolean {
  return minutes > reach * 1.1;
}

/**
 * Whether a place can be in their plan: around the middle, or no further than each of them
 * said they'd go. The only ice rink in town doesn't have to be halfway.
 */
export function isInReach(place: LatLng, asker: Side, asked: Side): boolean {
  if (haversineMiles(middleOf(asker, asked), place) <= searchMiles(asker, asked) * 1.5) return true;
  const trip = tripTo(place, asker, asked);
  return !isTooLong(trip.asker, asker.reach) && !isTooLong(trip.asked, asked.reach);
}

/** Whether even the middle is over two hours away for both, as it is for people in different cities. */
export function tooFarApart(asker: LatLng, asked: LatLng): boolean {
  return driveMinutes(asker, asked) > 2 * 120;
}

export function hopBetween(from: LatLng, to: LatLng): Hop {
  if (haversineMiles(from, to) <= WALK_MILES) {
    return { minutes: Math.max(1, Math.round(fallbackLeg(from, to, "walk").durationSec / 60)), by: "walk" };
  }
  return { minutes: driveMinutes(from, to), by: "drive" };
}

/** Getting to each stop from the one before, passing over stops without a place. */
export function hopsOf(places: readonly (LatLng | null)[]): (Hop | null)[] {
  let last: LatLng | null = null;
  return places.map((place) => {
    const hop = last && place ? hopBetween(last, place) : null;
    if (place) last = place;
    return hop;
  });
}

/** How many more minutes they're on the road because of one stop. */
export function detour(places: readonly (LatLng | null)[], index: number): number {
  const minutes = (route: readonly (LatLng | null)[]) =>
    hopsOf(route).reduce((sum, hop) => sum + (hop?.minutes ?? 0), 0);
  return minutes(places) - minutes(places.filter((_, at) => at !== index));
}

/** How hard a place is to get to for the two of them. Lower is better. */
function tripCost(place: LatLng, asker: Side, asked: Side): number {
  const mine = driveMinutes(asker.area, place) / asker.reach;
  const theirs = driveMinutes(asked.area, place) / asked.reach;
  const over = Math.max(0, mine - 1) + Math.max(0, theirs - 1);
  // The longer trip counts most, then how uneven the two are.
  return Math.max(mine, theirs) * 30 + Math.abs(mine - theirs) * 20 + over * 120;
}

type Liked = Pick<Venue, "rating" | "reviews">;

function likedScore({ rating, reviews }: Liked): number {
  // No rating (a park on the open map) is neither good nor bad.
  if (rating === 0) return 0;
  // Three people calling somewhere perfect says less than 900 calling it great.
  const trust = reviews === undefined ? 1 : reviews / (reviews + 40);
  return (rating - 4.2) * 12 * trust;
}

/** Whether a place is open for a whole stop. When we don't know its hours, we say yes. */
export function isOpen({ open }: Pick<Place, "open">, start: number, end: number): boolean {
  return !open || open.some((hours) => hours.start <= start && hours.end >= end - EARLY_OUT_MINUTES);
}

/** The best places for one stop on its own, best first. */
export function rankPlaces<P extends LatLng & Liked>(places: readonly P[], asker: Side, asked: Side): P[] {
  return [...places]
    .map((place) => ({ place, cost: tripCost(place, asker, asked) - likedScore(place) }))
    .sort((a, b) => a.cost - b.cost)
    .map((entry) => entry.place);
}

/**
 * One place for each stop. `null` stands for a stop that has no place of its
 * own (at home, or anywhere), and stays null.
 */
export function choosePlaces<P extends LatLng & Liked>(
  stops: readonly (readonly P[] | null)[],
  asker: Side,
  asked: Side,
): (P | null)[] {
  const ranked = stops.map((places) => (places ? rankPlaces(places, asker, asked) : null));
  let best: (P | null)[] = ranked.map((places) => places?.[0] ?? null);
  let bestCost = Infinity;

  const walk = (index: number, chosen: (P | null)[], cost: number, last: P | null, first: P | null) => {
    if (cost >= bestCost) return;
    if (index === ranked.length) {
      // They also have to get home from the last one.
      const total = cost + (last && last !== first ? tripCost(last, asker, asked) * 0.4 : 0);
      if (total < bestCost) {
        best = chosen;
        bestCost = total;
      }
      return;
    }
    const places = ranked[index];
    if (!places) {
      walk(index + 1, [...chosen, null], cost, last, first);
      return;
    }
    for (const place of places) {
      // Costs below zero would break the early stop above, so liking adds on top of 20.
      let step = 20 - likedScore(place);
      if (!first) step += tripCost(place, asker, asked);
      if (last) step += hopBetween(last, place).minutes * 1.6;
      walk(index + 1, [...chosen, place], cost + step, place, first ?? place);
    }
  };
  walk(0, [], 0, null, null);
  return best;
}

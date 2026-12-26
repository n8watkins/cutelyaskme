import { ACTIVITIES } from "./activities";
import type { OpenSlot } from "./hours";

export type Venue = {
  id: string;
  name: string;
  address: string;
  rating: number;
  priceLevel: 1 | 2 | 3 | 4;
  lat: number;
  lng: number;
  imageUrl?: string;
  /** How many people rated it. Absent when we weren't told. */
  reviews?: number;
  /** When it's open. Absent when we weren't told. */
  hours?: OpenSlot[];
  /** "custom" = a hand-dropped map pin (A5); absent = Google Places/OSM result */
  source?: "custom";
};

export const PRICE_LABELS: Record<number, string> = { 1: "$", 2: "$$", 3: "$$$", 4: "$$$$" };

// Map a Google Places priceLevel enum to a 1–4 level.
const PRICE_LEVEL_MAP: Record<string, 1 | 2 | 3 | 4> = {
  PRICE_LEVEL_FREE: 1,
  PRICE_LEVEL_INEXPENSIVE: 1,
  PRICE_LEVEL_MODERATE: 2,
  PRICE_LEVEL_EXPENSIVE: 3,
  PRICE_LEVEL_VERY_EXPENSIVE: 4,
};

export function mapPriceLevel(priceLevel: string | undefined): 1 | 2 | 3 | 4 {
  return (priceLevel && PRICE_LEVEL_MAP[priceLevel]) || 2;
}

// What the first planner, the share check and the calendar know about each idea.
// All keyed by name, because saved plans name their stops ("Mini golf"), and all
// from the one list in lib/activities.ts.

export const ACTIVITY_ICONS: Partial<Record<string, string>> = Object.fromEntries(
  ACTIVITIES.map(({ name, emoji }) => [name, emoji]),
);

/** What to type into Google Places for it. */
export const ACTIVITY_PLACE_QUERY: Partial<Record<string, string>> = Object.fromEntries(
  ACTIVITIES.flatMap(({ name, find }) => (find.by === "google" ? [[name, find.query]] : [])),
);

// Activities served by Overpass (OpenStreetMap) instead of Google Places
export const NATURAL_PLACE_ACTIVITIES: Record<string, string> = Object.fromEntries(
  ACTIVITIES.flatMap(({ name, find }) => (find.by === "map" ? [[name, find.kind]] : [])),
);

/** At home or anywhere at all, so there's no place to pick. */
export const NO_VENUE_ACTIVITIES = new Set(
  ACTIVITIES.filter(({ find }) => find.by === "home" || find.by === "anywhere").map(({ name }) => name),
);

// Default minutes to spend at each stop type
export const DEFAULT_STOP_DURATIONS: Record<string, number> = {
  ...Object.fromEntries(ACTIVITIES.map(({ name, minutes }) => [name, minutes])),
  // The first planner has a button for two hours, and none for 2 h 15.
  Movie: 120,
  __entree__: 75,
};

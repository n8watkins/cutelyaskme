// Finds places: Google for anything with a door, the open map (OpenStreetMap)
// for parks and viewpoints. The old planner's two routes and the plan maker all
// look things up through here. Server only.

import { reserveTrackedApiCall, returnTrackedApiCall } from "@/lib/api-budget";
import { trackApiUsage } from "@/lib/api-usage";
import { isInReach, MOST_MILES } from "@/lib/flow/places";
import type { Missed, Search } from "@/lib/flow/plan";
import { haversineMiles, roughly, type LatLng } from "@/lib/geo";
import { TIME_LIMIT_MS, USER_AGENT } from "@/lib/geocoder";
import { toOpenSlots, type GooglePeriod } from "@/lib/hours";
import { logWarn, safeCode } from "@/lib/log";
import { cacheClaim, cacheGet, cacheRelease, cacheSet } from "@/lib/place-cache";
import { METERS_PER_MILE } from "@/lib/route-legs";
import { mapPriceLevel, type Venue } from "@/lib/venues";

const DAY_MS = 24 * 60 * 60 * 1000;

type Around = { center: LatLng; meters: number };

/** How long one request may take: its own limit, or less when the whole look-up has to be done sooner. */
const timeLeft = (until: number) => Math.max(0, Math.min(TIME_LIMIT_MS, until - Date.now()));

// Google bills a search once, for the dearest field in this list. rating and
// priceLevel already make it the Enterprise tier (1,000 free a month, then $35
// per 1,000), so the number of ratings, the hours and whether a place is still
// open come along for nothing. Never add anything from the tier above it, such
// as reviews.
const SEARCH_FIELD_MASK = [
  "places.id",
  "places.displayName",
  "places.formattedAddress",
  "places.rating",
  "places.userRatingCount",
  "places.priceLevel",
  "places.location",
  "places.photos",
  "places.regularOpeningHours",
  "places.businessStatus",
].join(",");

const GOOGLE_PRICE_LEVELS = [
  "PRICE_LEVEL_INEXPENSIVE",
  "PRICE_LEVEL_MODERATE",
  "PRICE_LEVEL_EXPENSIVE",
  "PRICE_LEVEL_VERY_EXPENSIVE",
] as const;

// One Google call fetches the full 20-result pool per query; callers slice the
// CACHED pool, so "Load 5 more" never re-bills a search or its photo lookups.
// Past the pool there simply isn't more.
const POOL_SIZE = 20;

type GooglePlace = {
  id: string;
  displayName?: { text?: string };
  formattedAddress?: string;
  rating?: number;
  userRatingCount?: number;
  priceLevel?: string;
  location?: { latitude: number; longitude: number };
  photos?: { name: string }[];
  regularOpeningHours?: { periods?: GooglePeriod[] };
  businessStatus?: string;
};

function googleVenue(place: GooglePlace): Venue {
  const periods = place.regularOpeningHours?.periods;
  return {
    id: place.id,
    name: place.displayName?.text ?? "",
    address: place.formattedAddress ?? "",
    rating: place.rating ?? 0,
    reviews: place.userRatingCount,
    priceLevel: mapPriceLevel(place.priceLevel),
    lat: place.location?.latitude ?? 0,
    lng: place.location?.longitude ?? 0,
    // Photos go through /api/photo (on-demand proxy) so GetPhotoMedia is
    // only billed for images a browser actually renders.
    imageUrl: place.photos?.[0]?.name
      ? `/api/photo?name=${encodeURIComponent(place.photos[0].name)}`
      : undefined,
    hours: periods?.length ? toOpenSlots(periods) : undefined,
  };
}

/** Not closed for good, closed for now or still to open, as far as Google says. */
const inBusiness = ({ businessStatus }: GooglePlace) => !businessStatus || businessStatus === "OPERATIONAL";

type GoogleSearch = {
  /** Has to name everything that changes the answer. */
  cacheKey: string;
  userId: string;
  words: string;
  /** Where Google looks first. Places outside it can still come back. */
  around: Around | null;
  /** The dearest price level to include, 1 to 4. */
  price?: number | null;
  /** The date plan this search is counted under. */
  planId?: string | null;
  skipClosed?: boolean;
  /** When the whole look-up has to be done. The old planner waits as long as it takes. */
  until?: number;
};

/**
 * One Google search: from the cache if we have it, otherwise out of the day's
 * budget. A failure is never kept, so the next person to ask gets a new try.
 */
export async function searchGoogle(search: GoogleSearch): Promise<Venue[] | "out of budget" | "failed"> {
  const cached = await cacheGet<Venue[]>(search.cacheKey);
  if (cached !== undefined) return cached;

  const apiKey = process.env.GOOGLE_PLACES_API_KEY;
  if (!apiKey) return "failed";
  if (search.until && !timeLeft(search.until)) return "failed";
  if (!(await reserveTrackedApiCall("places-search", search.userId))) return "out of budget";

  /** Google only bills a search it answers. When our own time runs out we can't tell, so that one counts. */
  let billed = false;
  try {
    const body: Record<string, unknown> = {
      textQuery: search.words,
      pageSize: POOL_SIZE,
      rankPreference: "RELEVANCE",
    };
    if (search.around) {
      const { center, meters } = search.around;
      body.locationBias = {
        circle: { center: { latitude: center.lat, longitude: center.lng }, radius: meters },
      };
    }
    if (search.price) {
      // Everything at or below the requested ceiling. Known Google limitation
      // (verified live): PRICE_LEVEL_FREE is rejected as a filter value, so
      // free venues only appear in unfiltered searches.
      body.priceLevels = GOOGLE_PRICE_LEVELS.slice(0, search.price);
    }

    void trackApiUsage("places-search", 1, search.planId); // outbound call (cache hits return above)
    const response = await fetch("https://places.googleapis.com/v1/places:searchText", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": apiKey,
        "X-Goog-FieldMask": SEARCH_FIELD_MASK,
      },
      body: JSON.stringify(body),
      signal: search.until ? AbortSignal.timeout(timeLeft(search.until)) : undefined,
    });
    billed = response.ok;
    if (!response.ok) {
      logWarn({ event: "place_search_failed", reason: "refused", route: "google", status: response.status });
      return "failed";
    }

    const { places = [] } = (await response.json()) as { places?: GooglePlace[] };
    const pool = (search.skipClosed ? places.filter(inBusiness) : places).map(googleVenue);
    // Yelp searches were rating-sorted; Google only ranks by relevance, so
    // restore best-first ordering within the pool.
    pool.sort((a, b) => b.rating - a.rating);
    await cacheSet(search.cacheKey, pool, DAY_MS);
    return pool;
  } catch (error) {
    // Only the error's name: its message can quote what came back, addresses too.
    const { name } = error as Error;
    logWarn({ event: "place_search_failed", reason: "unreachable", route: "google", error: safeCode(name) });
    billed ||= name === "TimeoutError";
    return "failed";
  } finally {
    if (!billed) await returnTrackedApiCall("places-search", search.userId);
  }
}

/**
 * The same, but nobody pays for it twice: a second tab, or a reload halfway, waits
 * for the answer that's already on its way.
 */
async function searchGoogleOnce(search: GoogleSearch & { until: number }) {
  const { cacheKey, until } = search;
  let known = await cacheGet<Venue[]>(cacheKey);
  // A claim runs out by itself, in case whoever has it never gets to the end.
  while (known === undefined && !(await cacheClaim(cacheKey, TIME_LIMIT_MS + 2_000))) {
    if (Date.now() >= until) return "failed";
    await new Promise((done) => setTimeout(done, 500));
    known = await cacheGet<Venue[]>(cacheKey);
  }
  if (known !== undefined) return known;
  const found = await searchGoogle(search);
  await cacheRelease(cacheKey);
  return found;
}

// overpass-api.de 406s requests without a User-Agent and rate-limits bursts —
// try mirrors in order (C6).
const MAP_SERVERS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
];

type MapElement = {
  type: "node" | "way" | "relation";
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
};

// "out center 40": fetch generously, then rank/filter ourselves — the old
// "out 10" capped BEFORE the name filter, so unnamed elements ate the quota.
function mapQuery(kind: string, { center, meters }: Around): string {
  const around = `(around:${meters},${center.lat},${center.lng})`;
  switch (kind) {
    case "park":
      return `[out:json][timeout:15];(node["leisure"="park"]${around};way["leisure"="park"]${around};node["leisure"="garden"]${around};way["leisure"="garden"]${around};);out center 40;`;
    case "viewpoint":
      // Sunset-worthy: viewpoints, peaks, cliffs, beaches (C6).
      return `[out:json][timeout:15];(node["tourism"="viewpoint"]${around};node["natural"="peak"]${around};way["natural"="peak"]${around};node["natural"="cliff"]${around};way["natural"="cliff"]${around};node["natural"="beach"]${around};way["natural"="beach"]${around};);out center 40;`;
    case "stargazing":
      return `[out:json][timeout:15];(node["tourism"="viewpoint"]${around};node["amenity"="observatory"]${around};node["leisure"="nature_reserve"]${around};way["leisure"="nature_reserve"]${around};node["natural"="peak"]${around};);out center 40;`;
    case "scenic_drive":
      // Drive-to destinations: mountain passes, viewpoints, peaks.
      return `[out:json][timeout:15];(node["mountain_pass"="yes"]${around};node["tourism"="viewpoint"]${around};node["natural"="peak"]${around};way["natural"="peak"]${around};);out center 40;`;
    default:
      return `[out:json][timeout:15];(node["leisure"="park"]${around};way["leisure"="park"]${around};);out center 40;`;
  }
}

// Many great OSM spots are unnamed — give them a human label instead of
// throwing them away.
function fallbackName(tags: Record<string, string> | undefined): string | null {
  if (!tags) return null;
  if (tags.tourism === "viewpoint") return "Scenic viewpoint";
  if (tags.natural === "peak") return tags.ele ? `Peak (${tags.ele} m)` : "Hilltop peak";
  if (tags.natural === "cliff") return "Cliff lookout";
  if (tags.natural === "beach") return "Beach";
  if (tags.mountain_pass === "yes") return "Mountain pass";
  if (tags.amenity === "observatory") return "Observatory";
  return null;
}

function mapVenue(el: MapElement): (Venue & { named: boolean }) | null {
  const lat = el.lat ?? el.center?.lat;
  const lon = el.lon ?? el.center?.lon;
  if (!lat || !lon) return null;
  const realName = el.tags?.name;
  const name = realName ?? fallbackName(el.tags);
  if (!name) return null;

  const street = el.tags?.["addr:street"] ?? "";
  const city = el.tags?.["addr:city"] ?? el.tags?.["addr:suburb"] ?? "";
  const address = [street, city].filter(Boolean).join(", ") || `${lat.toFixed(4)}, ${lon.toFixed(4)}`;

  return {
    id: `osm-${el.type}-${el.id}`,
    name,
    address,
    rating: 0,
    priceLevel: 1,
    lat,
    lng: lon,
    named: !!realName,
  };
}

/** The ten best: named spots first, then closest first. */
function bestOnTheMap(elements: MapElement[], center: LatLng): Venue[] {
  return elements
    .map(mapVenue)
    .filter((v): v is Venue & { named: boolean } => v !== null)
    .sort(
      (a, b) =>
        Number(b.named) - Number(a.named) || haversineMiles(center, a) - haversineMiles(center, b),
    )
    .slice(0, 10)
    .map((v) => {
      const { named: _ignored, ...rest } = v;
      void _ignored;
      return rest;
    });
}

/**
 * One search on the open map, free but kept for a day all the same. A failure
 * is never kept: one bad answer used to make whole areas look empty for a day.
 * "too slow" means that time ran out at the first of the servers it was given.
 */
export async function searchOpenMap(search: {
  kind: string;
  around: Around;
  /** Whose daily budget it comes out of. The old planner's map searches have none. */
  userId?: string;
  /** The date plan this search is counted under. */
  planId?: string | null;
  /** When the whole look-up has to be done. The old planner waits as long as it takes. */
  until?: number;
  /** Where to ask, in this order. A server that turns us away is taken out. */
  servers?: string[];
}): Promise<Venue[] | "out of budget" | "failed" | "too slow"> {
  const { kind, around, until, servers = [...MAP_SERVERS] } = search;
  const { center, meters } = around;
  const cacheKey = `overpass:${kind}:${center.lat.toFixed(3)}:${center.lng.toFixed(3)}:r${meters}`;
  const cached = await cacheGet<Venue[]>(cacheKey);
  if (cached !== undefined) return cached;

  let partly: Venue[] | null = null;
  while (servers.length > 0) {
    if (until && !timeLeft(until)) break;
    // Never says no today: the open map has no daily limit in lib/api-limits.ts.
    if (search.userId && !(await reserveTrackedApiCall("overpass", search.userId))) return "out of budget";
    const limit = until ? AbortSignal.timeout(timeLeft(until)) : undefined;
    try {
      void trackApiUsage("overpass", 1, search.planId);
      const response = await fetch(servers[0], {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          // overpass-api.de 406s UA-less requests — this was the "seemingly
          // not connected" bug (C6).
          "User-Agent": USER_AGENT,
        },
        body: `data=${encodeURIComponent(mapQuery(kind, around))}`,
        signal: limit,
      });
      if (response.ok) {
        const { elements, remark } = (await response.json()) as { elements: MapElement[]; remark?: string };
        const venues = bestOnTheMap(elements, center);
        if (!remark?.includes("error")) {
          await cacheSet(cacheKey, venues, DAY_MS);
          return venues;
        }
        // It broke halfway: still a 200, with a remark and what it had by then. That's
        // better than nothing, but only when no other server has the whole answer.
        if (venues.length > 0) partly = venues;
      }
      logWarn({ event: "place_search_failed", reason: "refused", route: "open_map", status: response.status });
    } catch (error) {
      logWarn({ event: "place_search_failed", reason: "unreachable", route: "open_map", error: safeCode((error as Error).name) });
      // Our own time ran out. That can be this one search, so the server isn't down.
      if (limit?.aborted) return partly ?? "too slow";
    }
    servers.shift();
  }
  return partly ?? "failed";
}

const AT_ONCE = 4;

/** How long someone waits for their plans. What isn't back by then is left out. */
const WHOLE_LIMIT_MS = 15_000;

/**
 * Looks up everything a draft from lib/flow/plan.ts asks for. Never throws:
 * what couldn't be looked up is in `missed` and has no list in `places`. An
 * empty list means we looked and nothing is there.
 */
export async function lookUp(
  searches: readonly Search[],
  userId: string,
): Promise<{ places: Record<string, Venue[]>; missed: Missed }> {
  const places: Record<string, Venue[]> = {};
  const missed: Missed = {};
  const until = Date.now() + WHOLE_LIMIT_MS;

  const look = ({ find, words, near }: Search, howWide: number, servers?: string[]) => {
    // Rounded, so that couples from the same parts of town share a search.
    const center = roughly(near);
    const miles = Math.ceil(howWide);
    const around = { center, meters: Math.round(miles * METERS_PER_MILE) };
    return find.by === "map"
      ? searchOpenMap({ kind: find.kind, around, userId, until, servers })
      : searchGoogleOnce({
          cacheKey: `gp-near:${words}:${center.lat},${center.lng}:${miles}mi`,
          userId,
          words,
          around,
          skipClosed: true,
          until,
        });
  };

  const run = async (search: Search, servers?: string[]) => {
    let found = await look(search, search.miles, servers);
    // Google looks past the circle by itself. The open map never does, so when there's
    // nothing in it, that gets a second, wider look.
    const none = Array.isArray(found) && found.length === 0;
    if (none && search.find.by === "map" && search.miles < MOST_MILES) found = await look(search, MOST_MILES, servers);
    if (Array.isArray(found)) {
      places[search.id] = found.filter((place) => isInReach(place, ...search.sides));
      delete missed[search.id];
    } else missed[search.id] = found === "out of budget" ? "limit" : "failed";
    return found;
  };

  // The open map turns away bursts, so its searches go one after the other. One that
  // takes too long waits until the rest is done and then tries the other server.
  const askTheMap = async () => {
    const servers = [...MAP_SERVERS];
    let line = searches.filter(({ find }) => find.by === "map");
    for (let round = 0; round < MAP_SERVERS.length; round += 1) {
      const slow: Search[] = [];
      for (const search of line) {
        if ((await run(search, servers)) !== "too slow") continue;
        slow.push(search);
        servers.push(servers.shift()!);
      }
      line = slow;
    }
  };

  const waiting: (() => Promise<unknown>)[] = [
    askTheMap,
    ...searches.filter(({ find }) => find.by === "google").map((search) => () => run(search)),
  ];
  const lane = async () => {
    for (let next = waiting.shift(); next; next = waiting.shift()) await next();
  };
  await Promise.all(Array.from({ length: AT_ONCE }, lane));

  return { places, missed };
}

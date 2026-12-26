// Turns what someone typed, or where their phone says they are, into the name of
// a neighborhood or town. Never a street address: nobody needs one to plan a
// date. The built-in list is lib/areas.ts; this asks the free geocoder for
// everywhere else. Server only.

import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { findAreas, nearestArea, type Area } from "@/lib/areas";
import { db } from "@/lib/db";
import { invites } from "@/lib/db/schema";
import { roughly, type LatLng } from "@/lib/geo";
import { askGeocoder, TIME_LIMIT_MS } from "@/lib/geocoder";
import { withoutToken } from "@/lib/invite-token";
import { logWarn, safeCode } from "@/lib/log";
import { cacheGet, cacheSet } from "@/lib/place-cache";

const MONTH_MS = 30 * 24 * 60 * 60 * 1000;
const MOST = 5;

type Address = Partial<Record<string, string>>;
type GeocoderPlace = { lat: string; lon: string; address?: Address };

/** "Pearl District, Portland" or "Eugene, Oregon". Null for anything bigger than a town. */
function labelOf(address: Address): string | null {
  const neighborhood = address.neighbourhood ?? address.quarter ?? address.suburb ?? address.borough;
  const town = address.hamlet ?? address.village ?? address.town ?? address.city ?? address.municipality;
  if (!neighborhood && !town) return null;
  // The place it's in, too: there's a Springfield in most states.
  return [...new Set([neighborhood, town, address.state])].filter(Boolean).slice(0, 2).join(", ");
}

/**
 * From the cache or the geocoder. `here` is where they are, if that was the
 * question. Null when the geocoder didn't answer, which is never kept.
 */
async function geocode(
  cacheKey: string,
  what: "search" | "reverse",
  params: Record<string, string>,
  here?: LatLng,
): Promise<Area[] | null> {
  const cached = await cacheGet<Area[]>(cacheKey);
  if (cached !== undefined) return cached;

  try {
    const answer = await askGeocoder<GeocoderPlace | GeocoderPlace[]>(
      what,
      { ...params, addressdetails: "1", "accept-language": "en" },
      TIME_LIMIT_MS,
    );
    if (!answer) {
      logWarn({ event: "area_search_failed", reason: "refused", route: "geocoder" });
      return null;
    }
    const areas = new Map<string, Area>();
    for (const { lat, lon, address = {} } of [answer].flat()) {
      const label = labelOf(address);
      if (!label || areas.has(label)) continue;
      areas.set(label, { label, ...(here ?? roughly({ lat: Number(lat), lng: Number(lon) })) });
    }
    const found = [...areas.values()].slice(0, MOST);
    await cacheSet(cacheKey, found, MONTH_MS);
    return found;
  } catch (error) {
    // Only the error's name: its message can quote what they typed.
    logWarn({ event: "area_search_failed", reason: "unreachable", route: "geocoder", error: safeCode((error as Error).name) });
    return null;
  }
}

/** Up to five areas by that name. Null when we couldn't look. */
export async function searchAreas(typed: string): Promise<Area[] | null> {
  const known = findAreas(typed, MOST);
  if (known.length > 0 || typed.length < 3) return known;
  // Hashed, because the cache is never emptied and some people type their address.
  const key = createHash("sha256").update(typed.toLowerCase()).digest("base64url");
  // "settlement" is anything from a neighborhood up, so no streets and no shops.
  // Ten, because the ones bigger than a town drop out.
  return geocode(`areas:called:${key}`, "search", { q: typed, featureType: "settlement", limit: "10" });
}

/** What it's called around there. Null when we couldn't look. */
export async function areasAt(point: LatLng): Promise<Area[] | null> {
  const here = roughly(point);
  const known = nearestArea(here);
  if (known) return [known];
  const params = { lat: String(here.lat), lon: String(here.lng), zoom: "14" }; // 14 = a neighborhood
  return geocode(`areas:at:${here.lat},${here.lng}`, "reverse", params, here);
}

/** The invite behind a link, while it's still open. */
export async function openInviteId(token: string): Promise<string | null> {
  const [invite] = await db
    .select({ id: invites.id })
    .from(invites)
    .where(and(eq(invites.token, token), eq(invites.status, "pending")))
    .limit(1)
    .catch(withoutToken);
  return invite?.id ?? null;
}

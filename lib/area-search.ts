// Turns what someone typed, or where their phone says they are, into the name of
// a neighborhood or town. Never a street address: nobody needs one to plan a
// date. The browser already has the built-in list in lib/areas.ts, so a name that
// gets here is a question for the free geocoder. Server only.

import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { nearestArea, type Area } from "@/lib/areas";
import { db } from "@/lib/db";
import { invites } from "@/lib/db/schema";
import { roughly, type LatLng } from "@/lib/geo";
import { askGeocoder, TIME_LIMIT_MS } from "@/lib/geocoder";
import { withoutToken } from "@/lib/invite-token";
import { logWarn, safeCode } from "@/lib/log";
import { cacheGet, cacheSet } from "@/lib/place-cache";

const DAY_MS = 24 * 60 * 60 * 1000;
const MONTH_MS = 30 * DAY_MS;
const MOST = 5;

// The geocoder's words for a part of a town and for a town, the smallest first. A
// result says which it is, and its address has the names under the same words.
const PARTS = ["neighbourhood", "quarter", "suburb", "borough"];
const TOWNS = ["hamlet", "village", "town", "city", "municipality"];

type Address = Partial<Record<string, string>>;
type GeocoderPlace = { lat: string; lon: string; addresstype?: string; address?: Address };

/** "Pearl District, Portland, Oregon" or "Eugene, Oregon". Null for anything bigger than a town. */
function labelOf(address: Address): string | null {
  const nameOf = (kinds: string[]) => kinds.map((kind) => address[kind]).find(Boolean);
  const names = [nameOf(PARTS), nameOf(TOWNS)].filter(Boolean);
  if (names.length === 0) return null;
  // With the state: there's a Springfield in most of them, and a Downtown in every one.
  return [...new Set([...names, address.state])].filter(Boolean).join(", ");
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
    for (const { lat, lon, addresstype = "", address = {} } of [answer].flat()) {
      // A name can also be a street's, a house's or a county's.
      if (what === "search" && ![...PARTS, ...TOWNS].includes(addresstype)) continue;
      const label = labelOf(address);
      if (!label || areas.has(label)) continue;
      areas.set(label, { label, ...(here ?? roughly({ lat: Number(lat), lng: Number(lon) })) });
    }
    const found = [...areas.values()].slice(0, MOST);
    // Finding nothing is kept for less long: that's what a mistake of ours would look like.
    await cacheSet(cacheKey, found, found.length > 0 ? MONTH_MS : DAY_MS);
    return found;
  } catch (error) {
    // Only the error's name: its message can quote what they typed.
    logWarn({ event: "area_search_failed", reason: "unreachable", route: "geocoder", error: safeCode((error as Error).name) });
    return null;
  }
}

/** Up to five areas by that name. Null when we couldn't look. */
export async function searchAreas(typed: string): Promise<Area[] | null> {
  if (typed.length < 3) return [];
  // Hashed, because the cache is never emptied and some people type their address.
  const key = createHash("sha256").update(typed.toLowerCase()).digest("base64url");
  // featureType=settlement sounds right, but leaves out neighborhoods. So this gets
  // everything with an address, and twenty of them, because most kinds drop out.
  return geocode(`areas:named:${key}`, "search", { q: typed, layer: "address", limit: "20" });
}

/** What it's called around there. Null when we couldn't look. */
export async function areasAt(point: LatLng): Promise<Area[] | null> {
  const here = roughly(point);
  const known = nearestArea(here);
  if (known) return [known];
  const params = { lat: String(here.lat), lon: String(here.lng), zoom: "15" }; // Down to a neighborhood. 16 is a street.
  return geocode(`areas:around:${here.lat},${here.lng}`, "reverse", params, here);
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

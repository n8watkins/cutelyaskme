// Asking Nominatim, the open map's free geocoder. Shared by /api/geocode, the
// park search and the area search. Server only: a browser can't send the
// User-Agent it asks for, and it counts requests per address.

import { cacheGet, cacheSet } from "@/lib/place-cache";
import { checkRateLimit } from "@/lib/rate-limit";

/** The open map's servers turn away anyone who doesn't say what they are and where to find them. */
export const USER_AGENT = "CutelyAsk/1.0 (https://cutelyaskme.n8builds.dev)";

/** How long a person waits for somebody else's server before we go on without it. */
export const TIME_LIMIT_MS = 8_000;

const SECOND_MS = 1_000;
const PAUSED = "geocoder:paused";

/**
 * It lets a whole app ask once a second, and blocks one that doesn't keep to that.
 * So everybody waits for a second of their own, but not for longer than a few.
 */
async function waitForTurn(): Promise<boolean> {
  for (let tries = 0; tries < 5; tries += 1) {
    if (tries > 0) await new Promise((done) => setTimeout(done, SECOND_MS - (Date.now() % SECOND_MS)));
    if (await checkRateLimit("geocoder", 1, SECOND_MS)) return true;
  }
  return false;
}

/** Null when it says no, or is asked too much. Throws when it can't be reached, or not in time. */
export async function askGeocoder<T>(
  what: "search" | "reverse",
  params: Record<string, string>,
  timeLimitMs?: number,
): Promise<T | null> {
  if (!(await waitForTurn()) || (await cacheGet(PAUSED))) return null;

  const response = await fetch(
    `https://nominatim.openstreetmap.org/${what}?${new URLSearchParams({ format: "json", ...params })}`,
    {
      headers: { "User-Agent": USER_AGENT },
      signal: timeLimitMs ? AbortSignal.timeout(timeLimitMs) : undefined,
    },
  );
  if (response.status === 429) await cacheSet(PAUSED, true, 60 * SECOND_MS);
  return response.ok ? ((await response.json()) as T) : null;
}

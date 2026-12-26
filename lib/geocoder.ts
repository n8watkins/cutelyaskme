// Asking Nominatim, the open map's free geocoder. Shared by /api/geocode, the
// park search and the area search. Server only: a browser can't send the
// User-Agent it asks for, and it counts requests per address.

/** The open map's servers turn away anyone who doesn't say what they are. */
export const USER_AGENT = "CutelyAsk/1.0";

/** How long a person waits for somebody else's server before we go on without it. */
export const TIME_LIMIT_MS = 8_000;

/** Null when it says no. Throws when it can't be reached, or not in time. */
export async function askGeocoder<T>(
  what: "search" | "reverse",
  params: Record<string, string>,
  timeLimitMs?: number,
): Promise<T | null> {
  const response = await fetch(
    `https://nominatim.openstreetmap.org/${what}?${new URLSearchParams({ format: "json", ...params })}`,
    {
      headers: { "User-Agent": USER_AGENT },
      signal: timeLimitMs ? AbortSignal.timeout(timeLimitMs) : undefined,
    },
  );
  return response.ok ? ((await response.json()) as T) : null;
}

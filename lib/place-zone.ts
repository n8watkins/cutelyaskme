import zoneAt from "@photostructure/tz-lookup";
import type { LatLng } from "./geo";
import { isValidTimeZone } from "./plan-time";

/**
 * The time zone of the first of these spots that has one. "Saturday evening" means
 * evening where the date is, and the phone that wrote the card can be somewhere else.
 * Far out at sea there are only zones that nobody lives by, so those don't count.
 *
 * Server only: its map of the world's zones is 70 kB.
 */
export function zoneOf(spots: readonly LatLng[]): string | null {
  const zones = spots.map(({ lat, lng }) => zoneAt(lat, lng));
  return zones.find((zone) => !zone.startsWith("Etc/") && isValidTimeZone(zone)) ?? null;
}

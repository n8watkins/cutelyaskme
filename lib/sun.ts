import { ACTIVITIES } from "@/lib/activities";
import { formatTime } from "@/lib/datetime";

// We only know when the sun sets, so a sunrise is held to the same rule as the
// rest of the day: not after dark.
const RULES = { day: "daylight", sunrise: "daylight", sunset: "atSunset", dark: "needsDark" } as const;

/** By name, like the maps in lib/venues.ts. Ideas that don't care aren't in it. */
export const SUN_SENSITIVE: Record<string, "atSunset" | "needsDark" | "daylight"> = Object.fromEntries(
  ACTIVITIES.flatMap(({ name, light }) => (light ? [[name, RULES[light]]] : [])),
);

// Flag a stop whose scheduled time fights the daylight (sunset is computed exactly).
export function sunWarning(
  key: string,
  startMin: number,
  sun: { sunset: number; dusk: number } | null,
): string | null {
  if (!sun) return null;
  const kind = SUN_SENSITIVE[key];
  if (!kind) return null;
  if (kind === "atSunset") {
    if (startMin > sun.sunset + 30) return `🌃 sun sets ~${formatTime(sun.sunset)} — it'll be dark`;
    if (startMin < sun.sunset - 90) return `still bright — sunset's ~${formatTime(sun.sunset)}`;
    return null;
  }
  if (kind === "needsDark") {
    if (startMin < sun.dusk) return `🌅 too early, it isn't dark until ~${formatTime(sun.dusk)}`;
    return null;
  }
  if (startMin > sun.sunset) return `🌃 sun's down by then (~${formatTime(sun.sunset)})`;
  return null;
}

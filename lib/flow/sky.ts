import SunCalc from "suncalc";
import type { LatLng } from "../geo";

/** Sunrise, sunset and the end of dusk, in minutes after midnight there. */
export type Sky = { sunrise: number; sunset: number; dark: number };

/** The sky over a place on a day, on that place's own clock. */
export function skyOver(date: string, place: LatLng, timeZone: string): Sky | null {
  const [year, month, day] = date.split("-").map(Number);
  // Noon there, near enough: SunCalc wants any instant during the local day.
  const noon = new Date(Date.UTC(year, month - 1, day, 12) - (place.lng / 15) * 3_600_000);
  const times = SunCalc.getTimes(noon, place.lat, place.lng);
  const minute = (at: Date) => {
    if (Number.isNaN(at.getTime())) return null;
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      hour: "2-digit",
      minute: "2-digit",
    }).formatToParts(at);
    const part = (type: string) => Number(parts.find((entry) => entry.type === type)?.value);
    return part("hour") * 60 + part("minute");
  };
  const sunrise = minute(times.sunrise);
  const sunset = minute(times.sunset);
  // Far north the sun may not set, or the sky may never go dark.
  if (sunrise === null || sunset === null || sunset < sunrise) return null;
  const dusk = minute(times.dusk);
  return { sunrise, sunset, dark: dusk === null || dusk < sunset ? sunset + 35 : dusk };
}

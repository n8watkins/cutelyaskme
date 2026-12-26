import { getActivity } from "./activities";
import { formatDateLabel } from "./date-options";
import { formatTime } from "./datetime";
import type { ItineraryJson } from "./db/schema";
import { splitTime } from "./flow/times";
import type { Place, Plan } from "./flow/types";
import { legacyStopColumns, type NewPlanStop } from "./plan-stops";
import { resolveZonedDateTime } from "./plan-time";
import { legKey, type LegMode } from "./route-legs";
import type { Venue } from "./venues";

// A plan from lib/flow, written down the way date_plans and plan_stops have
// always held one. The dashboard, the plan page, the calendar and the emails all
// read those, and none of them needs to know where a plan came from.

export function planAsRows(planId: string, plan: Plan) {
  const { date } = splitTime(plan.time);
  const stops = plan.stops.map((stop, position) => ({
    id: crypto.randomUUID(),
    planId,
    position,
    kind: "activity" as const,
    activity: nameOf(stop.id),
    durationMinutes: stop.end - stop.start,
    // A plan rounds every start up to five minutes. The wait goes in with the trip,
    // so lib/date-end.ts, which adds these up, ends the date when the asker saw it end.
    // The older planner leaves the trips out, so its times are too early for a date like this.
    travelMinutes: position === 0 ? 0 : stop.start - plan.stops[position - 1].end,
    venue: stop.place && JSON.stringify(venueOf(stop.place)),
    legMode: stop.hop?.by ?? ("drive" as const),
  })) satisfies NewPlanStop[];

  const itinerary: ItineraryJson = {
    title: "Your date",
    summary: "",
    timeline: plan.stops.map((stop) => ({
      time: formatTime(stop.start),
      emoji: getActivity(stop.id)!.emoji,
      activity: stop.place ? `${nameOf(stop.id)} at ${stop.place.name}` : nameOf(stop.id),
      note: stop.place?.address ?? "",
    })),
    tips: [],
  };

  return {
    columns: {
      selectedDate: date,
      selectedDateLabel: formatDateLabel(date),
      selectedTime: clock(plan.start),
      selectedTimeLabel: formatTime(plan.start),
      ...legacyStopColumns(stops),
      legModes: JSON.stringify(legModesOf(stops)),
      itinerary: JSON.stringify(itinerary),
    },
    stops,
  };
}

/** False once a plan's start has gone by, or when the clocks skip over it. */
export function isStillToCome(plan: Plan, timeZone: string, now: Date): boolean {
  const start = resolveZonedDateTime(splitTime(plan.time).date, clock(plan.start), timeZone);
  return start.ok && start.instant > now;
}

function nameOf(id: string): string {
  return getActivity(id)!.name;
}

/** The place as every other plan stores it. How far each of them has to go and that day's hours stay behind. */
function venueOf(place: Place): Venue {
  const venue: Venue & Partial<Place> = { ...place };
  delete venue.away;
  delete venue.open;
  return venue;
}

/** Keyed from one place to the next. A stop without a place isn't on the route. */
function legModesOf(
  stops: readonly { activity: string; venue: string | null; legMode: LegMode }[],
): Record<string, LegMode> {
  const placed = stops.filter((stop) => stop.venue);
  return Object.fromEntries(
    placed.slice(1).map((stop, index) => [legKey(placed[index].activity, stop.activity), stop.legMode]),
  );
}

/** "18:05" */
function clock(minute: number): string {
  const two = (value: number) => String(value).padStart(2, "0");
  return `${two(Math.floor(minute / 60))}:${two(minute % 60)}`;
}

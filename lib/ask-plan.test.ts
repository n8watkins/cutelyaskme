import { describe, expect, it } from "vitest";
import { ACTIVITIES } from "./activities";
import { isStillToCome, planAsRows } from "./ask-plan";
import { dateEndMinutes } from "./date-end";
import type { Place, Plan } from "./flow/types";

const place = (id: string): Place => ({
  id,
  name: `The ${id}`,
  address: "1 Main St, Culver City, CA 90230, USA",
  rating: 4.6,
  priceLevel: 2,
  lat: 34.01,
  lng: -118.39,
  away: { asker: 25, asked: 15 },
});

/** Coffee, something at home in between that has no place, then a walk to a bookstore. */
const plan: Plan = {
  id: "plan-1",
  label: "Best match",
  time: "2027-01-02/evening",
  start: 18 * 60 + 5,
  end: 21 * 60 + 40,
  near: "Culver City",
  trip: { asker: 25, asked: 15 },
  why: [],
  stops: [
    { id: "coffee", from: "both", start: 1085, end: 1145, place: place("cup"), hop: null, others: [place("mug")] },
    { id: "stargazing", from: "asker", start: 1145, end: 1205, place: null, hop: null, others: [] },
    { id: "bookstore", from: "asked", start: 1215, end: 1300, place: place("shelf"), hop: { minutes: 7, by: "walk" }, others: [] },
  ],
};

describe("planAsRows", () => {
  const { columns, stops } = planAsRows("plan-id", plan);

  it("writes the day and the time the way the old wizard did", () => {
    expect(columns).toMatchObject({
      selectedDate: "2027-01-02",
      selectedDateLabel: "Saturday, Jan 2",
      selectedTime: "18:05",
      selectedTimeLabel: "6:05 PM",
      selectedEntreeVenue: null,
    });
  });

  it("stores each stop by name, in order, without who travels how far", () => {
    expect(stops.map((stop) => [stop.position, stop.kind, stop.activity])).toEqual([
      [0, "activity", "Coffee"],
      [1, "activity", "Stargazing"],
      [2, "activity", "Bookstore"],
    ]);
    expect(stops.every((stop) => stop.planId === "plan-id")).toBe(true);
    expect(new Set(stops.map((stop) => stop.id)).size).toBe(3);
    const { away, ...venue } = place("cup");
    expect(away).toBeDefined();
    expect(JSON.parse(stops[0].venue!)).toEqual(venue);
    expect(stops[1].venue).toBeNull();
    expect(JSON.stringify({ columns, stops })).not.toContain("away");
  });

  it("adds up to the same end the plan has", () => {
    expect(stops.map((stop) => [stop.durationMinutes, stop.travelMinutes])).toEqual([
      [60, 0],
      [60, 0],
      [85, 10],
    ]);
    expect(
      dateEndMinutes({
        selectedTime: columns.selectedTime,
        selectedEntree: null,
        selectedActivities: JSON.parse(columns.selectedActivities),
        stops,
        itinerary: null,
      }),
    ).toBe(1300);
  });

  it("keeps how they get from one place to the next", () => {
    expect(stops.map((stop) => stop.legMode)).toEqual(["drive", "drive", "walk"]);
    expect(JSON.parse(columns.legModes)).toEqual({ "Coffee→Bookstore": "walk" });
  });

  it("fills the older columns too", () => {
    expect(JSON.parse(columns.selectedActivities)).toEqual(["Coffee", "Stargazing", "Bookstore"]);
    expect(Object.keys(JSON.parse(columns.selectedActivityVenues))).toEqual(["Coffee", "Bookstore"]);
    expect(JSON.parse(columns.itinerary).timeline).toMatchObject([
      { time: "6:05 PM", activity: "Coffee at The cup", note: "1 Main St, Culver City, CA 90230, USA" },
      { time: "7:05 PM", activity: "Stargazing", note: "" },
      { time: "8:15 PM", activity: "Bookstore at The shelf" },
    ]);
  });

  it("only has lengths that plan_stops accepts", () => {
    for (const { minutes } of ACTIVITIES) {
      expect(Number.isInteger(minutes) && minutes >= 15 && minutes <= 720).toBe(true);
    }
  });
});

describe("isStillToCome", () => {
  it("goes by the clock where the date is", () => {
    const at = (iso: string) => isStillToCome(plan, "America/Los_Angeles", new Date(iso));
    expect(at("2027-01-03T02:04:00Z")).toBe(true);
    expect(at("2027-01-03T02:05:00Z")).toBe(false);
    expect(isStillToCome(plan, "Asia/Tokyo", new Date("2027-01-02T12:00:00Z"))).toBe(false);
  });

  it("refuses a start the clocks skip", () => {
    const early: Plan = { ...plan, time: "2027-03-14/morning", start: 2 * 60 + 30 };
    expect(isStillToCome(early, "America/Los_Angeles", new Date("2027-01-01T00:00:00Z"))).toBe(false);
  });
});

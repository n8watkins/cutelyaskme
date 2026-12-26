import { describe, expect, it } from "vitest";
import { ACTIVITIES, activitiesOn, getActivityByName, GROUPS, seasonsOn } from "./activities";
import pictures from "../art/pictures.json";

// Written out, because these are saved in people's plans and can't be renamed.
const FIRST_NAMES = [
  "Coffee", "Movie", "Arcade", "Bookstore", "Drinks", "Photo booth", "Mini golf",
  "Sunset view", "Gallery stroll", "Park picnic", "Thrift browse", "Record store",
  "Plant shop", "Museum", "Board games", "Karaoke", "Live music", "Stargazing",
  "Scenic drive", "Tea stop", "Surprise ending",
];

describe("the list of date ideas", () => {
  it("has about 150 of them, each with its own id and name", () => {
    expect(ACTIVITIES.length).toBeGreaterThanOrEqual(150);
    expect(new Set(ACTIVITIES.map((a) => a.id)).size).toBe(ACTIVITIES.length);
    expect(new Set(ACTIVITIES.map((a) => a.name)).size).toBe(ACTIVITIES.length);
    for (const { id } of ACTIVITIES) expect(id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  it("keeps every name the first planner saved in people's plans", () => {
    for (const name of FIRST_NAMES) expect(getActivityByName(name), name).toBeDefined();
  });

  it("says when each one works and how long it takes", () => {
    for (const activity of ACTIVITIES) {
      expect(activity.parts.length, activity.id).toBeGreaterThan(0);
      expect(activity.minutes, activity.id).toBeGreaterThanOrEqual(15);
      expect(GROUPS.some((group) => group.id === activity.group), activity.id).toBe(true);
    }
  });

  it("knows what to draw for every one of them", () => {
    expect(Object.keys(pictures).sort()).toEqual(ACTIVITIES.map((activity) => activity.id).sort());
    for (const [id, art] of Object.entries(pictures)) expect(art.length, id).toBeGreaterThan(20);
  });

  it("has something in every group all year round", () => {
    const always = ACTIVITIES.filter((activity) => !activity.season);
    for (const group of GROUPS) {
      expect(always.filter((activity) => activity.group === group.id).length, group.id).toBeGreaterThanOrEqual(5);
    }
  });
});

describe("seasons", () => {
  it("puts holidays inside the season they fall in", () => {
    expect(seasonsOn("2026-12-20")).toEqual(["winter", "christmas"]);
    expect(seasonsOn("2026-12-31")).toEqual(["winter", "newyear"]);
    expect(seasonsOn("2027-02-14")).toEqual(["winter", "valentines"]);
    expect(seasonsOn("2026-10-31")).toEqual(["fall", "halloween"]);
    expect(seasonsOn("2026-11-26")).toEqual(["fall", "thanksgiving", "christmas"]);
    expect(seasonsOn("2026-07-04")).toEqual(["summer"]);
  });

  it("offers a seasonal idea only when one of the days fits", () => {
    const has = (dates: string[], id: string) => activitiesOn(dates).some((activity) => activity.id === id);
    expect(has(["2026-12-20"], "christmas-lights")).toBe(true);
    expect(has(["2026-07-04"], "christmas-lights")).toBe(false);
    expect(has(["2026-07-04", "2026-12-20"], "christmas-lights")).toBe(true);
    expect(has(["2026-07-04"], "coffee")).toBe(true);
  });
});

import { describe, it, expect } from "vitest";
import { ACTIVITIES } from "./activities";
import {
  ACTIVITY_ICONS,
  ACTIVITY_PLACE_QUERY,
  DEFAULT_STOP_DURATIONS,
  mapPriceLevel,
  NATURAL_PLACE_ACTIVITIES,
  NO_VENUE_ACTIVITIES,
} from "./venues";

describe("mapPriceLevel", () => {
  it("maps Google priceLevel enums to 1-4", () => {
    expect(mapPriceLevel("PRICE_LEVEL_FREE")).toBe(1);
    expect(mapPriceLevel("PRICE_LEVEL_INEXPENSIVE")).toBe(1);
    expect(mapPriceLevel("PRICE_LEVEL_MODERATE")).toBe(2);
    expect(mapPriceLevel("PRICE_LEVEL_EXPENSIVE")).toBe(3);
    expect(mapPriceLevel("PRICE_LEVEL_VERY_EXPENSIVE")).toBe(4);
  });
  it("defaults unknown or missing levels to 2", () => {
    expect(mapPriceLevel(undefined)).toBe(2);
    expect(mapPriceLevel("")).toBe(2);
    expect(mapPriceLevel("PRICE_LEVEL_UNSPECIFIED")).toBe(2);
  });
});

describe("what the first planner knows about each idea", () => {
  it("has an icon, a length and one way to find a place for all of them", () => {
    for (const { name } of ACTIVITIES) {
      expect(ACTIVITY_ICONS[name], name).toBeTruthy();
      expect(DEFAULT_STOP_DURATIONS[name], name).toBeGreaterThan(0);
      const ways = [name in ACTIVITY_PLACE_QUERY, name in NATURAL_PLACE_ACTIVITIES, NO_VENUE_ACTIVITIES.has(name)];
      expect(ways.filter(Boolean), name).toHaveLength(1);
    }
  });

  it("still understands an old plan", () => {
    expect(ACTIVITY_PLACE_QUERY).toMatchObject({ Movie: "movie theater", "Photo booth": "photo booth" });
    expect(NATURAL_PLACE_ACTIVITIES).toMatchObject({
      "Park picnic": "park",
      "Sunset view": "viewpoint",
      Stargazing: "stargazing",
      "Scenic drive": "scenic_drive",
    });
    expect(ACTIVITY_ICONS["Photo booth"]).toBe("📸");
    expect(DEFAULT_STOP_DURATIONS["Photo booth"]).toBe(30);
  });

  it("needs no place for an idea at home, or one that works anywhere", () => {
    for (const name of ["Cook together", "Movie night in", "36 questions", "Surprise ending"]) {
      expect(NO_VENUE_ACTIVITIES.has(name), name).toBe(true);
    }
    expect(NO_VENUE_ACTIVITIES.has("Movie")).toBe(false);
  });

  it("keeps the length of the meal, which isn't an idea", () => {
    expect(DEFAULT_STOP_DURATIONS.__entree__).toBe(75);
  });
});

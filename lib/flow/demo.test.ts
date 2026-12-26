import { describe, expect, it } from "vitest";
import { ACTIVITIES } from "../activities";
import { demoPlans, demoStory } from "./demo";
import { samplePlaces } from "./sample-places";

describe("the demo", () => {
  it("has three dates to choose from, near the middle, whatever day someone tries it", () => {
    for (let month = 1; month <= 12; month += 1) {
      const today = `2027-${String(month).padStart(2, "0")}-${String(month * 2).padStart(2, "0")}`;
      const { answer, half } = demoStory(today);
      const { plans } = demoPlans(today, half, answer);
      expect(plans, today).toHaveLength(3);
      for (const plan of plans) {
        expect(plan.stops.length, today).toBeGreaterThan(1);
        expect(plan.stops.every((stop) => stop.place), today).toBe(true);
        expect(plan.trip!.asker, today).toBeLessThanOrEqual(half.reach);
        expect(plan.trip!.asked, today).toBeLessThanOrEqual(answer.reach);
      }
    }
  });

  it("only knows places around Los Angeles, once for each idea", () => {
    for (const { id } of ACTIVITIES) {
      const places = samplePlaces(id);
      expect(new Set(places.map((place) => `${place.name}, ${place.address}`)).size, id).toBe(places.length);
      for (const { name, lat, lng } of places) {
        expect(lat > 33.7 && lat < 34.35 && lng > -118.7 && lng < -118, name).toBe(true);
      }
    }
  });
});

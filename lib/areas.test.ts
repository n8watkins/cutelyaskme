import { describe, expect, it } from "vitest";
import { AREAS, findAreas, isAroundLosAngeles, nearestArea } from "./areas";

describe("areas", () => {
  it("are all somewhere around Los Angeles, once each", () => {
    expect(new Set(AREAS.map((area) => area.label)).size).toBe(AREAS.length);
    for (const { label, lat, lng } of AREAS) {
      expect(lat, label).toBeGreaterThan(33.6);
      expect(lat, label).toBeLessThan(34.5);
      expect(lng, label).toBeGreaterThan(-118.95);
      expect(lng, label).toBeLessThan(-117.6);
    }
  });

  it("are found the way people type them", () => {
    expect(findAreas("silver")[0].label).toBe("Silver Lake");
    expect(findAreas("la canada")[0].label).toBe("La Cañada Flintridge");
    expect(findAreas("LAKE").map((area) => area.label)).toEqual(["Lakewood", "Silver Lake", "Toluca Lake"]);
    expect(findAreas("  ")).toEqual([]);
    expect(findAreas("nowhere at all")).toEqual([]);
  });

  it("know the city itself by name, but never name a point by it", () => {
    expect(findAreas("los angeles").map((area) => area.label)).toEqual(["Los Angeles", "East Los Angeles", "West Los Angeles"]);
    // lib/flow/plan.ts looks for the town in an address on this list, and says the
    // neighborhood when it isn't there. Half the addresses around here say Los Angeles.
    expect(AREAS.map((area) => area.label)).not.toContain("Los Angeles");
    expect(nearestArea(findAreas("los angeles")[0])?.label).toBe("Downtown LA");
  });

  it("are told apart from places elsewhere with the same name", () => {
    const [fairfax] = findAreas("fairfax");
    expect(isAroundLosAngeles(fairfax)).toBe(true);
    expect(isAroundLosAngeles({ ...fairfax, lat: fairfax.lat + 0.025, lng: fairfax.lng - 0.025 })).toBe(true);
    expect(isAroundLosAngeles({ label: "Fairfax", lat: 38.85, lng: -77.3 })).toBe(false);
  });

  it("name a point by the closest one, unless nothing is close", () => {
    expect(nearestArea({ lat: 34.02, lng: -118.48 })?.label).toBe("Santa Monica");
    expect(nearestArea({ lat: 40.7, lng: -74 })).toBeNull();
  });
});

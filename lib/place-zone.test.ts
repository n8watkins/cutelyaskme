import { describe, expect, it } from "vitest";
import { AREAS } from "./areas";
import { zoneOf } from "./place-zone";

const LA = "America/Los_Angeles";

describe("zoneOf", () => {
  it("knows the clock in every area on our list", () => {
    expect(new Set(AREAS.map((area) => zoneOf([area])))).toEqual(new Set([LA]));
  });

  it("knows the clocks elsewhere", () => {
    expect(zoneOf([{ lat: 40.71, lng: -74.0 }])).toBe("America/New_York");
    expect(zoneOf([{ lat: 33.45, lng: -112.07 }])).toBe("America/Phoenix");
    expect(zoneOf([{ lat: 51.5, lng: -0.12 }])).toBe("Europe/London");
  });

  it("goes by the next spot when the first one is out at sea", () => {
    const atSea = { lat: 30, lng: -140 };
    expect(zoneOf([atSea, { lat: 34.05, lng: -118.24 }])).toBe(LA);
    expect(zoneOf([atSea])).toBeNull();
  });
});

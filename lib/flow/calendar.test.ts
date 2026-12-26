import { describe, expect, it } from "vitest";
import { eventFile, googleEvent } from "./calendar";
import type { DateView } from "./views";

const late: DateView = {
  day: "2026-12-31",
  start: 21 * 60 + 30,
  end: 25 * 60,
  near: "Echo Park",
  away: 20,
  hints: [],
  stops: [
    {
      id: "ramen",
      start: 21 * 60 + 30,
      end: 22 * 60 + 30,
      hop: null,
      place: { name: "Noodles, Inc", address: "1 Main St; Los Angeles", lat: 34, lng: -118 },
    },
  ],
};
const link = "https://example.test/invite/abc";

describe("a date in a calendar", () => {
  it("ends the next day when it runs past midnight", () => {
    const url = new URL(googleEvent(late, "Sam", link, "America/Los_Angeles"));
    expect(url.searchParams.get("dates")).toBe("20261231T213000/20270101T010000");
    expect(url.searchParams.get("ctz")).toBe("America/Los_Angeles");
    expect(eventFile(late, "Sam", link)).toContain("DTEND:20270101T010000");
  });

  it("says where to be first, safely", () => {
    const file = eventFile(late, "Sam", link);
    expect(file).toContain("SUMMARY:Date with Sam");
    expect(file).toContain("LOCATION:1 Main St\\; Los Angeles");
    expect(file).toContain("9:30 PM Ramen\\, Noodles\\, Inc");
  });

  it("has what calendar apps insist on", () => {
    const file = eventFile(late, "Sam", link);
    expect(file).toContain("\r\nUID:abc@cutelyaskme\r\n");
    expect(file).toMatch(/\r\nDTSTAMP:\d{8}T\d{6}Z\r\n/);
  });

  it("gives nothing away about a surprise", () => {
    const file = eventFile({ ...late, stops: null }, "Alex", link);
    expect(file).not.toMatch(/ramen|noodles|LOCATION/i);
    expect(googleEvent({ ...late, stops: null }, "Alex", link, "UTC")).not.toMatch(/ramen|noodles/i);
  });
});

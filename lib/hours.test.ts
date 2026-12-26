import { describe, it, expect } from "vitest";
import { dayIndexFromDate, slotMinutes, daySlots, formatDayHours, openAround, openBadge, toOpenSlots } from "./hours";
import type { OpenSlot } from "./hours";

// Restaurant: Fri 5pm–11pm, Sat 5pm–1am (overnight)
const slots: OpenSlot[] = [
  { day: 4, start: "1700", end: "2300", is_overnight: false },
  { day: 5, start: "1700", end: "0100", is_overnight: true },
];

describe("toOpenSlots", () => {
  const at = (day: number, hour: number, minute = 0) => ({ day, hour, minute });

  it("turns Google's week, which starts on Sunday, into ours", () => {
    expect(toOpenSlots([{ open: at(5, 17), close: at(5, 23) }, { open: at(0, 9, 5), close: at(0, 12) }])).toEqual([
      { day: 4, start: "1700", end: "2300", is_overnight: false },
      { day: 6, start: "0905", end: "1200", is_overnight: false },
    ]);
  });
  it("knows a place that closes after midnight", () => {
    const [saturday] = toOpenSlots([{ open: at(6, 17), close: at(0, 1) }]);
    expect(saturday).toEqual({ day: 5, start: "1700", end: "0100", is_overnight: true });
    expect(openBadge([saturday], 5, 1380, 1470).state).toBe("open"); // 11pm–12:30am
  });
  it("opens a place that never closes on all seven days", () => {
    const always = toOpenSlots([{ open: at(0, 0) }]);
    expect(always.map(({ day }) => day)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(openBadge(always, 2, 180, 240).state).toBe("open"); // 3–4am
  });
  it("gives every day its own hours when a place stays open for days", () => {
    const allWeek = toOpenSlots([{ open: at(1, 0), close: at(6, 0) }]); // Monday to Friday, day and night
    expect(allWeek.map(({ day }) => day)).toEqual([0, 1, 2, 3, 4]);
    expect(openBadge(allWeek, 2, 180, 240).state).toBe("open");
    expect(openBadge(allWeek, 5, 720, 780).state).toBe("closed");

    const weekend = toOpenSlots([{ open: at(5, 6), close: at(0, 23) }]); // Friday 6 AM to Sunday 11 PM
    expect([4, 5, 6, 0].map((day) => formatDayHours(weekend, day))).toEqual([
      "6:00 AM – 12:00 AM",
      "12:00 AM – 12:00 AM",
      "12:00 AM – 11:00 PM",
      "Closed",
    ]);
    // Midnight is no reason to go home.
    expect(openAround(weekend, 5)).toEqual([{ start: -1080, end: 2820 }]);

    // One hour a week to clean up.
    const almostAlways = toOpenSlots([{ open: at(1, 10), close: at(1, 9) }]);
    expect(daySlots(almostAlways, 0)).toEqual([{ start: 0, end: 540 }, { start: 600, end: 1440 }]);
    expect(daySlots(almostAlways, 3)).toEqual([{ start: 0, end: 1440 }]);
  });
  it("has one day for a place that closes at midnight", () => {
    expect(toOpenSlots([{ open: at(1, 0), close: at(2, 0) }])).toEqual([
      { day: 0, start: "0000", end: "0000", is_overnight: true },
    ]);
  });
  it("has nothing to say without hours", () => {
    expect(toOpenSlots([])).toEqual([]);
  });
});

describe("dayIndexFromDate", () => {
  it("maps JS weekdays to Yelp 0=Monday", () => {
    expect(dayIndexFromDate("2026-06-15")).toBe(0); // a Monday
    expect(dayIndexFromDate("2026-06-19")).toBe(4); // a Friday
    expect(dayIndexFromDate("2026-06-21")).toBe(6); // a Sunday
  });
  it("returns null for garbage", () => {
    expect(dayIndexFromDate("not-a-date")).toBeNull();
  });
});

describe("slotMinutes", () => {
  it("parses HHMM", () => {
    expect(slotMinutes("1730")).toBe(1050);
    expect(slotMinutes("0000")).toBe(0);
  });
});

describe("daySlots", () => {
  it("extends overnight ends past midnight", () => {
    expect(daySlots(slots, 5)).toEqual([{ start: 1020, end: 1500 }]);
  });
  it("empty for closed days", () => {
    expect(daySlots(slots, 0)).toEqual([]);
  });
});

describe("openAround", () => {
  const open = (day: number, start: string, end: string, is_overnight = false) => ({ day, start, end, is_overnight });

  it("runs on past midnight, and has what is left of the night before", () => {
    const bar = [open(4, "1700", "0200", true), open(5, "1700", "0200", true)];
    expect(openAround(bar, 5)).toEqual([
      { start: -420, end: 120 },
      { start: 1020, end: 1560 },
    ]);
  });

  it("is one long stretch for a place that never closes", () => {
    const always = Array.from({ length: 7 }, (_, day) => open(day, "0000", "2400"));
    expect(openAround(always, 6)).toEqual([{ start: -1440, end: 2880 }]);
  });

  it("is empty on a day off", () => {
    expect(openAround([open(1, "0900", "1700"), open(3, "0900", "1700")], 2)).toEqual([]);
  });
});

describe("formatDayHours", () => {
  it("formats ranges", () => {
    expect(formatDayHours(slots, 4)).toBe("5:00 PM – 11:00 PM");
  });
  it("says Closed", () => {
    expect(formatDayHours(slots, 1)).toBe("Closed");
  });
});

describe("openBadge", () => {
  it("open when window fits inside a slot", () => {
    expect(openBadge(slots, 4, 1140, 1260).state).toBe("open"); // 7–9pm Fri
  });
  it("flags early close", () => {
    const b = openBadge(slots, 4, 1320, 1440); // 10pm–midnight Fri, closes 11
    expect(b.state).toBe("closes-early");
    expect(b.label).toContain("11:00 PM");
  });
  it("flags late open", () => {
    const b = openBadge(slots, 4, 900, 1080); // 3–6pm, opens 5
    expect(b.state).toBe("opens-late");
    expect(b.label).toContain("5:00 PM");
  });
  it("closed that day", () => {
    expect(openBadge(slots, 0, 1140, 1260).state).toBe("closed");
  });
  it("overnight slot covers past-midnight stops", () => {
    expect(openBadge(slots, 5, 1380, 1470).state).toBe("open"); // 11pm–12:30am Sat
  });
  it("unknown without data", () => {
    expect(openBadge([], 4, 1140, 1260).state).toBe("unknown");
    expect(openBadge(slots, null, 1140, 1260).state).toBe("unknown");
  });
});

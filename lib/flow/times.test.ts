import { describe, expect, it } from "vitest";
import {
  addDays,
  daysBetween,
  daysFrom,
  daysToShow,
  isAhead,
  isFreeAfter,
  isTimeKey,
  monthDay,
  sharedTimes,
  shortDay,
  timeName,
} from "./times";

describe("days", () => {
  it("count across months and years", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(daysBetween("2026-12-26", "2027-01-02")).toBe(7);
    expect(daysFrom("2026-12-30", 3)).toEqual(["2026-12-30", "2026-12-31", "2027-01-01"]);
  });

  it("read the way people say them", () => {
    expect(timeName("2027-01-02/evening")).toBe("Saturday evening");
    expect(timeName("2027-01-02/night")).toBe("Saturday night");
    expect(shortDay("2027-01-02")).toBe("Sat");
    expect(monthDay("2027-01-02")).toBe("Jan 2");
  });

  it("show whole weeks, and every time that's stamped", () => {
    expect(daysToShow([], "2027-01-02", 7)).toBe(7);
    expect(daysToShow(["2027-01-08/evening"], "2027-01-02", 7)).toBe(7);
    expect(daysToShow(["2027-01-09/evening"], "2027-01-02", 7)).toBe(14);
    expect(daysToShow(["2027-01-09/evening"], "2027-01-02", 21)).toBe(21);
  });
});

describe("times", () => {
  it("only accepts a real day and a part of it", () => {
    expect(isTimeKey("2027-01-02/evening")).toBe(true);
    for (const bad of ["2027-02-30/evening", "2027-01-02/teatime", "2027-01-02", "2027-01-02/evening/x", 7, null]) {
      expect(isTimeKey(bad), String(bad)).toBe(false);
    }
  });

  it("finds what both people can do, soonest first", () => {
    expect(
      sharedTimes(
        ["2027-01-03/evening", "2027-01-02/night", "2027-01-02/morning", "2027-01-02/morning"],
        ["2027-01-02/morning", "2027-01-02/night", "2027-01-03/evening", "2027-01-04/evening"],
      ),
    ).toEqual(["2027-01-02/morning", "2027-01-02/night", "2027-01-03/evening"]);
  });

  it("stops offering a part of today once it's nearly over", () => {
    const today = "2027-01-02";
    // An hour to get ready, and the last evening starts at half past eight.
    expect(isAhead("2027-01-02/evening", today, 19 * 60 + 30)).toBe(true);
    expect(isAhead("2027-01-02/evening", today, 19 * 60 + 31)).toBe(false);
    expect(isAhead("2027-01-03/morning", today, 23 * 60)).toBe(true);
    expect(isAhead("2027-01-01/night", today, 0)).toBe(false);
  });

  it("knows when someone is free for the next part as well", () => {
    expect(isFreeAfter("2027-01-02/evening", ["2027-01-02/evening", "2027-01-02/night"])).toBe(true);
    expect(isFreeAfter("2027-01-02/evening", ["2027-01-02/evening", "2027-01-03/night"])).toBe(false);
    expect(isFreeAfter("2027-01-02/night", ["2027-01-02/night", "2027-01-03/morning"])).toBe(false);
  });
});

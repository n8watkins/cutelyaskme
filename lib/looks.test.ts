import { describe, expect, it } from "vitest";
import { DEFAULT_LOOK, getLook, isLookId, LOOKS, looksFor } from "./looks";

describe("looks", () => {
  it("put the one that suits the day first", () => {
    expect(looksFor("2026-12-20")[0].id).toBe("christmas");
    expect(looksFor("2026-12-30")[0].id).toBe("newyear");
    expect(looksFor("2027-02-10")[0].id).toBe("valentines");
    expect(looksFor("2027-04-10")[0].id).toBe(DEFAULT_LOOK);
    expect(looksFor("2027-04-10")).toHaveLength(LOOKS.length);
  });

  it("fall back to the default for an id they don't know", () => {
    expect(getLook("made-up").id).toBe(DEFAULT_LOOK);
    expect(isLookId("made-up")).toBe(false);
    expect(isLookId("christmas")).toBe(true);
  });
});

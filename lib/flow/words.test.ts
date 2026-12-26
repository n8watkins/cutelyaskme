import { describe, expect, it } from "vitest";
import { ACTIVITIES } from "../activities";
import { hints, ideaInText, stopNames, timesText } from "./words";

describe("saying it", () => {
  it("groups times by day, the way people say them", () => {
    expect(timesText(["2027-01-02/evening"])).toBe("Saturday evening");
    expect(timesText(["2027-01-02/evening", "2027-01-03/afternoon"])).toBe("Saturday evening and Sunday afternoon");
    expect(timesText(["2027-01-02/morning", "2027-01-02/afternoon", "2027-01-02/evening"])).toBe(
      "Saturday morning, afternoon and evening",
    );
    expect(timesText(["2027-01-02/afternoon", "2027-01-02/evening", "2027-01-03/morning"])).toBe(
      "Saturday afternoon and evening, and Sunday morning",
    );
    expect(timesText(["2027-01-02/evening", "2027-01-03/evening", "2027-01-04/evening"])).toBe(
      "Saturday evening, Sunday evening, and more",
    );
  });

  it("only starts a sentence with a capital", () => {
    expect(stopNames([{ id: "ramen" }, { id: "mini-golf" }, { id: "ice-cream" }])).toBe("Ramen, mini golf and ice cream");
    expect(ideaInText("korean-bbq")).toBe("Korean BBQ");
  });

  it("never names a place or an idea in a hint about a surprise", () => {
    for (const activity of ACTIVITIES) {
      const said = hints({ stops: [{ id: activity.id }] } as Parameters<typeof hints>[0]).join(" ").toLowerCase();
      expect(said).not.toContain(activity.name.toLowerCase());
    }
  });
});

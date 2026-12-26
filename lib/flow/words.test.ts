import { describe, expect, it } from "vitest";
import { ACTIVITIES } from "../activities";
import type { Place } from "./types";
import { hints, hoursText, ideaInText, stopNames, timesText } from "./words";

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

  it("tells two days with the same name apart", () => {
    expect(timesText(["2027-01-02/evening", "2027-01-09/evening"])).toBe(
      "Saturday evening (Jan 2) and Saturday evening (Jan 9)",
    );
    expect(timesText(["2027-01-02/afternoon", "2027-01-02/evening", "2027-01-09/evening"])).toBe(
      "Saturday afternoon and evening (Jan 2), and Saturday evening (Jan 9)",
    );
  });

  it("only starts a sentence with a capital", () => {
    expect(stopNames([{ id: "ramen" }, { id: "mini-golf" }, { id: "ice-cream" }])).toBe("Ramen, mini golf and ice cream");
    expect(ideaInText("korean-bbq")).toBe("Korean BBQ");
  });

  it("says until when a place is open, and what's wrong when it isn't", () => {
    const at = (start: number, end: number, open?: Place["open"]) =>
      hoursText({ place: { open } as Place, start, end })?.text ?? null;
    const lunch = [{ start: 11 * 60, end: 15 * 60 }];
    const both = [...lunch, { start: 17 * 60, end: 22 * 60 }];
    expect(at(720, 780, both)).toBe("Open until 3:00 PM");
    // Ten minutes short is close enough.
    expect(at(850, 910, both)).toBe("Open until 3:00 PM");
    expect(at(850, 940, both)).toBe("Closes at 3:00 PM");
    expect(at(930, 990, both)).toBe("Doesn't open until 5:00 PM");
    expect(at(930, 990, lunch)).toBe("Closed by then");
    expect(at(930, 990, [{ start: -1440, end: 2880 }])).toBeNull();
    expect(at(930, 990)).toBeNull();
  });

  it("says what to wear to a surprise, and never names a place or an idea", () => {
    for (const activity of ACTIVITIES) {
      const said = hints({ stops: [{ id: activity.id }] } as Parameters<typeof hints>[0], true);
      expect(said[0], activity.id).toMatch(/^Wear /);
      expect(said.join(" ").toLowerCase()).not.toContain(activity.name.toLowerCase());
    }
  });
});

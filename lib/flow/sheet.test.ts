import { describe, expect, it } from "vitest";
import { ACTIVITIES } from "../activities";
import { ideasFor, ideasIn, searchIdeas, tabsFor } from "./sheet";

const names = (ideas: { id: string }[]) => ideas.map((idea) => idea.id);

describe("the sticker sheet", () => {
  it("only has ideas that could happen at one of the times", () => {
    const morning = names(ideasFor(["2027-04-10/morning"]));
    expect(morning).toContain("coffee");
    expect(morning).not.toContain("stargazing");
    expect(names(ideasFor(["2027-04-10/morning", "2027-04-10/night"]))).toContain("stargazing");
    expect(ideasFor([])).toEqual([]);
  });

  it("goes by the sun", () => {
    const on = (...times: Parameters<typeof ideasFor>[0]) => names(ideasFor(times));
    const january = on("2027-01-09/evening");
    for (const id of ["picnic", "tennis", "sunset", "sunrise"]) expect(january, id).not.toContain(id);
    expect(on("2027-01-09/afternoon")).toContain("sunset");
    const june = on("2027-06-19/evening");
    for (const id of ["picnic", "tennis", "sunset"]) expect(june, id).toContain(id);
    expect(june).not.toContain("bonfire");
    expect(january).toContain("bonfire");
    expect(on("2027-01-09/morning")).toContain("sunrise");
  });

  it("has plenty for any one time, all year", () => {
    for (let month = 1; month <= 12; month += 1) {
      for (const part of ["morning", "afternoon", "evening", "night"] as const) {
        const time = `2027-${String(month).padStart(2, "0")}-12/${part}` as const;
        const ideas = ideasFor([time]);
        expect(ideas.length, time).toBeGreaterThanOrEqual(40);
        expect(ideasIn(ideas, "mix").length, time).toBeGreaterThanOrEqual(7);
      }
    }
  });

  it("starts with what's in season", () => {
    const december = ideasIn(ideasFor(["2026-12-19/evening", "2026-12-20/afternoon"]), "mix");
    expect(december.slice(0, 3).every((idea) => idea.season?.includes("christmas"))).toBe(true);
    const april = ideasIn(ideasFor(["2027-04-10/evening"]), "mix");
    expect(april.some((idea) => idea.season?.includes("christmas"))).toBe(false);
  });

  it("opens with a mix that has no doubles and nothing at home", () => {
    for (const date of ["2026-12-20", "2027-02-10", "2027-07-04", "2027-10-30", "2027-11-24"]) {
      const times = (["morning", "afternoon", "evening", "night"] as const).map((part) => `${date}/${part}` as const);
      expect(ideasIn(ideasFor(times), "mix").some((idea) => idea.group === "home")).toBe(false);
    }
    const mix = ideasIn(ACTIVITIES, "mix");
    expect(new Set(names(mix)).size).toBe(mix.length);
    expect(mix.length).toBeGreaterThanOrEqual(20);
  });

  it("puts every idea under exactly one tab besides the mix", () => {
    const tabs = tabsFor(ACTIVITIES).filter((tab) => tab.id !== "mix");
    expect(tabs.flatMap((tab) => names(ideasIn(ACTIVITIES, tab.id))).sort()).toEqual(names([...ACTIVITIES]).sort());
  });

  it("finds ideas by any of their words", () => {
    expect(names(searchIdeas(ACTIVITIES, "taco"))).toContain("taco-truck");
    expect(names(searchIdeas(ACTIVITIES, "GOLF mini"))).toEqual(["mini-golf"]);
    expect(searchIdeas(ACTIVITIES, "tea")[0].id).toBe("tea");
    expect(searchIdeas(ACTIVITIES, "  ")).toEqual([]);
  });
});

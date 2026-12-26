import { describe, expect, it } from "vitest";
import { DEFAULT_NIGHT, IDEA_IDS, planNight, readDateType } from "./island-ideas";

describe("planNight", () => {
  it("fills a short list up to three stops", () => {
    expect(planNight([])).toEqual(DEFAULT_NIGHT);
    expect(planNight(["music"])).toHaveLength(3);
    expect(planNight(["music"])).toContain("music");
  });

  it("runs from early to late and never repeats a stop", () => {
    expect(planNight(["stars", "picnic", "tacos"])).toEqual(["picnic", "tacos", "stars"]);
    const night = planNight(IDEA_IDS);
    expect(new Set(night).size).toBe(3);
    expect(night[0]).toBe("picnic");
    expect(night[2]).toBe("stars");
  });
});

describe("readDateType", () => {
  it("has something to say for every possible set of swipes", () => {
    const titles = new Set<string>();
    for (let mask = 0; mask < 2 ** IDEA_IDS.length; mask += 1) {
      const type = readDateType(IDEA_IDS.filter((_, i) => mask & (1 << i)));
      expect(type.title).toBeTruthy();
      expect(type.body).toBeTruthy();
      titles.add(type.title);
    }
    expect(titles.size).toBe(6);
  });
});

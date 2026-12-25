import { describe, expect, it } from "vitest";
import { DEFAULT_NIGHT, IDEA_IDS, planNight, readDateType } from "./landing-ideas";
import { IDEA_LIMIT, NOTE_LIMIT, joinIdeas, parseWish } from "./wishes";

const id = "3f2b8c1e-5a4d-4e6f-9a7b-1c2d3e4f5a6b";
const wish = { id, loved: ["tacos"], passed: ["books"], bestPart: "laughed", gift: "locket", note: null };

describe("parseWish", () => {
  it("keeps a full wish as sent", () => {
    expect(parseWish(wish)).toEqual(wish);
  });

  it("accepts one that is only partly filled in", () => {
    expect(parseWish({ id, loved: ["stars"], passed: [] })).toEqual({
      id, loved: ["stars"], passed: [], bestPart: null, gift: null, note: null,
    });
  });

  it("tidies the note", () => {
    expect(parseWish({ ...wish, note: "  roller\n\n skating\u0000 " })?.note).toBe("roller skating");
  });

  it.each([
    ["nothing", null],
    ["a made-up id", { ...wish, id: "1" }],
    ["an unknown idea", { ...wish, loved: ["skydiving"] }],
    ["the same idea twice", { ...wish, loved: ["tacos", "tacos"] }],
    ["an idea both loved and passed", { ...wish, passed: ["tacos"] }],
    ["an unknown best part", { ...wish, bestPart: "wifi" }],
    ["an unknown gift", { ...wish, gift: "car" }],
    ["a note that isn't text", { ...wish, note: { a: 1 } }],
    ["a note that is too long", { ...wish, note: "x".repeat(NOTE_LIMIT + 1) }],
    ["an empty wish", { id, loved: [], passed: [] }],
  ])("turns away %s", (_, input) => {
    expect(parseWish(input)).toBeNull();
  });
});

describe("joinIdeas", () => {
  it("keeps every idea of a visit, in order", () => {
    expect(joinIdeas([])).toBe("");
    expect(joinIdeas(["Roller skating"])).toBe("Roller skating");
    expect(joinIdeas(["Roller skating", "A night market"])).toBe("Roller skating / A night market");
  });

  it("never grows into a note the server turns away", () => {
    const long = Array.from({ length: 9 }, (_, i) => String(i).repeat(IDEA_LIMIT));
    const note = joinIdeas(long);
    expect(note.endsWith(long[8])).toBe(true);
    expect(parseWish({ ...wish, note })?.note).toBe(note);
  });
});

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

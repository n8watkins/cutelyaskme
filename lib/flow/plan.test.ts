import { describe, expect, it } from "vitest";
import { getActivity } from "../activities";
import { AREAS } from "../areas";
import { haversineMiles } from "../geo";
import type { OpenSlot } from "../hours";
import type { Venue } from "../venues";
import { choosePlaces, isInReach, middleOf, tooFarApart, tripTo } from "./places";
import {
  applyChoice,
  canStartAt,
  costUpTo,
  draftPlans,
  dropStop,
  finishPlans,
  startPlanAt,
  swapPlace,
  toChoice,
  type Draft,
  type PlanInput,
} from "./plan";
import { skyOver } from "./sky";
import type { Plan, TimeKey } from "./types";

const area = (label: string) => AREAS.find((entry) => entry.label === label)!;
const SILVER_LAKE = area("Silver Lake");
const SANTA_MONICA = area("Santa Monica");

const SAT_AFTERNOON: TimeKey = "2027-01-02/afternoon";
const SAT_EVENING: TimeKey = "2027-01-02/evening";
const SUN_AFTERNOON: TimeKey = "2027-01-03/afternoon";

type Change = {
  asker?: Partial<PlanInput["asker"]>;
  asked?: Partial<PlanInput["asked"]>;
  offered?: TimeKey[];
};

function input({ asker, asked, offered = [SAT_AFTERNOON, SAT_EVENING, SUN_AFTERNOON] }: Change = {}): PlanInput {
  return {
    today: "2026-12-29",
    timeZone: "America/Los_Angeles",
    asker: { picks: ["taco-truck", "arcade"], times: offered, area: SILVER_LAKE, reach: 30, ...asker },
    asked: {
      picks: ["mini-golf", "taco-truck", "ice-cream"],
      times: offered,
      area: SANTA_MONICA,
      reach: 30,
      needs: [],
      note: "",
      ...asked,
    },
  };
}

/** Six made-up places for everything the draft asks for, scattered around the middle. */
function pretendToSearch(draft: Draft, except: string[] = []): Record<string, Venue[]> {
  return Object.fromEntries(
    draft.searches
      .filter((search) => !except.includes(search.id))
      .map((search, s) => [
        search.id,
        Array.from({ length: 6 }, (_, i) => ({
          id: `${search.id}-${i}`,
          name: `${search.id} ${i}`,
          address: "1 Main St, Culver City, CA 90230, USA",
          rating: 4 + ((s * 6 + i * 3) % 10) / 10,
          priceLevel: 2 as const,
          lat: search.near.lat + Math.sin(i * 2 + s) * 0.03,
          lng: search.near.lng + Math.cos(i * 2 + s) * 0.03,
        })),
      ]),
  );
}

function plansFor(given: PlanInput, except?: string[]) {
  const draft = draftPlans(given);
  return { draft, ...finishPlans(draft, pretendToSearch(draft, except)) };
}

const ids = (plan: Plan) => plan.stops.map((stop) => stop.id);

describe("making plans", () => {
  it("offers three different dates, built on what they both picked", () => {
    const { plans } = plansFor(input());
    expect(plans).toHaveLength(3);
    expect(plans[0].label).toBe("Best match");
    expect(ids(plans[0])).toContain("taco-truck");
    expect(plans[0].why[0]).toEqual({ kind: "both", ids: ["taco-truck"] });
    expect(new Set(plans.map((plan) => plan.label)).size).toBe(3);
    expect(new Set(plans.map((plan) => `${plan.time} ${ids(plan).sort()}`)).size).toBe(3);
  });

  it("puts something in it for each of them when nothing matches", () => {
    const { plans } = plansFor(input({ asker: { picks: ["bowling"] }, asked: { picks: ["ramen"] } }));
    expect(ids(plans[0]).sort()).toEqual(["bowling", "ramen"]);
    expect(plans[0].why[0]).toEqual({ kind: "each", asker: "bowling", asked: "ramen" });
  });

  it("only uses times both of them can do", () => {
    const { plans } = plansFor(input({ asked: { times: [SUN_AFTERNOON, "2027-01-09/evening"] } }));
    expect(plans.length).toBeGreaterThan(0);
    for (const plan of plans) expect(plan.time).toBe(SUN_AFTERNOON);
  });

  it("makes nothing when no time works for both, instead of guessing", () => {
    const { plans, draft } = plansFor(input({ asked: { times: ["2027-01-09/evening"] } }));
    expect(plans).toEqual([]);
    expect(draft.searches).toEqual([]);
  });

  it("starts each stop after the last one ends and the trip there", () => {
    for (const plan of plansFor(input()).plans) {
      expect(plan.start).toBe(plan.stops[0].start);
      expect(plan.end).toBe(plan.stops.at(-1)!.end);
      plan.stops.slice(1).forEach((stop, index) => {
        expect(stop.start).toBeGreaterThanOrEqual(plan.stops[index].end + (stop.hop?.minutes ?? 0));
      });
    }
  });

  it("never looks up more than six things, however much they picked", () => {
    const { draft } = plansFor(
      input({
        asker: { picks: ["museum", "sushi", "karaoke", "coffee", "bowling"] },
        asked: { picks: ["mini-golf", "ramen", "bookstore", "ice-cream", "beach"] },
      }),
    );
    expect(draft.searches.length).toBeLessThanOrEqual(6);
  });

  it("says which picks didn't fit, and why", () => {
    const { leftOut } = plansFor(
      input({
        offered: [SAT_EVENING],
        asker: { picks: ["bowling", "fancy-dinner", "bakery", "pumpkin-patch"] },
        asked: { picks: ["taco-truck"], needs: ["quiet", "cheap"] },
      }),
    );
    expect(leftOut).toContainEqual({ id: "bowling", why: "needs" });
    expect(leftOut).toContainEqual({ id: "fancy-dinner", why: "needs" });
    expect(leftOut).toContainEqual({ id: "bakery", why: "time" });
    expect(leftOut).toContainEqual({ id: "pumpkin-patch", why: "season" });
  });

  it("drops a stop it found no place for, and says so", () => {
    const { plans, leftOut } = plansFor(input(), ["mini-golf"]);
    expect(plans.length).toBeGreaterThan(0);
    for (const plan of plans) expect(ids(plan)).not.toContain("mini-golf");
    expect(leftOut).toContainEqual({ id: "mini-golf", why: "place" });
  });

  it("tells a search that failed, or has to wait, from one that found nothing", () => {
    const draft = draftPlans(input());
    for (const why of ["failed", "limit"] as const) {
      const { leftOut } = finishPlans(draft, pretendToSearch(draft, ["mini-golf"]), { "mini-golf": why });
      expect(leftOut).toContainEqual({ id: "mini-golf", why });
    }
  });
});

describe("opening hours", () => {
  /** Open on every day at the same times. */
  const daily = (start: string, end: string): OpenSlot[] =>
    Array.from({ length: 7 }, (_, day) => ({ day, start, end, is_overnight: end <= start }));

  /** What a search finds, with opening hours for some of it. */
  function withHours(hours: (place: Venue, index: number) => OpenSlot[] | undefined, given = input()) {
    const draft = draftPlans(given);
    const found = Object.entries(pretendToSearch(draft)).map(([id, places]) => [
      id,
      places.map((place, index) => ({ ...place, hours: hours(place, index) })),
    ]);
    return { draft, ...finishPlans(draft, Object.fromEntries(found)) };
  }

  it("never sends them somewhere that's closed, and never offers it either", () => {
    // Half of the places only open for breakfast.
    const { plans } = withHours((_, index) => (index % 2 ? daily("0700", "0900") : daily("1100", "0200")));
    expect(plans).toHaveLength(3);
    for (const stop of plans.flatMap((plan) => plan.stops)) {
      for (const place of [stop.place!, ...stop.others]) expect(place.id).toMatch(/-[024]$/);
    }
  });

  it("drops a stop when all of its places are closed, and says so", () => {
    const { plans, leftOut } = withHours((place) => (place.id.startsWith("mini-golf") ? daily("0700", "0900") : undefined));
    expect(plans.length).toBeGreaterThan(0);
    for (const plan of plans) expect(ids(plan)).not.toContain("mini-golf");
    expect(leftOut).toContainEqual({ id: "mini-golf", why: "closed" });
  });

  it("knows a day off", () => {
    // Closed on Saturdays, so what is left of the weekend is Sunday.
    const { plans } = withHours(() => daily("0800", "2300").filter((slot) => slot.day !== 5));
    expect(plans.length).toBeGreaterThan(0);
    for (const plan of plans) expect(plan.time).toBe(SUN_AFTERNOON);
  });

  it("keeps only the plan's own day, and trusts a place whose hours nobody knows", () => {
    const { plans } = withHours((_, index) => (index % 2 ? undefined : daily("1100", "0200")));
    const places = plans.flatMap((plan) => plan.stops.flatMap((stop) => [stop.place!, ...stop.others]));
    expect(places.some((place) => !place.open)).toBe(true);
    for (const place of places) {
      expect(place).not.toHaveProperty("hours");
      if (place.open) expect(place.open).toContainEqual({ start: 660, end: 1560 });
    }
  });
});

describe("when the places are far apart", () => {
  /** Mini golf is an hour away from everything else they like. */
  function farApart(given: PlanInput) {
    const draft = draftPlans(given);
    const found = pretendToSearch(draft);
    found["mini-golf"] = found["mini-golf"].map((place) => ({ ...place, lat: place.lat + 0.45 }));
    return { draft, ...finishPlans(draft, found) };
  }
  const given = input({
    asker: { picks: ["mini-golf", "arcade"] },
    asked: { picks: ["mini-golf", "taco-truck", "ice-cream"] },
  });

  it("doesn't drive them all over town", () => {
    for (const plan of farApart(given).plans) {
      for (const stop of plan.stops) expect(stop.hop?.minutes ?? 0).toBeLessThanOrEqual(30);
    }
  });

  it("puts a whole date before one that lost its other stops", () => {
    const { draft, plans } = farApart(given);
    expect(draft.ideas[0].stops.some((stop) => stop.activity.id === "mini-golf")).toBe(true);
    expect(plans[0].label).toBe("Best match");
    expect(plans[0].stops.length).toBeGreaterThan(1);
    const alone = plans.filter((plan) => plan.stops.length === 1);
    expect(plans.slice(plans.length - alone.length)).toEqual(alone);
    expect(new Set(alone.map((plan) => plan.stops[0].id)).size).toBe(alone.length);
  });
});

describe("what someone needs", () => {
  it("rules out the asker's ideas, never what they picked themselves", () => {
    const { plans } = plansFor(
      input({ asker: { picks: ["bowling", "bookstore"] }, asked: { picks: ["karaoke", "ramen"], needs: ["quiet"] } }),
    );
    const used = new Set(plans.flatMap(ids));
    expect(used.has("bowling")).toBe(false);
    expect(used.has("karaoke")).toBe(true);
  });

  it("goes into the search for food", () => {
    const { draft, plans } = plansFor(
      input({ asker: { picks: ["ramen"] }, asked: { picks: ["ramen", "arcade"], needs: ["vegetarian"] } }),
    );
    expect(draft.searches.find((search) => search.id === "ramen")?.words).toBe("vegetarian ramen restaurant");
    expect(draft.searches.find((search) => search.id === "arcade")?.words).toBe("arcade");
    expect(plans[0].why).toContainEqual({ kind: "needs", needs: ["vegetarian"] });
  });

  it("only plans an evening in when they both want one", () => {
    const oneSided = plansFor(input({ asker: { picks: ["movie-in"] }, asked: { picks: ["ramen"] } }));
    expect(oneSided.plans.flatMap(ids)).not.toContain("movie-in");
    const both = plansFor(input({ asker: { picks: ["movie-in", "ramen"] }, asked: { picks: ["movie-in", "ramen"] } }));
    expect(ids(both.plans[0])).toEqual(["ramen", "movie-in"]);
  });
});

describe("the sky", () => {
  it("knows when the sun sets on the plan's own clock", () => {
    const winter = skyOver("2027-01-02", SANTA_MONICA, "America/Los_Angeles")!;
    // 4:55 PM, give or take a few minutes.
    expect(winter.sunset).toBeGreaterThan(16 * 60 + 45);
    expect(winter.sunset).toBeLessThan(17 * 60 + 5);
    expect(winter.dark).toBeGreaterThan(winter.sunset);
    const summer = skyOver("2027-06-21", SANTA_MONICA, "America/Los_Angeles")!;
    expect(summer.sunset).toBeGreaterThan(20 * 60);
  });

  it("gets them to the view before the sun goes down", () => {
    const { plans } = plansFor(
      input({ offered: [SAT_AFTERNOON], asker: { picks: ["sunset"] }, asked: { picks: ["sunset", "bookstore"] } }),
    );
    const sky = skyOver("2027-01-02", SANTA_MONICA, "America/Los_Angeles")!;
    const stop = plans[0].stops.find((entry) => entry.id === "sunset")!;
    expect(stop.start).toBeLessThan(sky.sunset);
    expect(stop.end).toBeGreaterThan(sky.sunset);
    expect(plans[0].why.some((reason) => reason.kind === "sunset")).toBe(true);
  });

  it("gets them there before the sun comes up", () => {
    const { plans } = plansFor(
      input({ offered: ["2027-01-02/morning"], asker: { picks: ["sunrise"] }, asked: { picks: ["sunrise", "coffee"] } }),
    );
    const sky = skyOver("2027-01-02", SANTA_MONICA, "America/Los_Angeles")!;
    const stop = plans[0].stops.find((entry) => entry.id === "sunrise")!;
    expect(stop.start).toBeLessThanOrEqual(sky.sunrise - 10);
    expect(stop.end).toBeGreaterThan(sky.sunrise);
  });

  it("doesn't promise a sunset to people who are only free after it", () => {
    const { plans, leftOut } = plansFor(
      input({ offered: [SAT_EVENING], asker: { picks: ["sunset"] }, asked: { picks: ["sunset", "ramen"] } }),
    );
    expect(plans.flatMap(ids)).not.toContain("sunset");
    expect(leftOut).toContainEqual({ id: "sunset", why: "dark" });
  });

  it("says when it's too dark for an idea, or still too light", () => {
    const why = (time: TimeKey, id: string) =>
      plansFor(input({ offered: [time], asker: { picks: ["ramen"] }, asked: { picks: ["ramen", id] } })).leftOut.find(
        (left) => left.id === id,
      )?.why;
    expect(why(SAT_EVENING, "picnic")).toBe("dark");
    expect(why("2027-06-19/evening", "picnic")).toBeUndefined();
    expect(why("2027-06-19/evening", "outdoor-movie")).toBe("light");
    // After dinner it's dark enough.
    expect(why("2027-06-19/evening", "bonfire")).toBeUndefined();
    expect(why(SAT_EVENING, "farmers-market")).toBe("dark");
    expect(why(SAT_EVENING, "brunch")).toBe("time");
    expect(why("2027-06-19/evening", "christmas-lights")).toBe("season");
  });

  it("only has them up for the sunrise on a morning", () => {
    const picks = ["sunrise", "ramen"];
    const { plans, leftOut } = plansFor(input({ offered: [SAT_EVENING], asker: { picks }, asked: { picks } }));
    expect(plans.length).toBeGreaterThan(0);
    for (const plan of plans) expect(plan.start).toBeGreaterThanOrEqual(17 * 60);
    expect(leftOut).toContainEqual({ id: "sunrise", why: "time" });
  });
});

describe("somewhere in between", () => {
  it("exists for everyone around Los Angeles, and for nobody in two different cities", () => {
    for (const mine of AREAS) for (const theirs of AREAS) expect(tooFarApart(mine, theirs), `${mine.label}, ${theirs.label}`).toBe(false);
    for (const [city, lat, lng] of [["San Diego", 32.72, -117.16], ["San Francisco", 37.77, -122.42], ["New York", 40.71, -74.01]] as const) {
      expect(tooFarApart(SILVER_LAKE, { lat, lng }), city).toBe(true);
    }
  });

  it("looks halfway when they'd both go as far", () => {
    const middle = middleOf({ area: SILVER_LAKE, reach: 30 }, { area: SANTA_MONICA, reach: 30 });
    expect(haversineMiles(middle, SILVER_LAKE)).toBeCloseTo(haversineMiles(middle, SANTA_MONICA), 1);
  });

  it("has dinner before the things people do late", () => {
    const { plans } = plansFor(
      input({ asker: { picks: ["karaoke"] }, asked: { picks: ["karaoke", "ramen"] }, offered: [SAT_EVENING] }),
    );
    expect(plans[0].stops.map((stop) => stop.id).slice(0, 2)).toEqual(["ramen", "karaoke"]);
  });

  it("says where it is the way people there would", () => {
    const around = (lat: number, lng: number, address: string) => {
      const given = input();
      const draft = draftPlans(given);
      const everywhere = Object.fromEntries(
        draft.searches.map(({ id }) => [id, [{ id, name: id, address, lat, lng, rating: 5 } as Venue]]),
      );
      return finishPlans(draft, everywhere).plans[0]?.near;
    };
    // Nearer to the middle of Palms than to the middle of its own town.
    expect(around(34.0241, -118.3945, "9900 Culver Blvd, Culver City, CA 90232, USA")).toBe("Culver City");
    // Nobody says "around Los Angeles" about one neighborhood of it.
    expect(around(34.0869, -118.2702, "1 Sunset Blvd, Los Angeles, CA 90026, USA")).toBe("Silver Lake");
  });

  it("looks nearer to whoever wants to travel less", () => {
    const middle = middleOf({ area: SILVER_LAKE, reach: 60 }, { area: SANTA_MONICA, reach: 15 });
    expect(haversineMiles(middle, SANTA_MONICA) * 3).toBeLessThan(haversineMiles(middle, SILVER_LAKE));
  });

  it("can be off to one side, as long as neither of them has to go further than they said", () => {
    const littleTokyo = { lat: 34.05, lng: -118.24 };
    const pasadena = { area: area("Pasadena"), reach: 30 } as const;
    const silverLake = { area: SILVER_LAKE, reach: 30 } as const;
    expect(tripTo(littleTokyo, pasadena, silverLake)).toEqual({ asker: 30, asked: 15 });
    expect(isInReach(littleTokyo, pasadena, silverLake)).toBe(true);
    expect(isInReach(littleTokyo, { ...pasadena, reach: 15 }, silverLake)).toBe(false);
  });

  it("reaches further when the asker would go further", () => {
    const golf = { lat: 34.11, lng: -118.17 };
    const culverCity = area("Culver City");
    const silverLake = { area: SILVER_LAKE, reach: 30 } as const;
    expect(isInReach(golf, { area: culverCity, reach: 30 }, silverLake)).toBe(false);
    expect(isInReach(golf, { area: culverCity, reach: 45 }, silverLake)).toBe(true);
  });

  it("is still the middle when they live further apart than they'd both go", () => {
    const sides = [{ area: area("Long Beach"), reach: 15 }, { area: area("Pasadena"), reach: 15 }] as const;
    expect(isInReach(middleOf(...sides), ...sides)).toBe(true);
    expect(isInReach(area("Malibu"), ...sides)).toBe(false);
  });

  it("prefers a fair place over a slightly better one next to only one of them", () => {
    const place = (id: string, lat: number, lng: number, rating: number): Venue => ({
      id,
      name: id,
      address: "",
      rating,
      priceLevel: 2,
      lat,
      lng,
    });
    const middle = middleOf({ area: SILVER_LAKE, reach: 30 }, { area: SANTA_MONICA, reach: 30 });
    const [chosen] = choosePlaces(
      [[place("next to one", SILVER_LAKE.lat, SILVER_LAKE.lng, 4.8), place("fair", middle.lat, middle.lng, 4.5)]],
      { area: SILVER_LAKE, reach: 30 },
      { area: SANTA_MONICA, reach: 30 },
    );
    expect(chosen?.id).toBe("fair");
  });

  it("believes 900 people over three", () => {
    const place = (id: string, rating: number, reviews: number): Venue => ({
      id,
      name: id,
      address: "",
      rating,
      reviews,
      priceLevel: 2,
      lat: SILVER_LAKE.lat,
      lng: SILVER_LAKE.lng,
    });
    const both = { area: SILVER_LAKE, reach: 30 } as const;
    const [chosen] = choosePlaces([[place("perfect", 5, 3), place("loved", 4.6, 900)]], both, both);
    expect(chosen?.id).toBe("loved");
  });

  it("tells each of them how long it takes, and admits when it's too far", () => {
    const { plans } = plansFor(input({ asked: { reach: 15 }, asker: { reach: 15 } }));
    const [plan] = plans;
    const first = plan.stops[0].place!;
    expect(plan.trip).toEqual(tripTo(first, { area: SILVER_LAKE, reach: 15 }, { area: SANTA_MONICA, reach: 15 }));
    expect(plan.trip!.asked % 5).toBe(0);
    expect(plan.why.some((reason) => reason.kind === "far")).toBe(true);
  });
});

describe("changing a plan", () => {
  const given = input();
  const [plan] = plansFor(given).plans;

  it("moves every stop when the start moves", () => {
    const later = startPlanAt(plan, plan.start + 30, given);
    expect(later.stops.map((stop) => stop.start)).toEqual(plan.stops.map((stop) => stop.start + 30));
    expect(later.id).toBe(plan.id);
    expect(later.label).toBe(plan.label);
    expect(canStartAt(plan, plan.start + 30)).toBe(true);
    expect(canStartAt(plan, 23 * 60)).toBe(false);
  });

  it("swaps a place and keeps the old one on offer", () => {
    const [stop] = plan.stops;
    const swapped = swapPlace(plan, 0, stop.others[0].id, given);
    expect(swapped.stops[0].place?.id).toBe(stop.others[0].id);
    expect(swapped.stops[0].others[0].id).toBe(stop.place!.id);
    expect(swapped.trip).toEqual(stop.others[0].away);
    expect(swapPlace(plan, 0, "not one of them", given)).toBe(plan);
  });

  it("can drop a stop, but not the last one", () => {
    const shorter = dropStop(plan, 1, given);
    expect(shorter.stops).toHaveLength(plan.stops.length - 1);
    expect(shorter.end).toBeLessThan(plan.end);
    let one = plan;
    while (one.stops.length > 1) one = dropStop(one, 0, given);
    expect(dropStop(one, 0, given)).toBe(one);
  });

  it("comes back from the browser the way it was changed there", () => {
    const { plans } = plansFor(given);
    const changed = startPlanAt(swapPlace(dropStop(plans[0], 1, given), 0, plans[0].stops[0].others[1].id, given), plans[0].start + 15, given);
    expect(applyChoice(plans, toChoice(changed), given)).toEqual(changed);
    expect(applyChoice(plans, toChoice(plans[1]), given)).toEqual(plans[1]);
  });

  it("comes back the same whatever they do to it, and in whatever order", () => {
    let seed = 7;
    const pick = (below: number) => (seed = (seed * 48271) % 2147483647) % below;
    for (const original of plansFor(given).plans) {
      for (let round = 0; round < 40; round += 1) {
        let changed = original;
        for (let step = 0; step < 6; step += 1) {
          const at = pick(changed.stops.length);
          const { others } = changed.stops[at];
          const start = changed.start + (pick(2) ? 15 : -15);
          const what = pick(5);
          if (what === 0) changed = dropStop(changed, at, given);
          else if (what < 3 && others.length > 0) changed = swapPlace(changed, at, others[pick(others.length)].id, given);
          else if (canStartAt(changed, start)) changed = startPlanAt(changed, start, given);
        }
        const again = applyChoice([original], toChoice(changed), given);
        expect(again && toChoice(again)).toEqual(toChoice(changed));
        expect(again?.end).toBe(changed.end);
      }
    }
  });

  it("refuses a change that was never on offer", () => {
    const { plans } = plansFor(given);
    const choice = toChoice(plans[0]);
    const [first, ...rest] = choice.stops;
    expect(applyChoice(plans, { ...choice, id: "plan-9" }, given)).toBeNull();
    expect(applyChoice(plans, { ...choice, start: 3 * 60 }, given)).toBeNull();
    expect(applyChoice(plans, { ...choice, start: choice.start + 7 }, given)).toBeNull();
    expect(applyChoice(plans, { ...choice, stops: [] }, given)).toBeNull();
    expect(applyChoice(plans, { ...choice, stops: [{ ...first, place: "somewhere else" }, ...rest] }, given)).toBeNull();
    expect(applyChoice(plans, { ...choice, stops: [{ id: "karaoke", place: null }, ...rest] }, given)).toBeNull();
    expect(applyChoice(plans, { ...choice, stops: [...choice.stops, first] }, given)).toBeNull();
  });

  it("adds up the most it might cost each of them", () => {
    const stops = ["sunset", "taco-truck", "museum"].map((id) => ({ ...plan.stops[0], id }));
    expect(costUpTo({ stops })).toBe(40);
    expect(costUpTo({ stops: [{ ...plan.stops[0], id: "fancy-dinner" }] })).toBeNull();
    expect(getActivity("fancy-dinner")?.cost).toBe(3);
    // A coffee isn't a meal.
    expect(costUpTo({ stops: [{ ...plan.stops[0], id: "coffee" }] })).toBe(10);
  });
});

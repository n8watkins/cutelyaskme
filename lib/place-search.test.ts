import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Looking up everything a draft asks for. The two old routes have their own
// tests (places-route.test.ts, natural-places-route.test.ts).

const state = vi.hoisted(() => ({
  cache: new Map<string, unknown>(),
  claims: new Set<string>(),
  /** How many calls a service has for the day. No limit if it isn't in here. */
  budget: {} as Record<string, number>,
  reserved: [] as string[][],
  returned: [] as string[][],
}));

vi.mock("@/lib/place-cache", () => ({
  cacheGet: async (key: string) => state.cache.get(key),
  cacheSet: async (key: string, value: unknown) => {
    state.cache.set(key, value);
  },
  cacheClaim: async (key: string) => !state.claims.has(key) && Boolean(state.claims.add(key)),
  cacheRelease: async (key: string) => {
    state.claims.delete(key);
  },
}));
vi.mock("@/lib/api-budget", () => ({
  reserveTrackedApiCall: async (service: string, userId: string) => {
    state.reserved.push([service, userId]);
    const count = (calls: string[][]) => calls.filter(([name]) => name === service).length;
    return count(state.reserved) - count(state.returned) <= (state.budget[service] ?? Infinity);
  },
  returnTrackedApiCall: async (...call: string[]) => {
    state.returned.push(call);
  },
}));
vi.mock("@/lib/api-usage", () => ({ trackApiUsage: async () => undefined }));

import { AREAS } from "./areas";
import { draftPlans, finishPlans, type Search } from "./flow/plan";
import type { Reach } from "./flow/types";
import { lookUp } from "./place-search";

const GOOGLE = "https://places.googleapis.com/v1/places:searchText";
const MAP = "https://overpass-api.de/api/interpreter";
const MIRROR = "https://overpass.kumi.systems/api/interpreter";

const MIDDLE = { lat: 34.0553, lng: -118.3449 };
/** Two people who live in the same place, and how many minutes each of them would go. */
const neighbors = (asker: Reach, asked: Reach): Search["sides"] => {
  const area = { label: "Mid-Wilshire", ...MIDDLE };
  return [{ area, reach: asker }, { area, reach: asked }];
};
const google = (id: string, query = id): Search => ({
  id,
  find: { by: "google", query },
  words: query,
  near: MIDDLE,
  miles: 4,
  sides: neighbors(15, 15),
});
const onMap = (id: string, kind: "park" | "viewpoint" | "stargazing" = "park"): Search => ({
  id,
  find: { by: "map", kind },
  words: kind,
  near: MIDDLE,
  miles: 4,
  sides: neighbors(15, 15),
});
/** A mile is about 0.0145 of a degree. */
const milesNorth = (miles: number) => ({ lat: MIDDLE.lat + miles * 0.01447, lng: MIDDLE.lng });

/** A place from Google, a little way from the middle. */
const place = (id: string, more: object = {}) => ({
  id,
  displayName: { text: id },
  formattedAddress: "1 Main St",
  rating: 4.5,
  location: { latitude: MIDDLE.lat + 0.01, longitude: MIDDLE.lng },
  ...more,
});

type Answer = (words: string, init: RequestInit) => Response | Promise<Response>;

/** Stands in for all three servers. `words` is what was asked, in plain text. */
function mockServers(answers: { google?: Answer; map?: Answer; mirror?: Answer }) {
  const asked: { server: string; words: string; init: RequestInit }[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const words =
      url === GOOGLE
        ? JSON.parse(init.body as string).textQuery
        : new URLSearchParams(init.body as string).get("data")!;
    asked.push({ server: url, words, init });
    const answer = { [GOOGLE]: answers.google, [MAP]: answers.map, [MIRROR]: answers.mirror }[url];
    if (!answer) throw new TypeError("fetch failed");
    return answer(words, init);
  });
  return asked;
}

const oneOf = (words: string) => Response.json({ places: [place(`${words} place`)] });
const onePark = () =>
  Response.json({ elements: [{ type: "node", id: 7, lat: MIDDLE.lat, lon: MIDDLE.lng, tags: { name: "Elm Park" } }] });
const down = () => Response.json({}, { status: 503 });

/** A clock the test winds itself. Requests give up by it as well. */
function fakeClock() {
  vi.useFakeTimers();
  vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
    const limit = new AbortController();
    setTimeout(() => limit.abort(new DOMException("Too slow", "TimeoutError")), ms);
    return limit.signal;
  });
}

/** Answers after so many seconds, unless we gave up before that. */
const after =
  (seconds: number, answer: Answer): Answer =>
  (words, init) =>
    new Promise((done, giveUp) => {
      setTimeout(() => done(answer(words, init)), seconds * 1000);
      init.signal!.addEventListener("abort", () => giveUp(init.signal!.reason));
    });

/** Looks things up on the fake clock, and says how many seconds that took. */
async function timed(searches: Search[]) {
  const start = Date.now();
  const looking = lookUp(searches, "sender-1").then((found) => ({ ...found, seconds: (Date.now() - start) / 1000 }));
  await vi.advanceTimersByTimeAsync(60_000);
  return looking;
}

describe.sequential("looking up places for a draft", () => {
  let warned: string[];

  beforeEach(() => {
    state.cache.clear();
    state.claims.clear();
    state.budget = {};
    state.reserved = [];
    state.returned = [];
    process.env.GOOGLE_PLACES_API_KEY = "test-key";
    warned = [];
    vi.spyOn(console, "warn").mockImplementation((line: string) => {
      warned.push(line);
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("finds places for every idea, from Google and from the open map", async () => {
    mockServers({ google: oneOf, map: onePark });
    const found = await lookUp([google("arcade"), onMap("picnic"), google("ramen", "ramen restaurant")], "sender-1");
    expect(found.missed).toEqual({});
    expect(found.places.arcade.map(({ name }) => name)).toEqual(["arcade place"]);
    expect(found.places.ramen.map(({ name }) => name)).toEqual(["ramen restaurant place"]);
    expect(found.places.picnic.map(({ name }) => name)).toEqual(["Elm Park"]);
    expect([...state.reserved].sort()).toEqual([
      ["overpass", "sender-1"],
      ["places-search", "sender-1"],
      ["places-search", "sender-1"],
    ]);
  });

  it("asks around the middle, rounded, and never says who is asking", async () => {
    const asked = mockServers({ google: oneOf, map: onePark });
    await lookUp([google("arcade"), onMap("picnic")], "sender-1");
    const sent = Object.fromEntries(asked.map(({ server, init }) => [server, init]));
    const headers = sent[GOOGLE].headers as Record<string, string>;
    expect(JSON.parse(sent[GOOGLE].body as string)).toEqual({
      textQuery: "arcade",
      pageSize: 20,
      rankPreference: "RELEVANCE",
      locationBias: { circle: { center: { latitude: 34.06, longitude: -118.34 }, radius: 6437 } },
    });
    expect(headers["X-Goog-FieldMask"]).toContain("places.userRatingCount,");
    expect(headers["X-Goog-FieldMask"]).toContain("places.regularOpeningHours,");
    expect(headers["X-Goog-FieldMask"]).toContain("places.businessStatus");
    expect(new URLSearchParams(sent[MAP].body as string).get("data")).toContain("(around:6437,34.06,-118.34)");
    expect((sent[MAP].headers as Record<string, string>)["User-Agent"]).toBe("CutelyAsk/1.0 (https://cutelyaskme.n8builds.dev)");
    expect(JSON.stringify(asked)).not.toContain("sender-1");
  });

  it("passes on the food someone needs, all the way from their answer to the plan", async () => {
    const asked = mockServers({ google: oneOf });
    const area = (label: string) => AREAS.find((entry) => entry.label === label)!;
    const times = ["2027-01-02/evening" as const];
    const draft = draftPlans({
      today: "2026-12-29",
      timeZone: "America/Los_Angeles",
      asker: { picks: ["ramen"], times, area: area("Silver Lake"), reach: 30 },
      asked: { picks: ["ramen", "arcade"], times, area: area("Culver City"), reach: 30, needs: ["vegetarian"], note: "" },
    });
    const { places } = await lookUp(draft.searches, "sender-1");
    expect(asked.map(({ words }) => words)).toContain("vegetarian ramen restaurant");
    expect(asked.map(({ words }) => words)).not.toContain("vegetarian arcade");

    const [plan] = finishPlans(draft, places).plans;
    expect(plan.stops.find((stop) => stop.id === "ramen")?.place?.name).toBe("vegetarian ramen restaurant place");
  });

  it("spends nothing on a search it already has, even for another couple nearby", async () => {
    const asked = mockServers({ google: oneOf, map: onePark });
    const searches = [google("arcade"), onMap("picnic")];
    const first = await lookUp(searches, "sender-1");
    const nearby = { near: { lat: MIDDLE.lat + 0.004, lng: MIDDLE.lng + 0.002 }, miles: 3.2 };
    const second = await lookUp(searches.map((search) => ({ ...search, ...nearby })), "sender-2");
    expect(second).toEqual(first);
    expect(asked).toHaveLength(2);
    expect(state.reserved).toHaveLength(2);
  });

  it("spends nothing twice when the same plans are asked for twice at once", async () => {
    fakeClock();
    const asked = mockServers({ google: after(1, oneOf), map: after(1, onePark) });
    const searches = ["arcade", "karaoke", "bowling", "museum", "ramen"].map((id) => google(id));
    const both = Promise.all([lookUp(searches, "sender-1"), lookUp(searches, "sender-1")]);
    await vi.advanceTimersByTimeAsync(15_000);
    const [first, second] = await both;
    expect(first.missed).toEqual({});
    expect(second).toEqual(first);
    expect(asked).toHaveLength(5);
    expect(state.reserved).toHaveLength(5);

    // Nobody is held up after that.
    expect((await lookUp(searches, "sender-1")).missed).toEqual({});
  });

  it("stops asking Google once the day's searches are used up, and says so", async () => {
    state.budget = { "places-search": 1 };
    const asked = mockServers({ google: oneOf, map: onePark });
    const found = await lookUp([google("arcade"), google("karaoke"), onMap("picnic")], "sender-1");
    expect(found.missed).toEqual({ karaoke: "limit" });
    expect(Object.keys(found.places).sort()).toEqual(["arcade", "picnic"]);
    expect(asked.filter(({ server }) => server === GOOGLE)).toHaveLength(1);
  });

  it("doesn't use up the day on searches Google never answered", async () => {
    state.budget = { "places-search": 1 };
    mockServers({ google: down });
    await lookUp([google("arcade")], "sender-1");
    mockServers({});
    await lookUp([google("arcade")], "sender-1");
    expect(state.returned).toEqual([["places-search", "sender-1"], ["places-search", "sender-1"]]);
    mockServers({ google: oneOf });
    expect((await lookUp([google("arcade")], "sender-1")).missed).toEqual({});
  });

  it("does count one that took too long, because Google may well have done it", async () => {
    fakeClock();
    state.budget = { "places-search": 1 };
    mockServers({ google: after(20, oneOf) });
    expect((await timed([google("arcade")])).missed).toEqual({ arcade: "failed" });
    expect((await timed([google("arcade")])).missed).toEqual({ arcade: "limit" });
    expect(state.returned).toEqual([]);
  });

  it("keeps to a daily limit on the open map as well, once it has one", async () => {
    state.budget = { overpass: 1 };
    const asked = mockServers({ google: oneOf, map: onePark });
    const found = await lookUp([onMap("picnic"), onMap("view", "viewpoint"), google("arcade")], "sender-1");
    expect(found.missed).toEqual({ view: "limit" });
    expect(Object.keys(found.places).sort()).toEqual(["arcade", "picnic"]);
    expect(asked.filter(({ server }) => server === MAP)).toHaveLength(1);
  });

  it("goes on without Google when it's down or not set up, and never keeps that", async () => {
    mockServers({ google: (words) => (words === "arcade" ? down() : oneOf(words)), map: onePark });
    const found = await lookUp([google("arcade"), google("karaoke"), onMap("picnic")], "sender-1");
    expect(found.missed).toEqual({ arcade: "failed" });
    expect(Object.keys(found.places).sort()).toEqual(["karaoke", "picnic"]);

    // Unreachable, or an answer that isn't one.
    mockServers({});
    expect((await lookUp([google("arcade")], "sender-1")).missed).toEqual({ arcade: "failed" });
    mockServers({ google: () => new Response("<html>") });
    expect((await lookUp([google("arcade")], "sender-1")).missed).toEqual({ arcade: "failed" });

    state.reserved = [];
    delete process.env.GOOGLE_PLACES_API_KEY;
    expect(await lookUp([google("arcade")], "sender-1")).toEqual({ places: {}, missed: { arcade: "failed" } });
    expect(state.reserved).toEqual([]);

    process.env.GOOGLE_PLACES_API_KEY = "test-key";
    mockServers({ google: oneOf });
    expect((await lookUp([google("arcade")], "sender-1")).places.arcade).toHaveLength(1);
  });

  it("gives up on a slow answer and keeps the rest", async () => {
    const limits: number[] = [];
    vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
      limits.push(ms);
      const clock = new AbortController();
      setTimeout(() => clock.abort(new DOMException("Too slow", "TimeoutError")), 5);
      return clock.signal;
    });
    const never: Answer = (_, { signal }) =>
      new Promise((_, reject) => signal!.addEventListener("abort", () => reject(signal!.reason)));
    mockServers({
      google: (words, init) => (words === "arcade" ? never(words, init) : oneOf(words)),
      map: never,
      mirror: never,
    });
    const found = await lookUp([google("arcade"), google("karaoke"), onMap("picnic")], "sender-1");
    expect(found.missed).toEqual({ arcade: "failed", picnic: "failed" });
    expect(Object.keys(found.places)).toEqual(["karaoke"]);
    expect(limits).toEqual([8000, 8000, 8000, 8000]);
  });

  it("is done after fifteen seconds, and says what wasn't back by then", async () => {
    fakeClock();
    mockServers({ google: after(1, oneOf), map: after(6, onePark), mirror: after(6, onePark) });
    const searches = [onMap("picnic"), onMap("view", "viewpoint"), onMap("stars", "stargazing"), google("arcade")];
    const found = await timed(searches);
    expect(found.seconds).toBe(15);
    expect(Object.keys(found.places).sort()).toEqual(["arcade", "picnic", "view"]);
    expect(found.missed).toEqual({ stars: "failed" });
  });

  it("still uses what it has when the time is up", async () => {
    fakeClock();
    mockServers({ map: onePark });
    await lookUp([onMap("stars", "stargazing")], "sender-1");
    mockServers({ map: after(20, onePark), mirror: after(20, onePark) });
    const found = await timed([onMap("picnic"), onMap("view", "viewpoint"), onMap("stars", "stargazing")]);
    expect(found.seconds).toBe(15);
    expect(Object.keys(found.places)).toEqual(["stars"]);
  });

  it("drops places too far away to be in the plan", async () => {
    const at = (miles: number) => {
      const { lat, lng } = milesNorth(miles);
      return place(`${miles}`, { location: { latitude: lat, longitude: lng } });
    };
    const asked = mockServers({ google: () => Response.json({ places: [at(5.8), at(6.2), at(9), at(12), place("nowhere", { location: undefined })] }) });
    const kept = async (sides: Search["sides"]) => {
      const { places, missed } = await lookUp([{ ...google("arcade"), sides }], "sender-1");
      expect(missed).toEqual({});
      return places.arcade.map(({ id }) => id);
    };
    // Around the middle is always fine: six miles, for this search.
    expect(await kept(neighbors(15, 15))).toEqual(["5.8"]);
    // Nine miles is half an hour, so it's fine when they'd both go that far.
    expect(await kept(neighbors(30, 15))).toEqual(["5.8"]);
    expect(await kept(neighbors(30, 30))).toEqual(["5.8", "6.2", "9"]);
    expect(await kept(neighbors(45, 45))).toEqual(["5.8", "6.2", "9", "12"]);
    expect(asked).toHaveLength(1);
  });

  it("looks further around on the open map when there's nothing close by", async () => {
    const { lat, lng } = milesNorth(9);
    const hill: Answer = (query) =>
      Response.json({ elements: query.includes("around:19312,") ? [{ type: "node", id: 9, lat, lon: lng, tags: { name: "Far Hill" } }] : [] });
    const asked = mockServers({ map: hill });
    const view = { ...onMap("view", "viewpoint"), sides: neighbors(30, 30) };
    const { places } = await lookUp([view], "sender-1");
    expect(places.view.map(({ name }) => name)).toEqual(["Far Hill"]);
    expect(asked.map(({ words }) => words.match(/around:(\d+)/)![1])).toEqual(["6437", "19312"]);

    // Not for someone who won't go that far, and not once more for the next couple.
    expect((await lookUp([onMap("view", "viewpoint")], "sender-2")).places.view).toEqual([]);
    expect(asked).toHaveLength(2);
  });

  it("never pays Google for a second look", async () => {
    const asked = mockServers({ google: () => Response.json({}) });
    const { places } = await lookUp([{ ...google("ice-skating"), sides: neighbors(60, 60) }], "sender-1");
    expect(places["ice-skating"]).toEqual([]);
    expect(asked).toHaveLength(1);
  });

  it("drops places that are closed for good or for now", async () => {
    mockServers({
      google: () =>
        Response.json({
          places: [
            place("open", { businessStatus: "OPERATIONAL" }),
            place("gone", { businessStatus: "CLOSED_PERMANENTLY" }),
            place("renovating", { businessStatus: "CLOSED_TEMPORARILY" }),
            place("no word"),
          ],
        }),
    });
    const { places } = await lookUp([google("arcade")], "sender-1");
    expect(places.arcade.map(({ id }) => id)).toEqual(["open", "no word"]);
  });

  it("knows how many people rated a place and when it's open", async () => {
    mockServers({
      google: () =>
        Response.json({
          places: [
            place("always", { userRatingCount: 812, regularOpeningHours: { periods: [{ open: { day: 0, hour: 0, minute: 0 } }] } }),
            place("late", {
              regularOpeningHours: { periods: [{ open: { day: 6, hour: 17, minute: 30 }, close: { day: 0, hour: 2, minute: 0 } }] },
            }),
            place("no word", { regularOpeningHours: {} }),
          ],
        }),
    });
    const [always, late, noWord] = (await lookUp([google("arcade")], "sender-1")).places.arcade;
    expect(always.reviews).toBe(812);
    expect(always.hours).toHaveLength(7);
    expect(always.hours![3]).toEqual({ day: 3, start: "0000", end: "2400", is_overnight: false });
    // Saturday is 5 here, and it closes on Sunday.
    expect(late.hours).toEqual([{ day: 5, start: "1730", end: "0200", is_overnight: true }]);
    expect(noWord.reviews).toBeUndefined();
    expect(noWord.hours).toBeUndefined();
  });

  it("runs four at once at most, and the open map's one after the other", async () => {
    const running = { google: 0, map: 0 };
    const most = { together: 0, map: 0 };
    const slowly = (who: "google" | "map", answer: Answer): Answer => async (words, init) => {
      running[who] += 1;
      most.together = Math.max(most.together, running.google + running.map);
      most.map = Math.max(most.map, running.map);
      await new Promise((done) => setTimeout(done, 5));
      running[who] -= 1;
      return answer(words, init);
    };
    mockServers({ google: slowly("google", oneOf), map: slowly("map", onePark) });

    const six = ["arcade", "karaoke", "bowling", "museum", "ramen", "sushi"].map((id) => google(id));
    expect((await lookUp(six, "sender-1")).missed).toEqual({});
    expect(most.together).toBe(4);

    state.cache.clear();
    const mixed = [onMap("picnic"), google("arcade"), onMap("view", "viewpoint"), google("sushi"), onMap("stars", "stargazing"), google("museum")];
    expect((await lookUp(mixed, "sender-1")).missed).toEqual({});
    expect(most).toEqual({ together: 4, map: 1 });
  });

  it("asks the second map server when the first is down, and doesn't go back to the first", async () => {
    const asked = mockServers({ map: down, mirror: onePark });
    const { places, missed } = await lookUp([onMap("picnic"), onMap("view", "viewpoint")], "sender-1");
    expect(missed).toEqual({});
    expect(places.view).toHaveLength(1);
    expect(asked.map(({ server }) => server)).toEqual([MAP, MIRROR, MIRROR]);
  });

  it("doesn't let one slow map search take the others with it", async () => {
    fakeClock();
    // Only viewpoints are looked for on beaches.
    const slowView: Answer = (words, init) => after(words.includes("beach") ? 9 : 0.5, onePark)(words, init);
    const asked = mockServers({ map: slowView, mirror: slowView });
    const found = await timed([onMap("view", "viewpoint"), onMap("picnic"), onMap("stars", "stargazing")]);
    expect(found.missed).toEqual({ view: "failed" });
    expect(Object.keys(found.places).sort()).toEqual(["picnic", "stars"]);
    // Too slow isn't down: the others go on at the second server, and the slow one gets another try at the end.
    expect(asked.map(({ server }) => server)).toEqual([MAP, MIRROR, MIRROR, MIRROR]);
  });

  it("finds everything at the second map server when the first is slow", async () => {
    fakeClock();
    mockServers({ map: after(20, onePark), mirror: after(0.5, onePark) });
    const found = await timed([onMap("picnic"), onMap("view", "viewpoint")]);
    expect(found.missed).toEqual({});
    expect(found.seconds).toBe(9);
  });

  it("doesn't take the open map's word for it when the search broke halfway", async () => {
    const broke = () =>
      Response.json({ elements: [], remark: 'runtime error: Query timed out in "query" at line 1 after 16 seconds.' });
    mockServers({ map: broke, mirror: broke });
    expect(await lookUp([onMap("picnic")], "sender-1")).toEqual({ places: {}, missed: { picnic: "failed" } });
    expect(state.cache.size).toBe(0);
    mockServers({ map: broke, mirror: onePark });
    expect((await lookUp([onMap("picnic")], "sender-1")).places.picnic).toHaveLength(1);
  });

  it("makes do with half an answer when no other map server has the whole one, and doesn't keep it", async () => {
    const half = async () => Response.json({ ...(await onePark().json()), remark: "runtime error: Query timed out" });
    for (const order of [{ map: half, mirror: down }, { map: down, mirror: half }]) {
      mockServers(order);
      expect((await lookUp([onMap("picnic")], "sender-1")).places.picnic).toHaveLength(1);
      expect(state.cache.size).toBe(0);
    }
  });

  it("leaves the open map alone once both servers are down, but still uses what it has", async () => {
    mockServers({ map: onePark });
    await lookUp([onMap("view", "viewpoint")], "sender-1");
    const asked = mockServers({ map: down, mirror: down });
    const { places, missed } = await lookUp([onMap("picnic"), onMap("stars", "stargazing"), onMap("view", "viewpoint")], "sender-1");
    expect(missed).toEqual({ picnic: "failed", stars: "failed" });
    expect(places.view).toHaveLength(1);
    expect(asked).toHaveLength(2);
  });

  it("logs what broke, and nothing about what was searched, where, or what came back", async () => {
    mockServers({ google: down });
    await lookUp([google("arcade"), onMap("picnic")], "sender-1");
    mockServers({ google: () => new Response("Elm Street 12") });
    await lookUp([google("arcade")], "sender-1");
    // Google twice and each map server once, in whichever order they answered.
    expect(warned.map((line) => JSON.parse(line)).sort((a, b) => a.route.localeCompare(b.route))).toEqual([
      { event: "place_search_failed", reason: "refused", route: "google", status: 503 },
      { event: "place_search_failed", reason: "unreachable", route: "google", error: "SyntaxError" },
      { event: "place_search_failed", reason: "unreachable", route: "open_map", error: "TypeError" },
      { event: "place_search_failed", reason: "unreachable", route: "open_map", error: "TypeError" },
    ]);
  });

  it("has nothing to do for a draft without searches", async () => {
    expect(await lookUp([], "sender-1")).toEqual({ places: {}, missed: {} });
  });
});

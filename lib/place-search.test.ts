import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Looking up everything a draft asks for. The two old routes have their own
// tests (places-route.test.ts, natural-places-route.test.ts).

const state = vi.hoisted(() => ({
  cache: new Map<string, unknown>(),
  /** How many calls a service has for the day. No limit if it isn't in here. */
  budget: {} as Record<string, number>,
  reserved: [] as string[][],
}));

vi.mock("@/lib/place-cache", () => ({
  cacheGet: async (key: string) => state.cache.get(key),
  cacheSet: async (key: string, value: unknown) => {
    state.cache.set(key, value);
  },
}));
vi.mock("@/lib/api-budget", () => ({
  reserveTrackedApiCall: async (service: string, userId: string) => {
    state.reserved.push([service, userId]);
    return state.reserved.filter(([name]) => name === service).length <= (state.budget[service] ?? Infinity);
  },
}));
vi.mock("@/lib/api-usage", () => ({ trackApiUsage: async () => undefined }));

import { AREAS } from "./areas";
import { draftPlans, finishPlans, type Search } from "./flow/plan";
import { lookUp } from "./place-search";

const GOOGLE = "https://places.googleapis.com/v1/places:searchText";
const MAP = "https://overpass-api.de/api/interpreter";
const MIRROR = "https://overpass.kumi.systems/api/interpreter";

const MIDDLE = { lat: 34.0553, lng: -118.3449 };
const google = (id: string, query = id): Search => ({
  id,
  find: { by: "google", query },
  words: query,
  near: MIDDLE,
  miles: 4,
});
const onMap = (id: string, kind: "park" | "viewpoint" | "stargazing" = "park"): Search => ({
  id,
  find: { by: "map", kind },
  words: kind,
  near: MIDDLE,
  miles: 4,
});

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

describe.sequential("looking up places for a draft", () => {
  let warned: string[];

  beforeEach(() => {
    state.cache.clear();
    state.budget = {};
    state.reserved = [];
    process.env.GOOGLE_PLACES_API_KEY = "test-key";
    warned = [];
    vi.spyOn(console, "warn").mockImplementation((line: string) => {
      warned.push(line);
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("finds places for every idea, from Google and from the open map", async () => {
    mockServers({ google: oneOf, map: onePark });
    const found = await lookUp([google("arcade"), onMap("picnic"), google("ramen", "ramen restaurant")], "sender-1");
    expect(found.outOfBudget).toBe(false);
    expect(found.failed).toEqual([]);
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
    expect((sent[MAP].headers as Record<string, string>)["User-Agent"]).toBe("CutelyAsk/1.0");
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

  it("stops asking Google once the day's searches are used up, and says so", async () => {
    state.budget = { "places-search": 1 };
    const asked = mockServers({ google: oneOf, map: onePark });
    const found = await lookUp([google("arcade"), google("karaoke"), onMap("picnic")], "sender-1");
    expect(found.outOfBudget).toBe(true);
    expect(found.failed).toEqual(["karaoke"]);
    expect(Object.keys(found.places).sort()).toEqual(["arcade", "picnic"]);
    expect(asked.filter(({ server }) => server === GOOGLE)).toHaveLength(1);
  });

  it("keeps to a daily limit on the open map as well, once it has one", async () => {
    state.budget = { overpass: 1 };
    const asked = mockServers({ google: oneOf, map: onePark });
    const found = await lookUp([onMap("picnic"), onMap("view", "viewpoint"), google("arcade")], "sender-1");
    expect(found).toMatchObject({ outOfBudget: true, failed: ["view"] });
    expect(Object.keys(found.places).sort()).toEqual(["arcade", "picnic"]);
    expect(asked.filter(({ server }) => server === MAP)).toHaveLength(1);
  });

  it("goes on without Google when it's down or not set up, and never keeps that", async () => {
    mockServers({ google: (words) => (words === "arcade" ? down() : oneOf(words)), map: onePark });
    const found = await lookUp([google("arcade"), google("karaoke"), onMap("picnic")], "sender-1");
    expect(found).toMatchObject({ outOfBudget: false, failed: ["arcade"] });
    expect(Object.keys(found.places).sort()).toEqual(["karaoke", "picnic"]);

    // Unreachable, or an answer that isn't one.
    mockServers({});
    expect((await lookUp([google("arcade")], "sender-1")).failed).toEqual(["arcade"]);
    mockServers({ google: () => new Response("<html>") });
    expect((await lookUp([google("arcade")], "sender-1")).failed).toEqual(["arcade"]);

    state.reserved = [];
    delete process.env.GOOGLE_PLACES_API_KEY;
    expect(await lookUp([google("arcade")], "sender-1")).toEqual({ places: {}, outOfBudget: false, failed: ["arcade"] });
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
    expect(found.failed).toEqual(["arcade", "picnic"]);
    expect(Object.keys(found.places)).toEqual(["karaoke"]);
    expect(limits).toEqual([8000, 8000, 8000, 8000]);
  });

  it("drops places too far away to be in the plan", async () => {
    // A mile is about 0.0145 of a degree, and this search allows six.
    const milesNorth = (miles: number) => ({ location: { latitude: MIDDLE.lat + miles * 0.01447, longitude: MIDDLE.lng } });
    mockServers({
      google: () =>
        Response.json({ places: [place("near", milesNorth(5.8)), place("far", milesNorth(6.2)), place("nowhere", { location: undefined })] }),
    });
    const { places, failed } = await lookUp([google("arcade")], "sender-1");
    expect(places.arcade.map(({ id }) => id)).toEqual(["near"]);
    expect(failed).toEqual([]);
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
    expect((await lookUp(six, "sender-1")).failed).toEqual([]);
    expect(most.together).toBe(4);

    state.cache.clear();
    const mixed = [onMap("picnic"), google("arcade"), onMap("view", "viewpoint"), google("sushi"), onMap("stars", "stargazing"), google("museum")];
    expect((await lookUp(mixed, "sender-1")).failed).toEqual([]);
    expect(most).toEqual({ together: 4, map: 1 });
  });

  it("asks the second map server when the first is down, and doesn't go back to the first", async () => {
    const asked = mockServers({ map: down, mirror: onePark });
    const { places, failed } = await lookUp([onMap("picnic"), onMap("view", "viewpoint")], "sender-1");
    expect(failed).toEqual([]);
    expect(places.view).toHaveLength(1);
    expect(asked.map(({ server }) => server)).toEqual([MAP, MIRROR, MIRROR]);
  });

  it("doesn't take the open map's word for it when the search broke halfway", async () => {
    const broke = () =>
      Response.json({ elements: [], remark: 'runtime error: Query timed out in "query" at line 1 after 16 seconds.' });
    mockServers({ map: broke, mirror: broke });
    expect(await lookUp([onMap("picnic")], "sender-1")).toEqual({ places: {}, outOfBudget: false, failed: ["picnic"] });
    expect(state.cache.size).toBe(0);
    mockServers({ map: broke, mirror: onePark });
    expect((await lookUp([onMap("picnic")], "sender-1")).places.picnic).toHaveLength(1);
  });

  it("leaves the open map alone once both servers are down, but still uses what it has", async () => {
    mockServers({ map: onePark });
    await lookUp([onMap("view", "viewpoint")], "sender-1");
    const asked = mockServers({ map: down, mirror: down });
    const { places, failed } = await lookUp([onMap("picnic"), onMap("stars", "stargazing"), onMap("view", "viewpoint")], "sender-1");
    expect(failed).toEqual(["picnic", "stars"]);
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
    expect(await lookUp([], "sender-1")).toEqual({ places: {}, outOfBudget: false, failed: [] });
  });
});

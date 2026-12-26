import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// What the planner gets from GET /api/natural-places, to the letter: parks and
// viewpoints from the open map, which cost nothing but are kept all the same.

const state = vi.hoisted(() => ({
  userId: "sender-1" as string | null,
  cache: new Map<string, unknown>(),
  keptFor: new Map<string, number>(),
  reserved: 0,
  used: [] as unknown[][],
}));

vi.mock("@clerk/nextjs/server", () => ({ auth: async () => ({ userId: state.userId }) }));
vi.mock("@/lib/place-cache", () => ({
  cacheGet: async (key: string) => state.cache.get(key),
  cacheSet: async (key: string, value: unknown, ttlMs: number) => {
    state.cache.set(key, value);
    state.keptFor.set(key, ttlMs);
  },
}));
vi.mock("@/lib/api-budget", () => ({
  reserveTrackedApiCall: async () => {
    state.reserved += 1;
    return true;
  },
}));
vi.mock("@/lib/api-usage", () => ({
  trackApiUsage: async (...call: unknown[]) => {
    state.used.push(call);
  },
}));
vi.mock("@/lib/rate-limit", () => ({ checkRateLimit: async () => true }));

import { GET } from "../src/app/api/natural-places/route";

const DAY_MS = 24 * 60 * 60 * 1000;
const FIRST = "https://overpass-api.de/api/interpreter";
const SECOND = "https://overpass.kumi.systems/api/interpreter";

/** From the top: unnamed and near, named and far, named and near, nothing to call it. */
const ELEMENTS = [
  { type: "node", id: 1, lat: 34.101, lon: -118.3, tags: { tourism: "viewpoint" } },
  { type: "way", id: 2, center: { lat: 34.2, lon: -118.3 }, tags: { name: "Far Park", "addr:street": "Oak St", "addr:city": "Pasadena" } },
  { type: "node", id: 3, lat: 34.11, lon: -118.3, tags: { name: "Near Park" } },
  { type: "node", id: 4, lat: 34.102, lon: -118.3, tags: { leisure: "park" } },
];

const VENUES = [
  { id: "osm-node-3", name: "Near Park", address: "34.1100, -118.3000", rating: 0, priceLevel: 1, lat: 34.11, lng: -118.3 },
  { id: "osm-way-2", name: "Far Park", address: "Oak St, Pasadena", rating: 0, priceLevel: 1, lat: 34.2, lng: -118.3 },
  { id: "osm-node-1", name: "Scenic viewpoint", address: "34.1010, -118.3000", rating: 0, priceLevel: 1, lat: 34.101, lng: -118.3 },
];

/** Answers by address, so a test can take one of the two servers down. */
function mockMap(answers: Record<string, () => Response | Promise<Response>>) {
  const map = vi.fn<typeof fetch>(async (url) => {
    const { origin, pathname } = new URL(String(url));
    return answers[`${origin}${pathname}`]();
  });
  vi.stubGlobal("fetch", map);
  return map;
}

const found = () => Response.json({ elements: ELEMENTS });
const down = () => Response.json({}, { status: 504 });
const cutOff = () => Promise.reject(new TypeError("fetch failed"));

const search = (params: Record<string, string>) =>
  GET(new NextRequest(`http://localhost/api/natural-places?${new URLSearchParams(params)}`));

describe.sequential("GET /api/natural-places", () => {
  beforeEach(() => {
    state.userId = "sender-1";
    state.cache.clear();
    state.keptFor.clear();
    state.reserved = 0;
    state.used = [];
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("answers with named places first, then the closest, and names what it can", async () => {
    mockMap({ [FIRST]: found });
    const response = await search({ activity: "park", location: "34.1,-118.3" });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ venues: VENUES });
  });

  it("asks the open map for that kind of place, within the distance", async () => {
    const map = mockMap({ [FIRST]: found });
    await search({ activity: "viewpoint", location: "34.1, -118.3", radius: "3000" });
    await search({ activity: "park", location: "34.1,-118.3", radius: "900000" });
    const [url, init] = map.mock.calls[0];
    expect(url).toBe(FIRST);
    expect(init).toMatchObject({
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": expect.any(String) },
    });
    const queries = map.mock.calls.map(([, sent]) => new URLSearchParams(sent!.body as string).get("data"));
    expect(queries[0]).toContain('node["tourism"="viewpoint"](around:3000,34.1,-118.3)');
    expect(queries[1]).toContain('node["leisure"="park"](around:100000,34.1,-118.3)');
  });

  it("answers with ten at most", async () => {
    const many = Array.from({ length: 14 }, (_, i) => ({ type: "node", id: i + 1, lat: 34.1, lon: -118.3, tags: { name: `Park ${i}` } }));
    mockMap({ [FIRST]: () => Response.json({ elements: many }) });
    expect((await (await search({ activity: "park", location: "34.1,-118.3" })).json()).venues).toHaveLength(10);
  });

  it("keeps the list for a day, even an empty one, and asks nobody the next time", async () => {
    const map = mockMap({ [FIRST]: () => Response.json({ elements: [] }) });
    await search({ activity: "park", location: "34.10049,-118.30051" });
    expect([...state.cache]).toEqual([["overpass:park:34.100:-118.301:r8000", []]]);
    expect([...state.keptFor.values()]).toEqual([DAY_MS]);
    const again = await search({ activity: "park", location: "34.10049,-118.30051" });
    expect(await again.json()).toEqual({ venues: [] });
    expect(map).toHaveBeenCalledTimes(1);
    expect(state.reserved).toBe(0);
  });

  it("looks up a place name first", async () => {
    const map = mockMap({
      "https://nominatim.openstreetmap.org/search": () => Response.json([{ lat: "34.1", lon: "-118.3" }]),
      [FIRST]: found,
    });
    const response = await search({ activity: "park", location: "Los Feliz" });
    expect(await response.json()).toEqual({ venues: VENUES });
    const asked = new URL(String(map.mock.calls[0][0])).searchParams;
    expect(Object.fromEntries(asked)).toEqual({ format: "json", q: "Los Feliz", limit: "1" });
    expect([...state.cache.keys()]).toContain("overpass:park:34.100:-118.300:r8000");
  });

  it("answers with nothing when the place name leads nowhere", async () => {
    for (const answer of [() => Response.json([]), cutOff]) {
      const map = mockMap({ "https://nominatim.openstreetmap.org/search": answer });
      const response = await search({ activity: "park", location: "Nowhere at all" });
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ venues: [] });
      expect(map).toHaveBeenCalledTimes(1);
    }
    expect(state.cache.size).toBe(0);
  });

  it("asks the second server when the first one is down", async () => {
    const plan = "11111111-2222-4333-8444-555555555555";
    for (const problem of [down, cutOff]) {
      state.cache.clear();
      state.used = [];
      const map = mockMap({ [FIRST]: problem, [SECOND]: found });
      const response = await search({ activity: "park", location: "34.1,-118.3", plan });
      expect(await response.json()).toEqual({ venues: VENUES });
      expect(map.mock.calls.map(([url]) => url)).toEqual([FIRST, SECOND]);
      expect(state.used).toEqual([["overpass", 1, plan], ["overpass", 1, plan]]);
    }
  });

  it("answers with nothing when both are down, and never keeps that", async () => {
    mockMap({ [FIRST]: down, [SECOND]: cutOff });
    const response = await search({ activity: "park", location: "34.1,-118.3" });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ venues: [] });
    expect(state.cache.size).toBe(0);
  });

  it("only answers someone signed in, who said what and where", async () => {
    const map = mockMap({});
    const incomplete: Record<string, string>[] = [{ activity: "park" }, { location: "34.1,-118.3" }];
    for (const params of incomplete) {
      const response = await search(params);
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ venues: [] });
    }
    state.userId = null;
    const stranger = await search({ activity: "park", location: "34.1,-118.3" });
    expect(stranger.status).toBe(401);
    expect(await stranger.json()).toEqual({ venues: [] });
    expect(map).not.toHaveBeenCalled();
  });
});

import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// What the planner gets from GET /api/places, to the letter: the shape, what is
// kept and under which key, what a search costs, and how it says no.

const state = vi.hoisted(() => ({
  userId: "sender-1" as string | null,
  cache: new Map<string, unknown>(),
  keptFor: new Map<string, number>(),
  budgetAllowed: true,
  reserved: [] as string[][],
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
  reserveTrackedApiCall: async (...call: string[]) => {
    state.reserved.push(call);
    return state.budgetAllowed;
  },
  returnTrackedApiCall: async () => undefined,
}));
vi.mock("@/lib/api-usage", () => ({
  trackApiUsage: async (...call: unknown[]) => {
    state.used.push(call);
  },
}));

import { GET } from "../src/app/api/places/route";

const DAY_MS = 24 * 60 * 60 * 1000;

const CAFES = [
  {
    id: "cafe-1",
    displayName: { text: "Cafe One" },
    formattedAddress: "1 Main St, Austin, TX",
    rating: 4.2,
    priceLevel: "PRICE_LEVEL_INEXPENSIVE",
    location: { latitude: 30.26, longitude: -97.74 },
    photos: [{ name: "places/cafe-1/photos/a b" }, { name: "places/cafe-1/photos/c" }],
  },
  { id: "cafe-2" },
  {
    id: "cafe-3",
    displayName: { text: "Cafe Three" },
    formattedAddress: "3 Main St, Austin, TX",
    rating: 4.8,
    priceLevel: "PRICE_LEVEL_EXPENSIVE",
    location: { latitude: 30.27, longitude: -97.75 },
  },
];

const VENUES = [
  { id: "cafe-3", name: "Cafe Three", address: "3 Main St, Austin, TX", rating: 4.8, priceLevel: 3, lat: 30.27, lng: -97.75 },
  {
    id: "cafe-1",
    name: "Cafe One",
    address: "1 Main St, Austin, TX",
    rating: 4.2,
    priceLevel: 1,
    lat: 30.26,
    lng: -97.74,
    imageUrl: "/api/photo?name=places%2Fcafe-1%2Fphotos%2Fa%20b",
  },
  { id: "cafe-2", name: "", address: "", rating: 0, priceLevel: 2, lat: 0, lng: 0 },
];

function mockGoogle(answer: () => Response | Promise<Response>) {
  const google = vi.fn<typeof fetch>(async () => answer());
  vi.stubGlobal("fetch", google);
  return google;
}

const search = (params: Record<string, string>) =>
  GET(new NextRequest(`http://localhost/api/places?${new URLSearchParams(params)}`));

describe.sequential("GET /api/places", () => {
  beforeEach(() => {
    state.userId = "sender-1";
    state.cache.clear();
    state.keptFor.clear();
    state.budgetAllowed = true;
    state.reserved = [];
    state.used = [];
    process.env.GOOGLE_PLACES_API_KEY = "test-key";
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("answers with the places, best rated first, filling in what Google left out", async () => {
    mockGoogle(() => Response.json({ places: CAFES }));
    const response = await search({ q: "coffee", location: "Austin" });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ venues: VENUES, hasMore: false });
  });

  it("adds the number of ratings and the hours when Google has them, and changes nothing else", async () => {
    const more = {
      userRatingCount: 57,
      regularOpeningHours: { periods: [{ open: { day: 1, hour: 8, minute: 0 }, close: { day: 1, hour: 16, minute: 30 } }] },
      businessStatus: "CLOSED_TEMPORARILY",
    };
    mockGoogle(() => Response.json({ places: [{ ...CAFES[2], ...more }] }));
    const { venues } = await (await search({ q: "coffee", location: "Austin" })).json();
    expect(venues).toEqual([
      { ...VENUES[0], reviews: 57, hours: [{ day: 0, start: "0800", end: "1630", is_overnight: false }] },
    ]);
  });

  it("asks Google for twenty places near the words that were typed", async () => {
    const google = mockGoogle(() => Response.json({ places: CAFES }));
    await search({ q: " coffee ", location: " Austin " });
    const [url, init] = google.mock.calls[0];
    expect(url).toBe("https://places.googleapis.com/v1/places:searchText");
    expect(init).toMatchObject({
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Goog-Api-Key": "test-key" },
    });
    expect(JSON.parse(init!.body as string)).toEqual({
      textQuery: "coffee near Austin",
      pageSize: 20,
      rankPreference: "RELEVANCE",
    });
  });

  it("passes on the middle of the map, the distance and the price", async () => {
    const google = mockGoogle(() => Response.json({ places: [] }));
    await search({ q: "coffee", location: "Austin", lat: "30.26784", lng: "-97.74321", radius: "3000", price: "2" });
    await search({ q: "tea", location: "Austin", lat: "30.26784", lng: "-97.74321", radius: "90000" });
    const sent = google.mock.calls.map(([, init]) => JSON.parse(init!.body as string));
    expect(sent[0]).toEqual({
      textQuery: "coffee near Austin",
      pageSize: 20,
      rankPreference: "RELEVANCE",
      locationBias: { circle: { center: { latitude: 30.26784, longitude: -97.74321 }, radius: 3000 } },
      priceLevels: ["PRICE_LEVEL_INEXPENSIVE", "PRICE_LEVEL_MODERATE"],
    });
    expect(sent[1].locationBias.circle.radius).toBe(40000);
  });

  it("keeps the whole list for a day, under what was searched and where", async () => {
    mockGoogle(() => Response.json({ places: CAFES }));
    await search({ q: "Coffee", location: "Austin" });
    await search({ q: "Coffee", location: "Austin", lat: "30.26784", lng: "-97.74321", radius: "3000", price: "2" });
    expect([...state.cache.keys()]).toEqual([
      "gp:coffee:austin:r8000:bnone:pany",
      "gp:coffee:austin:r3000:b30.268,-97.743:p2",
    ]);
    expect([...state.keptFor.values()]).toEqual([DAY_MS, DAY_MS]);
  });

  it("spends nothing on a search it already has, and pages through it", async () => {
    const google = mockGoogle(() => Response.json({ places: CAFES }));
    const pool = Array.from({ length: 12 }, (_, i) => ({ id: `cafe-${i}` }));
    state.cache.set("gp:coffee:austin:r8000:bnone:pany", pool);

    const first = await (await search({ q: "coffee", location: "Austin" })).json();
    expect(first).toEqual({ venues: pool.slice(0, 5), hasMore: true });
    const last = await (await search({ q: "coffee", location: "Austin", offset: "5", limit: "50" })).json();
    expect(last).toEqual({ venues: pool.slice(5, 12), hasMore: false });

    expect(google).not.toHaveBeenCalled();
    expect(state.reserved).toEqual([]);
    expect(state.used).toEqual([]);
  });

  it("counts a new search once, for the person and for the plan", async () => {
    mockGoogle(() => Response.json({ places: CAFES }));
    const plan = "11111111-2222-4333-8444-555555555555";
    await search({ q: "coffee", location: "Austin", plan });
    expect(state.reserved).toEqual([["places-search", "sender-1"]]);
    expect(state.used).toEqual([["places-search", 1, plan]]);
  });

  it("says 429 without asking Google once the day's searches are used up", async () => {
    const google = mockGoogle(() => Response.json({ places: CAFES }));
    state.budgetAllowed = false;
    const response = await search({ q: "coffee", location: "Austin" });
    expect(response.status).toBe(429);
    expect(await response.json()).toEqual({ venues: [], hasMore: false });
    expect(google).not.toHaveBeenCalled();
  });

  it("answers with nothing when Google is down, and never keeps that", async () => {
    mockGoogle(() => Response.json({ error: {} }, { status: 500 }));
    const refused = await search({ q: "coffee", location: "Austin" });
    expect(refused.status).toBe(200);
    expect(await refused.json()).toEqual({ venues: [], hasMore: false });

    mockGoogle(() => Promise.reject(new TypeError("fetch failed")));
    const unreachable = await search({ q: "coffee", location: "Austin" });
    expect(unreachable.status).toBe(200);
    expect(await unreachable.json()).toEqual({ venues: [], hasMore: false });
    expect(state.cache.size).toBe(0);
  });

  it("only answers someone signed in, who said what and where", async () => {
    const google = mockGoogle(() => Response.json({ places: CAFES }));
    const incomplete: Record<string, string>[] = [{ q: "coffee" }, { location: "Austin" }, { q: " ", location: "Austin" }];
    for (const params of incomplete) {
      const response = await search(params);
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ venues: [] });
    }

    delete process.env.GOOGLE_PLACES_API_KEY;
    const unset = await search({ q: "coffee", location: "Austin" });
    expect(unset.status).toBe(200);
    expect(await unset.json()).toEqual({ venues: [] });

    state.userId = null;
    const stranger = await search({ q: "coffee", location: "Austin" });
    expect(stranger.status).toBe(401);
    expect(await stranger.json()).toEqual({ venues: [] });
    expect(google).not.toHaveBeenCalled();
    expect(state.reserved).toEqual([]);
  });
});

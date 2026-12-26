import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// What the map gets from GET /api/geocode, to the letter: a place name turned
// into coordinates, or coordinates turned into a short name.

const state = vi.hoisted(() => ({
  userId: "sender-1" as string | null,
  cache: new Map<string, unknown>(),
  keptFor: new Map<string, number>(),
}));

vi.mock("@clerk/nextjs/server", () => ({ auth: async () => ({ userId: state.userId }) }));
vi.mock("@/lib/place-cache", () => ({
  cacheGet: async (key: string) => state.cache.get(key),
  cacheSet: async (key: string, value: unknown, ttlMs: number) => {
    state.cache.set(key, value);
    state.keptFor.set(key, ttlMs);
  },
}));
vi.mock("@/lib/rate-limit", () => ({ checkRateLimit: async () => true }));

import { GET } from "../src/app/api/geocode/route";

const MONTH_MS = 30 * 24 * 60 * 60 * 1000;

function mockGeocoder(answer: () => Response | Promise<Response>) {
  const geocoder = vi.fn<typeof fetch>(async () => answer());
  vi.stubGlobal("fetch", geocoder);
  return geocoder;
}

const ask = (params: Record<string, string>) =>
  GET(new NextRequest(`http://localhost/api/geocode?${new URLSearchParams(params)}`));

describe.sequential("GET /api/geocode", () => {
  beforeEach(() => {
    state.userId = "sender-1";
    state.cache.clear();
    state.keptFor.clear();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("turns a place name into coordinates and keeps it for a month", async () => {
    const geocoder = mockGeocoder(() =>
      Response.json([{ lat: "45.5202", lon: "-122.6742", display_name: "Portland, Multnomah County, Oregon" }]),
    );
    const answer = { lat: 45.5202, lng: -122.6742, label: "Portland" };
    const response = await ask({ q: " Portland OR " });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(answer);

    const [url, init] = geocoder.mock.calls[0];
    const { origin, pathname, searchParams } = new URL(String(url));
    expect(`${origin}${pathname}`).toBe("https://nominatim.openstreetmap.org/search");
    expect(Object.fromEntries(searchParams)).toEqual({ format: "json", q: "Portland OR", limit: "1" });
    expect(init).toMatchObject({ headers: { "User-Agent": expect.any(String) } });

    expect([...state.cache]).toEqual([["geocode:fwd:portland or", answer]]);
    expect([...state.keptFor.values()]).toEqual([MONTH_MS]);
    expect(await (await ask({ q: "portland or" })).json()).toEqual(answer);
    expect(geocoder).toHaveBeenCalledTimes(1);
  });

  it("falls back to what was typed when the place has no name", async () => {
    mockGeocoder(() => Response.json([{ lat: "45.5", lon: "-122.6" }]));
    expect(await (await ask({ q: "Portland" })).json()).toEqual({ lat: 45.5, lng: -122.6, label: "Portland" });
  });

  it("answers with nothing for a place name it can't find, and never keeps that", async () => {
    for (const answer of [() => Response.json([]), () => Response.json({}, { status: 503 })]) {
      mockGeocoder(answer);
      const response = await ask({ q: "Nowhere at all" });
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ lat: null, lng: null });
    }
    expect(state.cache.size).toBe(0);
  });

  it("names the spot at some coordinates and keeps it for a month", async () => {
    const geocoder = mockGeocoder(() => Response.json({ address: { suburb: "Pearl District", city: "Portland" } }));
    const answer = { label: "Pearl District", lat: 45.52949, lng: -122.68151 };
    const response = await ask({ lat: "45.52949", lng: "-122.68151" });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(answer);

    const { origin, pathname, searchParams } = new URL(String(geocoder.mock.calls[0][0]));
    expect(`${origin}${pathname}`).toBe("https://nominatim.openstreetmap.org/reverse");
    expect(Object.fromEntries(searchParams)).toEqual({ format: "json", lat: "45.52949", lon: "-122.68151" });

    expect([...state.cache]).toEqual([["geocode:rev:45.529:-122.682", answer]]);
    expect([...state.keptFor.values()]).toEqual([MONTH_MS]);
    expect(await (await ask({ lat: "45.52949", lng: "-122.68151" })).json()).toEqual(answer);
    expect(geocoder).toHaveBeenCalledTimes(1);
  });

  it("picks the closest name it is given", async () => {
    const names: [unknown, string | null][] = [
      [{ address: { city: "Portland", county: "Multnomah County" } }, "Portland"],
      [{ address: { town: "Hood River", county: "Hood River County" } }, "Hood River"],
      [{ address: { village: "Mosier" } }, "Mosier"],
      [{ address: { county: "Wasco County" } }, "Wasco County"],
      [{ display_name: "Rowena Crest, Oregon" }, "Rowena Crest"],
      [{}, null],
    ];
    for (const [data, label] of names) {
      state.cache.clear();
      mockGeocoder(() => Response.json(data));
      expect(await (await ask({ lat: "45", lng: "-121" })).json()).toEqual({ label, lat: 45, lng: -121 });
      // A spot without a name might get one later.
      expect(state.cache.size).toBe(label ? 1 : 0);
    }
  });

  it("says so when the geocoder is down, and never keeps that", async () => {
    mockGeocoder(() => Response.json({}, { status: 503 }));
    expect(await (await ask({ lat: "45", lng: "-121" })).json()).toEqual({ label: null });

    mockGeocoder(() => Promise.reject(new TypeError("fetch failed")));
    const either: Record<string, string>[] = [{ q: "Portland" }, { lat: "45", lng: "-121" }];
    for (const params of either) {
      const response = await ask(params);
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ lat: null, lng: null, label: null });
    }
    expect(state.cache.size).toBe(0);
  });

  it("only answers someone signed in, who asked something", async () => {
    const geocoder = mockGeocoder(() => Response.json([]));
    const empty = await ask({});
    expect(empty.status).toBe(400);
    expect(await empty.json()).toEqual({ message: "Missing q or lat/lng" });
    state.userId = null;
    const stranger = await ask({ q: "Portland" });
    expect(stranger.status).toBe(401);
    expect(await stranger.json()).toEqual({ message: "Unauthorized" });
    expect(geocoder).not.toHaveBeenCalled();
  });
});

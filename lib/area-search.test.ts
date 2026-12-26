import { execFile } from "node:child_process";
import { rm } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { createClient, type Client } from "@libsql/client";
import { NextRequest } from "next/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AREAS } from "./areas";

// POST /api/areas with a real database file, so that the token, the cache and
// the limit are the real thing. Only signing in and the geocoder are made up.

const who = vi.hoisted(() => ({ userId: null as string | null }));
vi.mock("@clerk/nextjs/server", () => ({ auth: async () => ({ userId: who.userId }) }));

const databasePath = path.join(process.cwd(), `.area-search-test-${process.pid}-${Math.random().toString(16).slice(2)}.db`);

let client: Client;
let POST: typeof import("../src/app/api/areas/route").POST;

const ask = (body: unknown) =>
  POST(
    new NextRequest("http://localhost/api/areas", {
      method: "POST",
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
const areasFor = async (body: unknown) => (await ask(body)).json();

/** Stands in for the geocoder, and keeps what it was asked. */
function mockGeocoder(answer: (url: URL, init: RequestInit) => Response | Promise<Response>) {
  const asked: { url: URL; init: RequestInit }[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    asked.push({ url: new URL(url), init });
    return answer(new URL(url), init);
  });
  return asked;
}
const nobody = () => mockGeocoder(() => Promise.reject(new Error("nobody should have been asked")));

const place = (address: object, lat = "45.5287", lon = "-122.6838") => ({
  lat,
  lon,
  display_name: "12 Elm Street, Somewhere",
  address: { road: "Elm Street", house_number: "12", ...address, country: "United States" },
});
const SILVER_LAKE = AREAS.find(({ label }) => label === "Silver Lake");
const PEARL = place({ neighbourhood: "Pearl District", city: "Portland", county: "Multnomah County", state: "Oregon" });

beforeAll(async () => {
  process.env.TURSO_DATABASE_URL = `file:${databasePath}`;
  process.env.TURSO_AUTH_TOKEN = "";
  await promisify(execFile)(process.execPath, ["scripts/migrate.mjs"], { env: process.env });
  client = createClient({ url: `file:${databasePath}` });
  for (const status of ["pending", "completed", "cancelled"]) {
    await client.execute({
      sql: "insert into invites (id, token, sender_id, recipient_name, recipient_email, status) values (?, ?, 'sender-1', 'Alex', '', ?)",
      args: [`${status}-invite`, `${status}-token`, status],
    });
  }
  ({ POST } = await import("../src/app/api/areas/route"));
});

afterAll(async () => {
  client.close();
  const { getDbClient } = await import("./db");
  getDbClient().close();
  await rm(databasePath, { force: true });
});

describe.sequential("looking up an area", () => {
  let logged: string[];

  beforeEach(async () => {
    await client.batch(["delete from place_cache", "delete from service_budgets"]);
    who.userId = "sender-1";
    logged = [];
    for (const level of ["log", "warn", "error"] as const) {
      vi.spyOn(console, level).mockImplementation((line: string) => {
        logged.push(line);
      });
    }
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  describe("by name", () => {
    it("knows the built-in ones without asking anybody", async () => {
      const asked = nobody();
      expect(await areasFor({ q: " silver " })).toEqual({ areas: [SILVER_LAKE] });
      expect((await areasFor({ q: "s" })).areas).toHaveLength(5);
      expect(asked).toEqual([]);
    });

    it("asks the geocoder about anywhere else, and says which one it is", async () => {
      const asked = mockGeocoder(() =>
        Response.json([
          PEARL,
          place({ city: "Springfield", state: "Illinois" }, "39.7990", "-89.6440"),
          place({ hamlet: "Pearl", county: "Wise County", state: "Texas" }, "33.1", "-97.6"),
        ]),
      );
      expect(await areasFor({ q: "Pearl District" })).toEqual({
        areas: [
          { label: "Pearl District, Portland", lat: 45.53, lng: -122.68 },
          { label: "Springfield, Illinois", lat: 39.8, lng: -89.64 },
          { label: "Pearl, Texas", lat: 33.1, lng: -97.6 },
        ],
      });
      const [{ url, init }] = asked;
      expect(url.origin + url.pathname).toBe("https://nominatim.openstreetmap.org/search");
      expect(Object.fromEntries(url.searchParams)).toEqual({
        format: "json",
        q: "Pearl District",
        featureType: "settlement",
        limit: "10",
        addressdetails: "1",
        "accept-language": "en",
      });
      expect(init.headers).toEqual({ "User-Agent": "CutelyAsk/1.0" });
    });

    it("leaves out states and counties, says nothing twice, and stops at five", async () => {
      const town = (name: string) => place({ town: name, state: "Oregon" });
      mockGeocoder(() =>
        Response.json([
          place({ state: "Oregon" }),
          place({ county: "Lane County", state: "Oregon" }),
          PEARL,
          PEARL,
          ...["Ashland", "Bend", "Canby", "Dallas", "Estacada", "Florence"].map(town),
        ]),
      );
      const { areas } = await areasFor({ q: "oregon" });
      expect(areas.map(({ label }: { label: string }) => label)).toEqual([
        "Pearl District, Portland",
        "Ashland, Oregon",
        "Bend, Oregon",
        "Canby, Oregon",
        "Dallas, Oregon",
      ]);
    });

    it("waits for three letters before asking anybody", async () => {
      const asked = nobody();
      expect(await areasFor({ q: "zq" })).toEqual({ areas: [] });
      expect(asked).toEqual([]);
    });

    it("keeps an answer for a month, without keeping what was typed", async () => {
      const asked = mockGeocoder(() => Response.json([PEARL]));
      const first = await areasFor({ q: "12 Elm Street, Portland" });
      who.userId = "sender-2";
      expect(await areasFor({ q: "12 elm street, portland" })).toEqual(first);
      expect(asked).toHaveLength(1);

      const { rows } = await client.execute("select cache_key, results, expires_at from place_cache");
      expect(rows).toHaveLength(1);
      const days = (Date.parse(rows[0].expires_at as string) - Date.now()) / (24 * 60 * 60 * 1000);
      expect(days).toBeGreaterThan(29.9);
      expect(days).toBeLessThanOrEqual(30);
      expect(JSON.stringify(rows)).not.toMatch(/elm/i);
    });

    it("keeps that there's nothing by that name", async () => {
      const asked = mockGeocoder(() => Response.json([]));
      expect(await areasFor({ q: "qqqq" })).toEqual({ areas: [] });
      expect(await areasFor({ q: "qqqq" })).toEqual({ areas: [] });
      expect(asked).toHaveLength(1);
    });
  });

  describe("by where they are", () => {
    it("names a built-in one nearby without asking anybody", async () => {
      const asked = nobody();
      expect(await areasFor({ lat: 34.0951234, lng: -118.2659876 })).toEqual({ areas: [SILVER_LAKE] });
      expect(asked).toEqual([]);
    });

    it("asks about anywhere else with rounded numbers, and never answers with a street", async () => {
      const asked = mockGeocoder(() => Response.json(PEARL));
      expect(await areasFor({ lat: 45.5271234, lng: -122.6819876 })).toEqual({
        areas: [{ label: "Pearl District, Portland", lat: 45.53, lng: -122.68 }],
      });
      expect(asked[0].url.pathname).toBe("/reverse");
      expect(Object.fromEntries(asked[0].url.searchParams)).toMatchObject({ lat: "45.53", lon: "-122.68", zoom: "14" });

      // Someone a few streets away shares the answer.
      expect((await areasFor({ lat: 45.5312, lng: -122.6791 })).areas).toHaveLength(1);
      expect(asked).toHaveLength(1);
    });

    it("has no name for the middle of the sea", async () => {
      mockGeocoder(() => Response.json({ error: "Unable to geocode" }));
      expect(await areasFor({ lat: 0, lng: -30 })).toEqual({ areas: [] });
    });
  });

  describe("when the geocoder lets us down", () => {
    const TYPED = "Pearl District";

    it("says so, and tries again the next time", async () => {
      for (const broken of [
        () => new Response("Too many requests", { status: 429 }),
        () => new Response(`<html>${TYPED}</html>`),
        () => Promise.reject(new TypeError("fetch failed")),
      ]) {
        mockGeocoder(broken);
        const response = await ask({ q: TYPED });
        expect(response.status).toBe(503);
        expect(await response.json()).toEqual({ message: "We couldn't look that up just now. Try again in a minute." });
        expect((await ask({ lat: 45.5271, lng: -122.6819 })).status).toBe(503);
      }
      mockGeocoder(() => Response.json([PEARL]));
      expect((await areasFor({ q: TYPED })).areas).toHaveLength(1);
    });

    it("gives up after eight seconds", async () => {
      const limits: number[] = [];
      vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
        limits.push(ms);
        return AbortSignal.abort(new DOMException("Too slow", "TimeoutError"));
      });
      mockGeocoder((_, { signal }) => Promise.reject(signal!.reason));
      expect((await ask({ q: TYPED })).status).toBe(503);
      expect(limits).toEqual([8000]);
    });

    it("logs what broke, and nothing about them", async () => {
      who.userId = null;
      mockGeocoder(() => new Response(`${TYPED}, 12 Elm Street`));
      await ask({ q: TYPED, token: "pending-token" });
      await ask({ lat: 45.5271, lng: -122.6819, token: "pending-token" });
      mockGeocoder(() => new Response(TYPED, { status: 403 }));
      await ask({ q: TYPED, token: "pending-token" });
      expect(logged.map((line) => JSON.parse(line))).toEqual([
        { event: "area_search_failed", reason: "unreachable", route: "geocoder", error: "SyntaxError" },
        { event: "area_search_failed", reason: "unreachable", route: "geocoder", error: "SyntaxError" },
        { event: "area_search_failed", reason: "refused", route: "geocoder" },
      ]);
    });
  });

  describe("who may ask", () => {
    it("lets in someone without an account while the ask they got is open", async () => {
      who.userId = null;
      expect((await areasFor({ q: "silver", token: "pending-token" })).areas).toHaveLength(1);
    });

    it("turns away a wrong, used-up or missing token before looking anything up", async () => {
      who.userId = null;
      const asked = nobody();
      for (const token of ["wrong-token", "completed-token", "cancelled-token", "", "pending-token ", 7, null, undefined]) {
        const response = await ask({ q: "Pearl District", token });
        expect(response.status, String(token)).toBe(401);
        expect(await response.json()).toEqual({ message: "Open the link you were sent again, or sign in." });
      }
      expect((await ask("not json")).status).toBe(401);
      expect(asked).toEqual([]);
    });

    it("stops one caller after 120 in an hour, and nobody else", async () => {
      nobody();
      who.userId = null;
      const statuses = new Set<number>();
      for (let i = 0; i < 120; i += 1) statuses.add((await ask({ q: "silver", token: "pending-token" })).status);
      expect([...statuses]).toEqual([200]);

      const response = await ask({ q: "silver", token: "pending-token" });
      expect(response.status).toBe(429);
      expect(await response.json()).toEqual({ message: "That's a lot of looking around. Try again in a little while." });
      who.userId = "sender-1";
      expect((await ask({ q: "silver" })).status).toBe(200);

      // The limit is kept in the database, so it mustn't hold the key to the ask.
      const { rows } = await client.execute("select key, subject_id from service_budgets");
      expect(JSON.stringify(rows)).not.toContain("pending-token");
    });
  });

  it("refuses what it can't read, without counting it", async () => {
    const asked = nobody();
    const nonsense = [
      {},
      { q: "   " },
      { q: 90028 },
      { q: "a".repeat(81) },
      { lat: 34 },
      { lat: "34", lng: "-118" },
      { lat: 91, lng: 0 },
      { lat: 0, lng: -181 },
      "not json",
      "null",
      "[]",
    ];
    for (const body of nonsense) {
      const response = await ask(body);
      expect(response.status, JSON.stringify(body)).toBe(400);
      expect(await response.json()).toEqual({ message: "Type a neighborhood or a town." });
    }
    const tooLong = await ask({ q: "a".repeat(1000) });
    expect(tooLong.status).toBe(413);
    expect(await tooLong.json()).toEqual({ message: "That's too long. A neighborhood or a town is enough." });
    expect(asked).toEqual([]);
    expect((await client.execute("select * from service_budgets")).rows).toEqual([]);
  });
});

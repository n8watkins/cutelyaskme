import { execFile } from "node:child_process";
import { rm } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const databasePath = path.join(process.cwd(), `.place-cache-${process.pid}.db`);
let cache: typeof import("./place-cache");

beforeAll(async () => {
  process.env.TURSO_DATABASE_URL = `file:${databasePath}`;
  process.env.TURSO_AUTH_TOKEN = "";
  await promisify(execFile)(process.execPath, ["scripts/migrate.mjs"], { env: process.env });
  cache = await import("./place-cache");
});

afterAll(async () => {
  const { getDbClient } = await import("./db");
  getDbClient().close();
  await rm(databasePath, { force: true });
});

describe.sequential("a claim on an answer nobody has yet", () => {
  it("goes to one caller, until it's released", async () => {
    const claims = await Promise.all(Array.from({ length: 5 }, () => cache.cacheClaim("arcades", 10_000)));
    expect(claims.filter(Boolean)).toHaveLength(1);
    expect(await cache.cacheClaim("ramen", 10_000)).toBe(true);

    await cache.cacheRelease("arcades");
    expect(await cache.cacheClaim("arcades", 10_000)).toBe(true);
    expect(await cache.cacheClaim("ramen", 10_000)).toBe(false);
  });

  it("runs out by itself", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    expect(await cache.cacheClaim("karaoke", 10_000)).toBe(true);
    vi.setSystemTime(Date.now() + 9_000);
    expect(await cache.cacheClaim("karaoke", 10_000)).toBe(false);
    vi.setSystemTime(Date.now() + 1_000);
    expect(await cache.cacheClaim("karaoke", 10_000)).toBe(true);
    vi.useRealTimers();
  });

  it("isn't the answer itself", async () => {
    expect(await cache.cacheClaim("sushi", 10_000)).toBe(true);
    expect(await cache.cacheGet("sushi")).toBeUndefined();
    await cache.cacheSet("sushi", ["a place"], 10_000);
    await cache.cacheRelease("sushi");
    expect(await cache.cacheGet("sushi")).toEqual(["a place"]);
  });
});

import { createClient, type Client } from "@libsql/client";
import { execFile } from "node:child_process";
import { rm } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { getDbClient } from "./db";
import { POST } from "../src/app/api/wishes/route";

const databasePath = path.join(
  process.cwd(),
  `.wishes-route-test-${process.pid}-${Math.random().toString(16).slice(2)}.db`,
);
const id = "3f2b8c1e-5a4d-4e6f-9a7b-1c2d3e4f5a6b";
const wish = { id, loved: ["tacos"], passed: ["books"], bestPart: null, gift: null, note: null };
let client: Client;

const save = async (body: unknown, from = "203.0.113.7") =>
  (await POST(new NextRequest("http://localhost/api/wishes", { method: "POST", headers: { "cf-connecting-ip": from }, body: JSON.stringify(body) }))).status;

beforeAll(async () => {
  // One hour for the whole file, so the limit can't start over halfway.
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-25T09:30:00Z") });
  process.env.TURSO_DATABASE_URL = `file:${databasePath}`;
  process.env.TURSO_AUTH_TOKEN = "";
  process.env.PLAN_CAPABILITY_SECRET = "wishes-secret-with-at-least-thirty-two-bytes";
  await promisify(execFile)(process.execPath, ["scripts/migrate.mjs"], { env: process.env });
  client = createClient({ url: `file:${databasePath}` });
});

afterAll(async () => {
  vi.useRealTimers();
  client.close();
  getDbClient().close();
  await Promise.all(["", "-shm", "-wal"].map((suffix) => rm(`${databasePath}${suffix}`, { force: true })));
});

describe.sequential("saving a wish", () => {
  it("keeps one row per visit, with the latest answers", async () => {
    expect(await save(wish)).toBe(204);
    expect(await save({ ...wish, gift: "locket", note: "Roller skating / A night market" })).toBe(204);
    const { rows } = await client.execute("SELECT * FROM date_wishes");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id, loved: '["tacos"]', gift: "locket", note: "Roller skating / A night market" });
  });

  it("never writes down where a visitor came from", async () => {
    // The same visitor an hour later, and then with another secret. Each time it has to be a new code.
    vi.setSystemTime(new Date("2026-12-25T10:30:00Z"));
    expect(await save(wish)).toBe(204);
    process.env.PLAN_CAPABILITY_SECRET = "another-secret-with-at-least-thirty-two-bytes";
    expect(await save(wish)).toBe(204);

    const tables = await Promise.all(["service_budgets", "date_wishes"].map((table) => client.execute(`SELECT * FROM ${table}`)));
    expect(new Set(tables[0].rows.map((row) => row.subject_id)).size).toBe(3);
    expect(JSON.stringify(tables.map(({ rows }) => rows))).not.toContain("203.0.113");
  });

  it("counts one home connection as one visitor, however many addresses it has", async () => {
    expect(await save(wish, "2001:db8:1:2:aaaa::1")).toBe(204);
    await client.execute("UPDATE service_budgets SET count = limit_value");
    expect(await save(wish, "2001:db8:1:2:bbbb:0:0:9")).toBe(429);
    expect(await save(wish, "2001:db8:1:3::1")).toBe(204);
    expect(await save(wish, "2001:db8::1")).toBe(204);
  });

  it("says so when it can't save, and leaves the visitor's words out of the log", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await client.execute("DROP TABLE date_wishes");
    expect(await save({ ...wish, note: "a secret spot" }, "198.51.100.4")).toBe(503);
    expect(log).toHaveBeenCalledTimes(1);
    const line = String(log.mock.calls[0][0]);
    expect(JSON.parse(line)).toMatchObject({ event: "wish_not_saved", route: "/api/wishes", status: 503 });
    expect(line).toContain("no such table");
    expect(line).not.toContain("secret spot");
    log.mockRestore();
  });

  it("leaves a line in the log when it can't even check the limit", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await client.execute("DROP TABLE service_budgets");
    expect(await save(wish, "198.51.100.4")).toBe(429);
    expect(log).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(log.mock.calls[0][0]))).toMatchObject({ event: "rate_limit_failed", route: "wishes" });
    log.mockRestore();
  });
});

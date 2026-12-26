import { randomUUID } from "node:crypto";
import { inspect } from "node:util";
import { NextRequest } from "next/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// Whoever has the token of an invite can open it, so it never belongs in the
// logs. Drizzle's error quotes every value of a query that failed, and Next prints
// an error nobody caught. Every query fails here: this database has no tables.

vi.mock("@clerk/nextjs/server", () => ({ auth: async () => ({ userId: null }) }));

const TOKEN = randomUUID();
const post = (path: string, body: object) =>
  new NextRequest(`http://localhost${path}`, { method: "POST", body: JSON.stringify(body) });

describe.sequential("a link's token, when the database is down", () => {
  let logged: unknown[];
  const inTheLogs = () => inspect(logged, { depth: null });

  beforeAll(() => {
    process.env.TURSO_DATABASE_URL = "file::memory:";
    process.env.TURSO_AUTH_TOKEN = "";
  });
  afterAll(async () => {
    const { getDbClient } = await import("./db");
    getDbClient().close();
  });
  beforeEach(() => {
    logged = [];
    for (const level of ["log", "warn", "error"] as const) {
      vi.spyOn(console, level).mockImplementation((...line: unknown[]) => {
        logged.push(line);
      });
    }
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("stays out of the logs when someone looks up an area, and they hear that it didn't work", async () => {
    const { POST } = await import("../src/app/api/areas/route");
    const response = await POST(post("/api/areas", { q: "Eugene", token: TOKEN }));
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ message: "We couldn't look that up just now. Try again in a minute." });
    expect(inTheLogs()).toContain("no such table: invites");
    expect(inTheLogs()).not.toContain(TOKEN);
  });

  it("stays out of what the old planner's routes throw", async () => {
    const { POST } = await import("../src/app/api/plans/route");
    const { GET } = await import("../src/app/api/invites/redeem/route");
    const keep = (error: unknown) => logged.push(error);
    await POST(post("/api/plans", { inviteToken: TOKEN, timezone: "America/Los_Angeles" })).catch(keep);
    await GET(new NextRequest(`http://localhost/api/invites/redeem?token=${TOKEN}`)).catch(keep);
    expect(logged).toHaveLength(2);
    expect(inTheLogs()).toContain("no such table: invites");
    expect(inTheLogs()).not.toContain(TOKEN);
  });
});

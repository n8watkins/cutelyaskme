import { createClient } from "@libsql/client";
import { describe, expect, it, vi } from "vitest";

const client = createClient({ url: ":memory:" });
vi.mock("@/lib/db", () => ({ getDbClient: () => client }));

const { checkRateLimit, rateLimit } = await import("./rate-limit");

describe("rateLimit", () => {
  it("doesn't call it too many when it can't ask the database, but says no all the same", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    // An empty database: there is no service_budgets table to count in.
    expect(await checkRateLimit("invites:someone-private", 10, 60_000)).toBe(false);
    expect(await rateLimit("invites:someone-private", 10, 60_000)).toBe("unknown");
    expect(log).toHaveBeenCalledTimes(2);
    const line = String(log.mock.calls[0][0]);
    expect(JSON.parse(line)).toMatchObject({ event: "rate_limit_failed", route: "invites" });
    expect(line).not.toContain("someone-private");
    log.mockRestore();
  });
});

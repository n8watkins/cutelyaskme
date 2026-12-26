import { createClient } from "@libsql/client";
import { describe, expect, it, vi } from "vitest";

const client = createClient({ url: ":memory:" });
vi.mock("@/lib/db", () => ({ getDbClient: () => client }));

const { checkRateLimit } = await import("./rate-limit");

describe("checkRateLimit", () => {
  it("says no, and leaves a line in the log, when it can't ask the database", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    // An empty database: there is no service_budgets table to count in.
    expect(await checkRateLimit("invites:someone-private", 10, 60_000)).toBe(false);
    expect(log).toHaveBeenCalledTimes(1);
    const line = String(log.mock.calls[0][0]);
    expect(JSON.parse(line)).toMatchObject({ event: "rate_limit_failed", route: "invites" });
    expect(line).not.toContain("someone-private");
    log.mockRestore();
  });
});

import { describe, expect, it } from "vitest";
import { databaseErrorSummary } from "./log";

describe("databaseErrorSummary", () => {
  it("gives the reason behind a failed query, and none of its values", () => {
    const failed = new Error("Failed query: insert into asks values (?)\nparams: Sam,sam@example.com", {
      cause: new Error("SQLITE_BUSY: database is locked"),
    });
    expect(databaseErrorSummary(failed)).toBe("Error: SQLITE_BUSY: database is locked");
  });

  it("falls back to the error itself", () => {
    expect(databaseErrorSummary(new Error("SQLITE_BUSY: database is locked"))).toBe(
      "Error: SQLITE_BUSY: database is locked",
    );
    expect(databaseErrorSummary("odd")).toBe("odd");
  });
});

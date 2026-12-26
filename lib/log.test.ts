import { describe, expect, it } from "vitest";
import { databaseErrorSummary, pathOf } from "./log";

describe("pathOf", () => {
  it("leaves out what could open something", () => {
    expect(pathOf("https://example.com/plan/abc?code=secret")).toBe("/plan/abc");
    expect(pathOf("/invite/0b2f6b0e-5d5b?from=text")).toBe("/invite/[token]");
    expect(pathOf("/invite/0b2f6b0e-5d5b/opengraph-image")).toBe("/invite/[token]/opengraph-image");
  });
});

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

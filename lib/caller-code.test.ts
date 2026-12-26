import { describe, expect, it } from "vitest";
import { callerCode } from "./caller-code";

const NOW = Date.UTC(2027, 0, 2, 12, 30);
const codeFor = (address: string, now = NOW) =>
  callerCode(new Headers({ "cf-connecting-ip": address }), now);

describe("callerCode", () => {
  it("stays the same for an hour and never shows the address", () => {
    expect(codeFor("203.0.113.7")).toBe(codeFor("203.0.113.7", NOW + 20 * 60 * 1000));
    expect(codeFor("203.0.113.7")).not.toBe(codeFor("203.0.113.7", NOW + 60 * 60 * 1000));
    expect(codeFor("203.0.113.7")).not.toBe(codeFor("203.0.113.8"));
    expect(codeFor("203.0.113.7")).not.toContain("203");
  });

  it("counts a home's whole block of IPv6 addresses as one", () => {
    expect(codeFor("2001:db8:1:2:3:4:5:6")).toBe(codeFor("2001:db8:1:2::9"));
    expect(codeFor("2001:db8::1")).toBe(codeFor("2001:db8:0:0:5::"));
    expect(codeFor("2001:db8:1:2::9")).not.toBe(codeFor("2001:db8:1:3::9"));
  });

  it("only believes the header Cloudflare writes", () => {
    const spoofed = new Headers({ "x-forwarded-for": "203.0.113.7" });
    expect(callerCode(spoofed, NOW)).toBe(callerCode(new Headers(), NOW));
  });
});

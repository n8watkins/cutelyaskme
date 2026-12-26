import { createHmac } from "node:crypto";

const HOUR = 60 * 60 * 1000;

/**
 * Stands in for the address a request comes from, for limits on routes that need no
 * account: the limiter's rows are never deleted, and an address has no business in
 * them. The code changes every hour, and without the secret it leads nowhere.
 */
export function callerCode(headers: Headers, now = Date.now()): string {
  // Cloudflare sets this on every request. A visitor can write anything in the others.
  const from = headers.get("cf-connecting-ip") ?? "local";
  // A home IPv6 connection has a whole block of addresses to pick from, so the block counts as one.
  const block = from.includes(":")
    ? [...from.split("::")[0].split(":"), 0, 0, 0].slice(0, 4).join(":")
    : from;
  return createHmac("sha256", process.env.PLAN_CAPABILITY_SECRET ?? "")
    .update(`caller ${Math.floor(now / HOUR)} ${block}`)
    .digest("base64url");
}

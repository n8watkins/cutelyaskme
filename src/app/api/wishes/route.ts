import { createHmac } from "node:crypto";
import { sql } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { dateWishes } from "@/lib/db/schema";
import { errorSummary, logError } from "@/lib/log";
import { checkRateLimit } from "@/lib/rate-limit";
import { parseWish } from "@/lib/wishes";

// The landing page tells us what people want from a date. Anonymous: the
// visitor's address only ever becomes a code for the rate limit (visitorCode).

const MAX_BYTES = 4_000;
// A visitor sends a handful. Phones on one network can share an address.
const LIMIT = 120;
const WINDOW_MS = 60 * 60 * 1000;

/**
 * Stands in for the visitor's address, because the limiter's rows are never
 * deleted. It changes every hour, and without the secret it leads nowhere.
 */
function visitorCode(request: NextRequest): string {
  // Set by Cloudflare on every request. A visitor can write anything in the others.
  const from = request.headers.get("cf-connecting-ip") ?? "local";
  // A home IPv6 connection has a whole block of addresses to pick from, so the block counts as one.
  const block = from.includes(":") ? [...from.split("::")[0].split(":"), 0, 0, 0].slice(0, 4).join(":") : from;
  return createHmac("sha256", process.env.PLAN_CAPABILITY_SECRET ?? "")
    .update(`wishes ${Math.floor(Date.now() / WINDOW_MS)} ${block}`)
    .digest("base64url");
}

export async function POST(request: NextRequest) {
  const text = await request.text();
  if (text.length > MAX_BYTES) return NextResponse.json({ message: "Too long." }, { status: 413 });

  let body: unknown = null;
  try {
    body = JSON.parse(text);
  } catch {
    // Falls through to the 400 below.
  }
  const wish = parseWish(body);
  if (!wish) return NextResponse.json({ message: "That isn't a wish we understand." }, { status: 400 });

  if (!(await checkRateLimit(`wishes:${visitorCode(request)}`, LIMIT, WINDOW_MS))) {
    return NextResponse.json({ message: "That's plenty for now." }, { status: 429 });
  }

  try {
    await db
      .insert(dateWishes)
      .values(wish)
      .onConflictDoUpdate({ target: dateWishes.id, set: { ...wish, updatedAt: sql`(datetime('now'))` } });
  } catch (error) {
    // Drizzle's own message is only the query. What went wrong is in the cause.
    const cause = error instanceof Error && error.cause ? error.cause : error;
    logError({ event: "wish_not_saved", reason: "database_error", route: "/api/wishes", status: 503, error: errorSummary(cause) });
    return NextResponse.json({ message: "Couldn't save that just now." }, { status: 503 });
  }
  return new NextResponse(null, { status: 204 });
}

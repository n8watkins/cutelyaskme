import { sql } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { dateWishes } from "@/lib/db/schema";
import { checkRateLimit } from "@/lib/rate-limit";
import { parseWish } from "@/lib/wishes";

// The landing page tells us what people want from a date. Anonymous: the
// address is used for the rate limit and never stored with the wish.

const MAX_BYTES = 4_000;
// A visitor sends a handful. Phones on one network can share an address.
const LIMIT = 120;
const WINDOW_MS = 60 * 60 * 1000;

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

  // Set by Cloudflare on every request. A visitor can write anything in the others.
  const from = request.headers.get("cf-connecting-ip") ?? "local";
  if (!(await checkRateLimit(`wishes:${from}`, LIMIT, WINDOW_MS))) {
    return NextResponse.json({ message: "That's plenty for now." }, { status: 429 });
  }

  try {
    await db
      .insert(dateWishes)
      .values(wish)
      .onConflictDoUpdate({ target: dateWishes.id, set: { ...wish, updatedAt: sql`(datetime('now'))` } });
  } catch {
    return NextResponse.json({ message: "Couldn't save that just now." }, { status: 503 });
  }
  return new NextResponse(null, { status: 204 });
}

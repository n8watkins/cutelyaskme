import { auth } from "@clerk/nextjs/server";
import { NextRequest, NextResponse } from "next/server";
import { areasAt, openInviteId, searchAreas } from "@/lib/area-search";
import { callerCode } from "@/lib/caller-code";
import { errorSummary, logError } from "@/lib/log";
import { rateLimit } from "@/lib/rate-limit";

// "Roughly where are you coming from?" Someone answering an ask has no account,
// so the token of an open ask lets them in too. Nothing they type is logged.

const MAX_BODY = 1_000;
const MAX_TYPED = 80;
const HOUR = 60 * 60 * 1000;
// Looking up is a tap on a button, so twenty is plenty for someone who tries a few
// spellings, and sixty leaves room for a whole café behind one address.
const LOOKS_PER_PERSON = 20;
const LOOKS_PER_CONNECTION = 60;

const refuse = (status: number, message: string) => NextResponse.json({ message }, { status });
const couldNotLook = () => refuse(503, "We couldn't look that up just now. Try again in a minute.");

export async function POST(request: NextRequest) {
  const text = await request.text();
  if (text.length > MAX_BODY) return refuse(413, "That's too long. A neighborhood or a town is enough.");

  let body: Record<string, unknown> | null = null;
  try {
    body = JSON.parse(text);
  } catch {
    // Refused below, like anything else we can't read.
  }
  const { q, lat, lng, token } = body ?? {};

  const { userId } = await auth();
  let caller = userId;
  if (!caller && typeof token === "string") {
    try {
      caller = await openInviteId(token);
    } catch (error) {
      logError({ event: "area_search_failed", reason: "database_error", route: "/api/areas", error: errorSummary(error) });
      return couldNotLook();
    }
  }
  if (!caller) return refuse(401, "Open the link you were sent again, or sign in.");

  const typed = typeof q === "string" ? q.trim() : "";
  const point =
    typeof lat === "number" && typeof lng === "number" && Math.abs(lat) <= 90 && Math.abs(lng) <= 180
      ? { lat, lng }
      : null;
  if ((!typed && !point) || typed.length > MAX_TYPED) return refuse(400, "Type a neighborhood or a town.");

  let limit = await rateLimit(`areas:${caller}`, LOOKS_PER_PERSON, HOUR);
  if (limit === "allowed") {
    limit = await rateLimit(`areas-caller:${callerCode(request.headers)}`, LOOKS_PER_CONNECTION, HOUR);
  }
  if (limit === "unknown") return couldNotLook();
  if (limit === "too many") return refuse(429, "That's a lot of looking around. Try again in a little while.");

  const areas = point && !typed ? await areasAt(point) : await searchAreas(typed);
  if (!areas) return couldNotLook();
  return NextResponse.json({ areas });
}

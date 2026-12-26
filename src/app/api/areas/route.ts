import { auth } from "@clerk/nextjs/server";
import { NextRequest, NextResponse } from "next/server";
import { areasAt, openInviteId, searchAreas } from "@/lib/area-search";
import { errorSummary, logError } from "@/lib/log";
import { checkRateLimit } from "@/lib/rate-limit";

// "Roughly where are you coming from?" Someone answering an ask has no account,
// so the token of an open ask lets them in too. Nothing they type is logged.

const MAX_BODY = 1_000;
const MAX_TYPED = 80;
// Plenty for someone who tries a few spellings, even if a screen asks as they type.
const LIMIT = 120;
const WINDOW_MS = 60 * 60 * 1000;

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

  if (!(await checkRateLimit(`areas:${caller}`, LIMIT, WINDOW_MS))) {
    return refuse(429, "That's a lot of looking around. Try again in a little while.");
  }

  const areas = point && !typed ? await areasAt(point) : await searchAreas(typed);
  if (!areas) return couldNotLook();
  return NextResponse.json({ areas });
}

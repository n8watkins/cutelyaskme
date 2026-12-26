import { auth } from "@clerk/nextjs/server";
import { NextRequest, NextResponse } from "next/server";
import { parseNewAsk, readBody } from "@/lib/ask-input";
import { createAsk } from "@/lib/asks";
import { databaseErrorSummary, logError } from "@/lib/log";
import { checkRateLimit } from "@/lib/rate-limit";

export async function POST(request: NextRequest) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ message: "Sign in to send your ask." }, { status: 401 });
  }

  const read = parseNewAsk(await readBody(request), new Date());
  if (!read) {
    return NextResponse.json(
      { message: "Something on the card doesn't look right. Check the names and the times, then try again." },
      { status: 400 },
    );
  }

  // One count for both kinds of invite, so this can't be a way around the older limit.
  if (!(await checkRateLimit(`invites:${userId}`, 10, 60 * 60 * 1000))) {
    return NextResponse.json({ message: "That's a lot of asks for one hour. Try again later." }, { status: 429 });
  }

  try {
    return NextResponse.json(await createAsk(userId, read.ask, read.timeZone));
  } catch (error) {
    logError({
      event: "ask_not_saved",
      reason: "database_error",
      route: "/api/asks",
      error: databaseErrorSummary(error),
    });
    return NextResponse.json({ message: "We couldn't save your ask. Try again in a moment." }, { status: 500 });
  }
}

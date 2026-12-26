import { auth } from "@clerk/nextjs/server";
import { NextRequest, NextResponse } from "next/server";
import { afterResponse } from "@/lib/after-response";
import { parseDateChoice, readBody } from "@/lib/ask-input";
import { isStillToCome } from "@/lib/ask-plan";
import { askState, CANNOT_PLAN, findAsk, setDate } from "@/lib/asks";
import { applyChoice } from "@/lib/flow/plan";
import { databaseErrorSummary, logError } from "@/lib/log";
import { deliverPlanNotificationJobs } from "@/lib/notification-delivery";
import {
  NOTIFICATION_QUEUE_INITIAL_DELAY_SECONDS,
  scheduleNotificationDelivery,
} from "@/lib/notification-queue";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ message: "Sign in to set this date." }, { status: 401 });
  }

  const { id } = await params;
  const saved = await findAsk(id);
  if (!saved || saved.invite.senderId !== userId) {
    return NextResponse.json({ message: "We can't find that ask." }, { status: 404 });
  }
  const state = askState(saved);
  if (state !== "yes") return NextResponse.json({ message: CANNOT_PLAN[state] }, { status: 409 });

  const read = parseDateChoice(await readBody(request));
  if (!read) {
    return NextResponse.json(
      { message: "Something in that plan doesn't look right. Pick it again and try once more." },
      { status: 400 },
    );
  }

  // Built again from what we saved, so a browser can only choose what was on offer.
  const { half, plans: made, answer, timezone: timeZone } = saved.ask;
  const plan =
    half && made && applyChoice(made.plans, read.choice, { timeZone, asker: half, asked: answer! });
  if (!plan) {
    return NextResponse.json(
      { message: "That plan isn't on offer anymore. Have another look at your plans." },
      { status: 409 },
    );
  }
  if (!isStillToCome(plan, timeZone, new Date())) {
    return NextResponse.json(
      { message: "That start has already gone by. Pick a later one, or get new plans." },
      { status: 409 },
    );
  }

  let planId: string | null;
  try {
    planId = await setDate(saved, plan, read.mode);
  } catch (error) {
    logError({
      event: "ask_date_not_set",
      reason: "database_error",
      route: "/api/asks/[id]/date",
      error: databaseErrorSummary(error),
    });
    return NextResponse.json({ message: "We couldn't set the date just now. Try again in a moment." }, { status: 500 });
  }
  if (!planId) {
    return NextResponse.json(
      { message: "This ask changed while you were choosing. Reload the page to see where it is." },
      { status: 409 },
    );
  }

  await scheduleNotificationDelivery({
    idempotencyKey: `plan-ready:${planId}`,
    reason: "new",
    delaySeconds: NOTIFICATION_QUEUE_INITIAL_DELAY_SECONDS,
  });
  afterResponse(async () => {
    await deliverPlanNotificationJobs(planId, "plan_ready").catch(() => null);
  });
  return NextResponse.json({ planId });
}

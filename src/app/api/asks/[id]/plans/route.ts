import { auth } from "@clerk/nextjs/server";
import { NextRequest, NextResponse } from "next/server";
import { parseHalf, readBody } from "@/lib/ask-input";
import { askState, CANNOT_PLAN, findOwnAsk, savePlans } from "@/lib/asks";
import { tooFarApart } from "@/lib/flow/places";
import { draftPlans, finishPlans } from "@/lib/flow/plan";
import { databaseErrorSummary, logError } from "@/lib/log";
import { lookUp } from "@/lib/place-search";
import { dateKeyInTimeZone, minuteInTimeZone } from "@/lib/plan-time";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ message: "Sign in to plan this date." }, { status: 401 });
  }

  const { id } = await params;
  const saved = await findOwnAsk(id, userId);
  if (!saved) {
    return NextResponse.json({ message: "We can't find that ask." }, { status: 404 });
  }
  const state = askState(saved);
  if (state !== "yes") return NextResponse.json({ message: CANNOT_PLAN[state] }, { status: 409 });

  const timeZone = saved.ask.timezone;
  const now = new Date();
  const today = dateKeyInTimeZone(now, timeZone)!;
  const half = parseHalf(await readBody(request), today);
  if (!half) {
    return NextResponse.json(
      { message: "Something there doesn't look right. Check your ideas, your times and where you're coming from." },
      { status: 400 },
    );
  }

  const { answer } = saved.ask;
  // Forgotten once every day they picked has gone by.
  if (!answer?.area) return NextResponse.json({ message: CANNOT_PLAN.late }, { status: 409 });
  // Before any look-up is paid for: the middle of two cities is nowhere anyone would go.
  if (tooFarApart(half.area, answer.area)) {
    return NextResponse.json({ message: CANNOT_PLAN.apart }, { status: 409 });
  }
  const draft = draftPlans({
    today,
    minute: minuteInTimeZone(now, timeZone)!,
    timeZone,
    asker: half,
    asked: { ...answer, area: answer.area },
  });

  try {
    const { places, outOfBudget, failed } = await lookUp(draft.searches, userId);
    const foundNothing = Object.values(places).every((found) => found.length === 0);
    if (draft.searches.length > 0 && foundNothing) {
      if (outOfBudget) {
        return NextResponse.json(
          { message: "That's all the places we can look up for now. Try again tomorrow." },
          { status: 429 },
        );
      }
      if (failed.length === draft.searches.length) {
        return NextResponse.json(
          { message: "We couldn't look up any places just now. Try again in a few minutes." },
          { status: 503 },
        );
      }
    }

    const { plans, leftOut } = finishPlans(draft, places, failed);
    // Every round counts from plan-1 again. With its time in the id, a plan from an
    // earlier round can't be taken for one on another day.
    const made = { plans: plans.map((plan) => ({ ...plan, id: `${plan.id}/${plan.time}` })), leftOut };
    if (!(await savePlans(id, half, made))) {
      return NextResponse.json({ message: CANNOT_PLAN.set }, { status: 409 });
    }
    return NextResponse.json(made);
  } catch (error) {
    logError({
      event: "ask_plans_failed",
      reason: "unexpected_error",
      route: "/api/asks/[id]/plans",
      error: databaseErrorSummary(error),
    });
    return NextResponse.json({ message: "We couldn't finish your plans. Try again in a moment." }, { status: 500 });
  }
}

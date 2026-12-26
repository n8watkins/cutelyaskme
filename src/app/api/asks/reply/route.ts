import { auth } from "@clerk/nextjs/server";
import { NextRequest, NextResponse } from "next/server";
import { afterResponse } from "@/lib/after-response";
import { parseReply, parseToken, readBody } from "@/lib/ask-input";
import { askState, findAskByToken, saveReply } from "@/lib/asks";
import { callerCode } from "@/lib/caller-code";
import { databaseErrorSummary, logError } from "@/lib/log";
import { deliverInviteNotificationJobs } from "@/lib/notification-delivery";
import {
  NOTIFICATION_QUEUE_INITIAL_DELAY_SECONDS,
  scheduleNotificationDelivery,
} from "@/lib/notification-queue";
import { dateKeyInTimeZone } from "@/lib/plan-time";
import { rateLimit } from "@/lib/rate-limit";

const HOUR = 60 * 60 * 1000;
// One reply takes one request. The rest is room for a bad connection, and for a
// whole café behind one address.
const TRIES_PER_CALLER = 30;
const TRIES_PER_ASK = 20;

const unreadable = () =>
  NextResponse.json(
    { message: "Something in that answer doesn't look right. Check it, especially the times, and try again." },
    { status: 400 },
  );
const tooManyTries = () =>
  NextResponse.json({ message: "That's a lot of tries. Give it an hour, then try again." }, { status: 429 });
const notSaved = (status: number) =>
  NextResponse.json({ message: "We couldn't save that just now. Try again in a moment." }, { status });
const alreadyAnswered = () =>
  NextResponse.json({ message: "This ask already has an answer." }, { status: 409 });

// The link is the key: whoever has it may answer, with or without an account.
export async function POST(request: NextRequest) {
  const byCaller = await rateLimit(`ask-reply-caller:${callerCode(request.headers)}`, TRIES_PER_CALLER, HOUR);
  if (byCaller !== "allowed") return byCaller === "unknown" ? notSaved(503) : tooManyTries();

  const body = await readBody(request);
  const token = parseToken(body);
  if (!token) return unreadable();
  const saved = await findAskByToken(token);
  if (!saved) {
    return NextResponse.json(
      { message: "We can't find that ask. Check that you have the whole link." },
      { status: 404 },
    );
  }

  const { userId } = await auth();
  if (userId === saved.invite.senderId) {
    return NextResponse.json({ message: "This is your own ask, so the answer has to come from them." }, { status: 403 });
  }
  if (askState(saved) !== "waiting") return alreadyAnswered();

  const id = saved.invite.id;
  const byAsk = await rateLimit(`ask-reply:${id}`, TRIES_PER_ASK, HOUR);
  if (byAsk !== "allowed") return byAsk === "unknown" ? notSaved(503) : tooManyTries();

  const reply = parseReply(body, dateKeyInTimeZone(new Date(), saved.ask.timezone)!);
  if (!reply) return unreadable();

  try {
    if (!(await saveReply(id, reply, userId))) return alreadyAnswered();
  } catch (error) {
    logError({
      event: "ask_reply_not_saved",
      reason: "database_error",
      route: "/api/asks/reply",
      error: databaseErrorSummary(error),
    });
    return notSaved(500);
  }

  const kind = "answer" in reply ? "ask_answered" : "ask_declined";
  await scheduleNotificationDelivery({
    idempotencyKey: `ask-reply:${id}`,
    reason: "new",
    delaySeconds: NOTIFICATION_QUEUE_INITIAL_DELAY_SECONDS,
  });
  afterResponse(async () => {
    await deliverInviteNotificationJobs(id, kind).catch(() => null);
  });
  return NextResponse.json({ ok: true });
}

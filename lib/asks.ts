import type { InStatement, InValue, Transaction } from "@libsql/client";
import { desc, eq, or, type SQL } from "drizzle-orm";
import { MAX_DAYS_AHEAD, type Reply } from "./ask-input";
import { isStillToCome, planAsRows } from "./ask-plan";
import { db, getDbClient } from "./db";
import { asks, datePlans, invites, planStops } from "./db/schema";
import type { Answer, Ask, AskerHalf, LeftOut, Plan } from "./flow/types";
import { isAhead, nowIn } from "./flow/times";
import { dateView, isOver, type AskedView, type AskerView, type DateMode, type Made } from "./flow/views";
import { databaseErrorSummary } from "./log";
import { enqueueInviteNotification, enqueuePlanNotifications } from "./notification-outbox";

// Asks and answers in the database. What each side may be told about them is
// decided here, in askerView and askedView (docs/ask-flow.md, "Who sees what").

export type SavedAsk = {
  invite: typeof invites.$inferSelect;
  ask: typeof asks.$inferSelect;
  /** The date that came of it, for the rest of the app. */
  plan: { id: string; canceledAt: string | null } | null;
};

/**
 * The card's own id keeps it one ask, however often it's sent: the answer to the first
 * try can get lost on the way.
 */
export async function createAsk(
  senderId: string,
  ask: Ask,
  timeZone: string,
  cardId: string = crypto.randomUUID(),
): Promise<{ id: string; token: string }> {
  let made = { id: cardId, token: crypto.randomUUID() };
  await allOrNothing(async (transaction) => {
    const { rows } = await transaction.execute({
      sql: "SELECT token, sender_id FROM invites WHERE id = ?",
      args: [cardId],
    });
    if (rows[0]?.sender_id === senderId) {
      made = { id: cardId, token: String(rows[0].token) };
      return false;
    }
    // Sent before from another account on the same phone.
    if (rows[0]) made = { ...made, id: crypto.randomUUID() };
    // No email address: the asker sends the link themselves.
    await transaction.execute(
      statement(db.insert(invites).values({ ...made, senderId, recipientName: ask.to, recipientEmail: "" })),
    );
    await transaction.execute(
      statement(
        db
          .insert(asks)
          .values({ inviteId: made.id, fromName: ask.from, look: ask.look, times: ask.times, timezone: timeZone }),
      ),
    );
    return true;
  });
  return made;
}

export function findAsk(id: string): Promise<SavedAsk | null> {
  return find(eq(invites.id, id));
}

/** An ask, for whoever sent it. It doesn't exist for anyone else. */
export async function findOwnAsk(id: string, userId: string): Promise<SavedAsk | null> {
  const saved = await findAsk(id);
  return saved?.invite.senderId === userId ? saved : null;
}

export function findAskByToken(token: string): Promise<SavedAsk | null> {
  return find(eq(invites.token, token));
}

async function find(which: SQL): Promise<SavedAsk | null> {
  try {
    const [saved] = await db
      .select({ invite: invites, ask: asks, plan: { id: datePlans.id, canceledAt: datePlans.canceledAt } })
      .from(asks)
      .innerJoin(invites, eq(invites.id, asks.inviteId))
      .leftJoin(datePlans, eq(datePlans.inviteId, asks.inviteId))
      .where(which)
      .limit(1);
    return saved ?? null;
  } catch (error) {
    // Drizzle's own error quotes the link's token, and an uncaught error ends up in the logs.
    throw new Error(`Could not read an ask. ${databaseErrorSummary(error)}`);
  }
}

/** How far an ask is, from as little of it as that takes. */
export function askState({
  invite,
  ask,
  plan,
}: {
  invite: Pick<SavedAsk["invite"], "status">;
  ask: Pick<SavedAsk["ask"], "answeredAt" | "declinedAt">;
  plan: { canceledAt: string | null } | null;
}): AskerView["state"] {
  if (plan?.canceledAt) return "off";
  if (invite.status === "completed") return "set";
  if (ask.declinedAt) return "no";
  return ask.answeredAt ? "yes" : "waiting";
}

/** They said yes, but every time they picked went by before it was a date. */
function isLate({ answer, timezone }: Pick<SavedAsk["ask"], "answer" | "timezone">, now: Date): boolean {
  const { today, minute } = nowIn(timezone, now);
  return !!answer && !answer.times.some((time) => isAhead(time, today, minute));
}

/** Its date has been. From then on it's a memory, and lives on the plan page. */
export function isMemory(saved: SavedAsk, now: Date): boolean {
  const { chosen, timezone } = saved.ask;
  if (askState(saved) !== "set" || !chosen) return false;
  return isOver(dateView(chosen.plan, "asker", chosen.mode), nowIn(timezone, now));
}

/** Everything someone asked, and everything they answered while signed in, newest first. */
export async function listAsks(userId: string, now = new Date()) {
  const rows = await db
    .select({
      invite: {
        id: invites.id,
        token: invites.token,
        senderId: invites.senderId,
        recipientName: invites.recipientName,
        status: invites.status,
      },
      ask: {
        fromName: asks.fromName,
        look: asks.look,
        answeredAt: asks.answeredAt,
        declinedAt: asks.declinedAt,
        answer: asks.answer,
        timezone: asks.timezone,
      },
      plan: { id: datePlans.id, canceledAt: datePlans.canceledAt },
    })
    .from(asks)
    .innerJoin(invites, eq(invites.id, asks.inviteId))
    .leftJoin(datePlans, eq(datePlans.inviteId, asks.inviteId))
    .where(or(eq(invites.senderId, userId), eq(asks.answeredBy, userId)))
    .orderBy(desc(invites.createdAt));
  return rows.map(({ invite, ask, plan }) => {
    const state = askState({ invite, ask, plan });
    return {
      id: invite.id,
      token: invite.token,
      to: invite.recipientName,
      from: ask.fromName,
      look: ask.look,
      mine: invite.senderId === userId,
      state: state === "yes" && isLate(ask, now) ? ("late" as const) : state,
    };
  });
}

/** What to tell an asker who wants to plan when there is nothing to plan. */
export const CANNOT_PLAN = {
  waiting: "They haven't answered yet. We'll email you when they do.",
  no: "They can't make this one, so there is nothing to plan.",
  set: "This date is already set.",
  off: "This date was called off. Send a new ask for another day.",
  late: "The days they picked have gone by. Send a new ask for another day.",
  apart: "Even the middle is more than two hours away. If you'll be closer that day, change where you're coming from.",
} as const satisfies Record<Exclude<AskerView["state"], "yes"> | "late" | "apart", string>;

/** Everything the asker's page shows. */
export function askerView(saved: SavedAsk, now: Date): AskerView {
  const { invite, ask, plan } = saved;
  const state = askState(saved);
  return {
    id: invite.id,
    token: invite.token,
    ask: cardOf(saved),
    timeZone: ask.timezone,
    state,
    note: ask.declineNote ?? "",
    answer: ask.answer && withoutArea(ask.answer),
    made: state === "yes" ? madeOf(ask, now) : null,
    date: ask.chosen && dateView(ask.chosen.plan, "asker", ask.chosen.mode),
    planId: plan?.id ?? null,
  };
}

/** A new day has new look-ups, so what had to wait for them can be looked up again. */
function madeOf({ plans, half, plannedAt: at }: SavedAsk["ask"], now: Date): Made | null {
  if (!plans || !half || !at) return null;
  const day = (time: string) => time.slice(0, "2027-01-02".length);
  const isNew = day(at) === day(now.toISOString());
  const leftOut = plans.leftOut.map((left) => (left.why === "limit" && !isNew ? { ...left, why: "failed" as const } : left));
  return { plans: plans.plans, leftOut, half, at };
}

/** Everything the link shows. */
export function askedView(saved: SavedAsk, now: Date): AskedView {
  const { invite, ask } = saved;
  const yes = isLate(ask, now) ? "late" : "sent";
  const state = ({ waiting: "open", no: "no", yes, set: "set", off: "off" } as const)[askState(saved)];
  // A surprise is over once the date starts. One that was called off is kept.
  const started = state === "set" && !!ask.chosen && !isStillToCome(ask.chosen.plan, ask.timezone, now);
  return {
    token: invite.token,
    ask: cardOf(saved),
    timeZone: ask.timezone,
    state,
    picks: ask.answer?.picks ?? [],
    date: ask.chosen && dateView(ask.chosen.plan, "asked", started ? "share" : ask.chosen.mode),
  };
}

function cardOf({ invite, ask }: SavedAsk): Ask {
  return { to: invite.recipientName, from: ask.fromName, look: ask.look, times: ask.times };
}

/** Copied by name, so anything we ask for later stays private until it is added here. */
function withoutArea({ picks, times, reach, needs, note }: Omit<Answer, "area">): Omit<Answer, "area"> {
  return { picks, times, reach, needs, note };
}

const IS_PENDING = `EXISTS (
  SELECT 1 FROM invites WHERE invites.id = asks.invite_id AND invites.status = 'pending'
)`;

/** Keeps what the asked person said. False when a reply was in already: one counts. */
export function saveReply(inviteId: string, reply: Reply, userId: string | null): Promise<boolean> {
  const now = new Date().toISOString();
  const isOpen = `invite_id = ? AND answered_at IS NULL AND declined_at IS NULL AND ${IS_PENDING}`;
  return allOrNothing(async (transaction) => {
    if ("answer" in reply) {
      const saved = await transaction.execute({
        sql: `UPDATE asks SET answer = ?, answered_at = ?, answered_by = ? WHERE ${isOpen}`,
        args: [JSON.stringify(reply.answer), now, userId, inviteId],
      });
      if (saved.rowsAffected !== 1) return false;
      await enqueueInviteNotification(transaction, inviteId, "ask_answered");
      return true;
    }

    const saved = await transaction.execute({
      sql: `UPDATE asks SET declined_at = ?, decline_note = ? WHERE ${isOpen}`,
      args: [now, reply.note, inviteId],
    });
    if (saved.rowsAffected !== 1) return false;
    await transaction.execute({
      sql: "UPDATE invites SET status = 'cancelled' WHERE id = ?",
      args: [inviteId],
    });
    await enqueueInviteNotification(transaction, inviteId, "ask_declined");
    return true;
  });
}

/** Keeps the plans, in place of any older ones, and the clock they go by. Null once the date is set. */
export async function savePlans(
  inviteId: string,
  half: AskerHalf,
  { plans, leftOut }: { plans: Plan[]; leftOut: LeftOut[] },
  timeZone: string,
): Promise<Made | null> {
  const at = new Date().toISOString();
  const saved = await allOrNothing(async (transaction) => {
    const kept = await transaction.execute({
      sql: `UPDATE asks SET half = ?, plans = ?, planned_at = ?, timezone = ?
        WHERE invite_id = ? AND answered_at IS NOT NULL AND ${IS_PENDING}`,
      args: [JSON.stringify(half), JSON.stringify({ plans, leftOut }), at, timeZone, inviteId],
    });
    return kept.rowsAffected === 1;
  });
  return saved ? { plans, leftOut, half, at } : null;
}

/**
 * Turns one of the plans into the date and gives its id. Null when the date was
 * set already, or when newer plans have been saved since this ask was read.
 */
export async function setDate(
  { invite, ask }: SavedAsk,
  plan: Plan,
  mode: DateMode,
): Promise<string | null> {
  const planId = crypto.randomUUID();
  const now = new Date().toISOString();
  const { columns, stops } = planAsRows(planId, plan);
  const onlyChosen: Plan = { ...plan, stops: plan.stops.map((stop) => ({ ...stop, others: [] })) };

  const won = await allOrNothing(async (transaction) => {
    const claimed = await transaction.execute({
      sql: "UPDATE invites SET status = 'completed' WHERE id = ? AND status = 'pending'",
      args: [invite.id],
    });
    if (claimed.rowsAffected !== 1) return false;
    // The date has its places now, so there is no more use for where they come from,
    // or for all the others, which say how far each one is from there.
    const kept = await transaction.execute({
      sql: `UPDATE asks SET chosen = ?, plans = NULL, answer = json_remove(answer, '$.area')
        WHERE invite_id = ? AND planned_at = ?`,
      args: [JSON.stringify({ plan: onlyChosen, mode }), invite.id, ask.plannedAt],
    });
    if (kept.rowsAffected !== 1) return false;

    await transaction.execute(
      statement(
        db.insert(datePlans).values({
          ...columns,
          id: planId,
          inviteId: invite.id,
          senderId: invite.senderId,
          recipientId: ask.answeredBy,
          timezone: ask.timezone,
          notificationMode: mode,
          itineraryGeneratedAt: now,
          confirmedAt: now,
          completedAt: now,
        }),
      ),
    );
    await transaction.execute(statement(db.insert(planStops).values(stops)));
    await enqueuePlanNotifications(transaction, planId, "plan_ready");
    return true;
  });
  return won ? planId : null;
}

/**
 * Forgets where people were coming from when no date came of it, and the plans that
 * were made from there. Two months after an answer, every day anyone could pick has
 * gone by.
 */
export async function forgetOldAreas(now: Date): Promise<void> {
  await getDbClient().execute({
    sql: `UPDATE asks SET plans = NULL, answer = json_remove(answer, '$.area')
      WHERE answered_at < ? AND json_type(answer, '$.area') IS NOT NULL`,
    args: [new Date(now.getTime() - (MAX_DAYS_AHEAD + 2) * 24 * 60 * 60 * 1000).toISOString()],
  });
}

/** A query built by Drizzle, for the plain transactions the outbox works in. */
function statement(query: { toSQL(): { sql: string; params: unknown[] } }): InStatement {
  const { sql, params } = query.toSQL();
  return { sql, args: params as InValue[] };
}

/** Runs some writes as one. When `work` says false, none of them happened. */
async function allOrNothing(work: (transaction: Transaction) => Promise<boolean>): Promise<boolean> {
  const transaction = await startWriting();
  try {
    const done = await work(transaction);
    if (done) await transaction.commit();
    return done;
  } finally {
    transaction.close();
  }
}

/**
 * A database file turns the second of two writers away at once. Wait for the first
 * one instead, so the second finds out that it lost rather than that it failed.
 */
async function startWriting(attempt = 1): Promise<Transaction> {
  try {
    return await getDbClient().transaction("write");
  } catch (error) {
    if (attempt === 8 || (error as { code?: unknown }).code !== "SQLITE_BUSY") throw error;
    // Not all at the same moment again.
    await new Promise((resolve) => setTimeout(resolve, 50 * attempt * (0.5 + Math.random())));
    return startWriting(attempt + 1);
  }
}

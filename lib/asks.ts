import type { InStatement, InValue, Transaction } from "@libsql/client";
import { eq, type SQL } from "drizzle-orm";
import type { DateMode, Reply } from "./ask-input";
import { planAsRows } from "./ask-plan";
import { db, getDbClient } from "./db";
import { asks, datePlans, invites, planStops } from "./db/schema";
import type { Answer, Ask, AskerHalf, LeftOut, Plan } from "./flow/types";
import type { AskedView, AskerView } from "./flow/views";
import { databaseErrorSummary } from "./log";
import { enqueueInviteNotification, enqueuePlanNotifications } from "./notification-outbox";

// Asks and answers in the database. What each side may be told about them is
// decided here, in askerView and askedView (docs/ask-flow.md, "Who sees what").

export type SavedAsk = { invite: typeof invites.$inferSelect; ask: typeof asks.$inferSelect };

export async function createAsk(
  senderId: string,
  ask: Ask,
  timeZone: string,
): Promise<{ id: string; token: string }> {
  const id = crypto.randomUUID();
  const token = crypto.randomUUID();
  await db.transaction(async (tx) => {
    // No email address: the asker sends the link themselves.
    await tx.insert(invites).values({ id, token, senderId, recipientName: ask.to, recipientEmail: "" });
    await tx
      .insert(asks)
      .values({ inviteId: id, fromName: ask.from, look: ask.look, times: ask.times, timezone: timeZone });
  });
  return { id, token };
}

export function findAsk(id: string): Promise<SavedAsk | null> {
  return find(eq(invites.id, id));
}

export function findAskByToken(token: string): Promise<SavedAsk | null> {
  return find(eq(invites.token, token));
}

async function find(which: SQL): Promise<SavedAsk | null> {
  try {
    const [saved] = await db
      .select({ invite: invites, ask: asks })
      .from(asks)
      .innerJoin(invites, eq(invites.id, asks.inviteId))
      .where(which)
      .limit(1);
    return saved ?? null;
  } catch (error) {
    // Drizzle's own error quotes the link's token, and an uncaught error ends up in the logs.
    throw new Error(`Could not read an ask. ${databaseErrorSummary(error)}`);
  }
}

/** Everything the asker's page needs, or null when this isn't their ask. */
export async function loadAskerView(id: string, userId: string): Promise<AskerView | null> {
  const saved = await findAsk(id);
  if (!saved || saved.invite.senderId !== userId) return null;
  const [plan] = await db
    .select({ id: datePlans.id })
    .from(datePlans)
    .where(eq(datePlans.inviteId, id))
    .limit(1);
  return askerView(saved, plan?.id ?? null);
}

/** Everything the link shows, or null when it doesn't lead to an ask. */
export async function loadAskedView(token: string): Promise<AskedView | null> {
  const saved = await findAskByToken(token);
  return saved && askedView(saved);
}

export function askState({ invite, ask }: SavedAsk): AskerView["state"] {
  if (invite.status === "completed") return "set";
  if (ask.declinedAt) return "no";
  return ask.answeredAt ? "yes" : "waiting";
}

/** What to tell an asker who wants to plan when there is nothing to plan. */
export const CANNOT_PLAN = {
  waiting: "They haven't answered yet. We'll email you when they do.",
  no: "They can't make this one, so there is nothing to plan.",
  set: "This date is already set.",
} as const satisfies Record<Exclude<AskerView["state"], "yes">, string>;

export function askerView(saved: SavedAsk, planId: string | null): AskerView {
  const { invite, ask } = saved;
  return {
    id: invite.id,
    token: invite.token,
    ask: cardOf(saved),
    timeZone: ask.timezone,
    state: askState(saved),
    note: ask.declineNote ?? "",
    answer: ask.answer && withoutArea(ask.answer),
    half: ask.half,
    made: ask.plans,
    planId,
  };
}

export function askedView(saved: SavedAsk): AskedView {
  const state = { waiting: "open", no: "no", yes: "sent", set: "set" } as const;
  return {
    token: saved.invite.token,
    ask: cardOf(saved),
    timeZone: saved.ask.timezone,
    state: state[askState(saved)],
    picks: saved.ask.answer?.picks ?? [],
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

/** Keeps the plans, in place of any older ones. False once the date is set. */
export function savePlans(
  inviteId: string,
  half: AskerHalf,
  made: { plans: Plan[]; leftOut: LeftOut[] },
): Promise<boolean> {
  return allOrNothing(async (transaction) => {
    const saved = await transaction.execute({
      sql: `UPDATE asks SET half = ?, plans = ?, planned_at = ?
        WHERE invite_id = ? AND answered_at IS NOT NULL AND ${IS_PENDING}`,
      args: [JSON.stringify(half), JSON.stringify(made), new Date().toISOString(), inviteId],
    });
    return saved.rowsAffected === 1;
  });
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

  const won = await allOrNothing(async (transaction) => {
    const claimed = await transaction.execute({
      sql: "UPDATE invites SET status = 'completed' WHERE id = ? AND status = 'pending'",
      args: [invite.id],
    });
    if (claimed.rowsAffected !== 1) return false;
    // The date has its places now, so there is no more use for where they come from,
    // or for the plans, which say how far every place is from there.
    const cleared = await transaction.execute({
      sql: `UPDATE asks SET plans = NULL, answer = json_remove(answer, '$.area')
        WHERE invite_id = ? AND planned_at = ?`,
      args: [invite.id, ask.plannedAt],
    });
    if (cleared.rowsAffected !== 1) return false;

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
    if (attempt === 5 || (error as { code?: unknown }).code !== "SQLITE_BUSY") throw error;
    await new Promise((resolve) => setTimeout(resolve, 50 * attempt));
    return startWriting(attempt + 1);
  }
}

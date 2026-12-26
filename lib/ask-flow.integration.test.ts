import { createClient, type Client } from "@libsql/client";
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { rm } from "node:fs/promises";
import path from "node:path";
import { inspect, promisify } from "node:util";
import { NextRequest, type NextResponse } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { dropStop, startPlanAt, swapPlace, toChoice, type Search } from "./flow/plan";
import type { Answer, Ask, AskerHalf, Plan, TimeKey } from "./flow/types";
import { validatedLoginReturnPath } from "./login-return";
import { verifyPlanCapability } from "./plan-capability";
import { planCapabilityCookieName } from "./plan-route-access";
import { areRecipientPlanDetailsVisible } from "./plan-visibility";
import type { Venue } from "./venues";

// Walks the whole way from an ask to a date through the real routes and a real
// database file. Alex asks, Sam is asked. Only what costs money or leaves the
// machine is pretend: signing in, looking up places, and sending things.

const session = vi.hoisted(() => ({ userId: null as string | null }));
const outside = vi.hoisted(() => ({
  lookUp: vi.fn(),
  sendPush: vi.fn(),
  emails: [] as { kind: string; to: string; subject: string; html: string }[],
  later: [] as Promise<void>[],
}));

vi.mock("@clerk/nextjs/server", () => ({
  auth: async () => ({ userId: session.userId }),
  currentUser: async () => null,
  clerkClient: async () => ({
    users: {
      // No first name, so whatever calls them Alex has it from the card.
      getUser: async (id: string) => ({
        firstName: null,
        emailAddresses: [{ emailAddress: `${id}@example.com` }],
      }),
    },
  }),
}));
vi.mock("./place-search", () => ({ lookUp: outside.lookUp }));
vi.mock("./push", () => ({ sendPushToSubscription: outside.sendPush }));
vi.mock("./email-delivery", () => ({
  deliverEmail: async (kind: string, email: { to: string; subject: string; html: string }) => {
    outside.emails.push({ kind, to: email.to, subject: email.subject, html: email.html });
  },
}));
vi.mock("./notification-queue", () => ({
  NOTIFICATION_QUEUE_INITIAL_DELAY_SECONDS: 10,
  scheduleNotificationDelivery: async () => true,
}));
vi.mock("./after-response", () => ({
  afterResponse: (task: () => Promise<void>) => {
    outside.later.push(task());
  },
}));

const SECRET = "integration-secret-with-at-least-thirty-two-bytes";
const LA = "America/Los_Angeles";
/** Ten in the morning on a Tuesday in Los Angeles. */
const NOW = new Date("2026-12-29T18:00:00Z");
const HOUR = 60 * 60 * 1000;

const ASK: Ask = {
  to: "Sam",
  from: "Alex",
  look: "bubblegum",
  times: ["2027-01-02/afternoon", "2027-01-02/evening", "2027-01-03/afternoon"],
};
/** No area we know has this name, so it can only turn up if we let it out. */
const SAMS_AREA = { label: "Two streets from the pier", lat: 34.0323456, lng: -118.4912345 };
const ANSWER: Answer = {
  picks: ["mini-golf", "taco-truck", "ice-cream"],
  times: ["2027-01-02/afternoon", "2027-01-02/evening"],
  area: SAMS_AREA,
  reach: 30,
  needs: ["vegetarian"],
  note: "I laugh at my own jokes",
};
const HALF: AskerHalf = {
  picks: ["taco-truck", "arcade"],
  times: ["2027-01-02/afternoon", "2027-01-02/evening"],
  area: { label: "Silver Lake", lat: 34.09, lng: -118.27 },
  reach: 30,
};

/** What Alex's browser has to work a plan's times out again: no area for Sam. */
const SETTING = { timeZone: LA, asker: HALF, asked: withoutArea(ANSWER) };
const ANY_CHOICE = { choice: { id: "plan-1", start: 18 * 60, stops: [{ id: "arcade", place: null }] }, mode: "share" };

function withoutArea({ picks, times, reach, needs, note }: Answer): Omit<Answer, "area"> {
  return { picks, times, reach, needs, note };
}

type Handler = (
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) => Promise<Response>;

const databasePath = path.join(
  process.cwd(),
  `.ask-flow-test-${process.pid}-${Math.random().toString(16).slice(2)}.db`,
);
let client: Client;
let asks: typeof import("./asks");
let claims: typeof import("./plan-claim");
let routes: {
  ask: Handler;
  reply: Handler;
  plans: Handler;
  date: Handler;
  invite: Handler;
  oldPlan: Handler;
  cancel: Handler;
  edit: Handler;
  listInvites: () => Promise<Response>;
  redeem: (request: NextRequest) => Promise<NextResponse>;
};

async function send(route: Handler, body: unknown, id = "", from = "203.0.113.1") {
  const request = new NextRequest("http://localhost/api", {
    method: "POST",
    headers: { "content-type": "application/json", "cf-connecting-ip": from },
    body: JSON.stringify(body),
  });
  const response = await route(request, { params: Promise.resolve({ id }) });
  await Promise.all(outside.later.splice(0));
  return { status: response.status, body: await response.json() };
}

/** Every refusal says why, and nothing else. */
const refusal = (status: number) => ({ status, body: { message: expect.any(String) } });

async function newAsk(ask: Partial<Ask> = {}): Promise<{ id: string; token: string }> {
  session.userId = "alex-1";
  const made = await send(routes.ask, { ask: { ...ASK, ...ask }, timeZone: LA });
  expect(made.status).toBe(200);
  return made.body;
}

/** An ask that Sam said yes to, with or without being signed in. */
async function answeredAsk(userId: string | null = null, ask: Partial<Ask> = {}, answer: Partial<Answer> = {}) {
  const made = await newAsk(ask);
  session.userId = userId;
  const replied = await send(routes.reply, { token: made.token, answer: { ...ANSWER, ...answer } });
  expect(replied).toEqual({ status: 200, body: { ok: true } });
  session.userId = "alex-1";
  return made;
}

async function plannedAsk(userId: string | null = null) {
  const made = await answeredAsk(userId);
  const { status, body } = await send(routes.plans, { half: HALF }, made.id);
  expect(status).toBe(200);
  return { ...made, plans: body.plans as Plan[] };
}

async function setDate(userId: string | null = null, mode: "share" | "surprise" = "share") {
  const { plans, ...made } = await plannedAsk(userId);
  const { status, body } = await send(routes.date, { choice: toChoice(plans[0]), mode }, made.id);
  expect(status).toBe(200);
  return { ...made, planId: body.planId as string };
}

/** Opening the finished link. */
function redeem(token: string) {
  return routes.redeem(new NextRequest(`http://localhost/api/invites/redeem?token=${token}`));
}

/** What Alex's page shows. */
async function askerSees(id: string) {
  const saved = await asks.findOwnAsk(id, "alex-1");
  return saved && asks.askerView(saved, new Date());
}

/** What the link shows, the way its page asks for it. */
async function linkView(token: string, now = NOW) {
  const saved = await asks.findAskByToken(token);
  return saved && asks.askedView(saved, now);
}

/** Six made-up places for each search, scattered around where it looks. */
function findSome(searches: readonly Search[]): Record<string, Venue[]> {
  return Object.fromEntries(
    searches.map((search, s) => [
      search.id,
      Array.from({ length: 6 }, (_, i) => ({
        id: `${search.id}-${i}`,
        name: `${search.id} ${i}`,
        address: "1 Main St, Culver City, CA 90230, USA",
        rating: 4 + ((s * 6 + i * 3) % 10) / 10,
        priceLevel: 2 as const,
        lat: search.near.lat + Math.sin(i * 2 + s) * 0.03,
        lng: search.near.lng + Math.cos(i * 2 + s) * 0.03,
      })),
    ]),
  );
}

async function rows(sql: string, ...args: string[]): Promise<Record<string, unknown>[]> {
  return (await client.execute({ sql, args })).rows.map((row) => ({ ...row }));
}

/** The one rule that matters most: nothing Alex gets says where Sam is coming from. */
function expectNoArea(value: unknown) {
  const text = JSON.stringify(value);
  expect(text).not.toContain(SAMS_AREA.label);
  const numbers = text.match(/-?\d+(\.\d+)?/g) ?? [];
  for (const secret of ["34.0323456", "-118.4912345", "34.03", "-118.49", "34.05", "-118.5"]) {
    expect(numbers).not.toContain(secret);
  }
}

beforeAll(async () => {
  process.env.TURSO_DATABASE_URL = `file:${databasePath}`;
  process.env.TURSO_AUTH_TOKEN = "";
  process.env.PLAN_CAPABILITY_SECRET = SECRET;
  await promisify(execFile)(process.execPath, ["scripts/migrate.mjs"], { env: process.env });
  client = createClient({ url: `file:${databasePath}` });

  asks = await import("./asks");
  claims = await import("./plan-claim");
  const invites = await import("../src/app/api/invites/route");
  const plan = await import("../src/app/api/plans/[id]/route");
  routes = {
    ask: (await import("../src/app/api/asks/route")).POST,
    reply: (await import("../src/app/api/asks/reply/route")).POST,
    plans: (await import("../src/app/api/asks/[id]/plans/route")).POST,
    date: (await import("../src/app/api/asks/[id]/date/route")).POST,
    invite: invites.POST,
    listInvites: invites.GET,
    oldPlan: (await import("../src/app/api/plans/route")).POST,
    cancel: (await import("../src/app/api/plans/[id]/cancel/route")).POST,
    edit: plan.PATCH,
    redeem: (await import("../src/app/api/invites/redeem/route")).GET,
  };
});

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  // Nothing counted yet, so no test runs into a limit that another one used up.
  await client.execute("DELETE FROM service_budgets");
  session.userId = null;
  outside.emails = [];
  outside.sendPush.mockReset().mockResolvedValue("sent");
  outside.lookUp.mockReset().mockImplementation(async (searches: Search[]) => ({
    places: findSome(searches),
    missed: {},
  }));
});

afterAll(async () => {
  vi.useRealTimers();
  client.close();
  const { getDbClient } = await import("./db");
  getDbClient().close();
  await rm(databasePath, { force: true });
});

describe.sequential("an ask", () => {
  it("shows each of them their own side of it, and nobody else anything", async () => {
    const { id, token } = await newAsk();

    expect(await askerSees(id)).toEqual({
      id,
      token,
      ask: ASK,
      timeZone: LA,
      state: "waiting",
      note: "",
      answer: null,
      made: null,
      date: null,
      planId: null,
    });
    expect(await linkView(token)).toEqual({
      token,
      ask: ASK,
      timeZone: LA,
      state: "open",
      picks: [],
      date: null,
    });
    expect(await asks.findOwnAsk(id, "stranger-1")).toBeNull();
    expect(await linkView("not-a-token")).toBeNull();
    expect(await rows("SELECT recipient_name, recipient_email, location, status FROM invites WHERE id = ?", id))
      .toEqual([{ recipient_name: "Sam", recipient_email: "", location: null, status: "pending" }]);
    expect(outside.emails).toEqual([]);
  });

  it("is only saved for someone signed in, and only when it adds up", async () => {
    const before = await rows("SELECT invite_id FROM asks");
    expect(await send(routes.ask, { ask: ASK, timeZone: LA })).toEqual(refusal(401));

    session.userId = "alex-1";
    for (const body of [
      null,
      { ask: ASK },
      { ask: { ...ASK, look: "beige" }, timeZone: LA },
      { ask: { ...ASK, times: ["2026-12-28/evening"] }, timeZone: LA },
      { ask: { ...ASK, to: "Sam ".repeat(3000) }, timeZone: LA },
    ]) {
      expect(await send(routes.ask, body)).toEqual(refusal(400));
    }
    expect(await rows("SELECT invite_id FROM asks")).toEqual(before);
  });

  it("stays one ask when the same card is sent again", async () => {
    session.userId = "alex-1";
    const id = randomUUID();
    const card = { ask: ASK, timeZone: LA, id };
    const { status, body } = await send(routes.ask, card);
    expect(status).toBe(200);
    expect(body).toEqual({ id, token: expect.any(String) });
    // The answer got lost on the way, so they tap again.
    expect((await send(routes.ask, card)).body).toEqual(body);
    expect(await rows("SELECT invite_id FROM asks WHERE invite_id = ?", id)).toHaveLength(1);

    // The same phone with another account gets its own, and never the first one's link.
    session.userId = "alex-2";
    const other = await send(routes.ask, card);
    expect(other.status).toBe(200);
    expect(other.body.id).not.toBe(id);
    expect(other.body.token).not.toBe(body.token);

    expect(await send(routes.ask, { ...card, id: "plan-1" })).toEqual(refusal(400));
  });

  it("is saved for everyone when a lot of them come in at the same moment", async () => {
    const cards = Array.from({ length: 12 }, () => randomUUID());
    const made = await Promise.all(cards.map((id) => asks.createAsk("alex-1", ASK, LA, id)));
    expect(made.map(({ id }) => id)).toEqual(cards);

    const again = await Promise.all(cards.map(() => asks.createAsk("alex-1", ASK, LA, cards[0])));
    expect(again).toEqual(cards.map(() => made[0]));
    expect(await rows("SELECT invite_id FROM asks WHERE invite_id = ?", cards[0])).toHaveLength(1);
  });

  it("counts with the older invites, ten an hour", async () => {
    session.userId = "busy-1";
    const ask = { ask: ASK, timeZone: LA };
    const invite = { recipientName: "Sam", recipientEmail: "sam@example.com" };
    for (let count = 0; count < 9; count += 1) expect((await send(routes.ask, ask)).status).toBe(200);
    expect((await send(routes.invite, invite)).status).toBe(200);

    expect(await send(routes.ask, ask)).toEqual(refusal(429));
    expect((await send(routes.invite, invite)).status).toBe(429);

    vi.setSystemTime(NOW.getTime() + HOUR);
    expect((await send(routes.ask, ask)).status).toBe(200);
  });

  it("stays out of the older planner and the list of invites", async () => {
    const { id, token } = await answeredAsk();
    session.userId = null;
    const old = { inviteToken: token, timezone: LA, selectedDate: "2027-01-02", selectedTime: "18:00" };
    expect(await send(routes.oldPlan, old)).toEqual(refusal(409));

    session.userId = "alex-1";
    const { invites } = await (await routes.listInvites()).json();
    expect(invites.find((invite: { id: string }) => invite.id === id)).toEqual({
      id,
      token,
      senderId: "alex-1",
      recipientName: "Sam",
      recipientEmail: "",
      location: null,
      locationLat: null,
      locationLng: null,
      senderAvatarSrc: null,
      capabilityVersion: 1,
      status: "pending",
      createdAt: expect.any(String),
    });
    expectNoArea(invites);
  });

  it("never puts its link in the logs, not even when it can't be read", async () => {
    const { token } = await newAsk();
    await client.execute("ALTER TABLE asks RENAME TO asks_away");
    const failure = await linkView(token).catch((error: unknown) => error);
    await client.execute("ALTER TABLE asks_away RENAME TO asks");

    // An error nobody catches is logged the way inspect shows it.
    expect(inspect(failure)).toContain("no such table: asks");
    expect(inspect(failure)).not.toContain(token);
  });
});

describe.sequential("an answer", () => {
  it("counts once, and can't come from the asker", async () => {
    const { id, token } = await newAsk();
    expect(await send(routes.reply, { token, answer: ANSWER })).toEqual(refusal(403));

    session.userId = null;
    expect(await send(routes.reply, { token: "not-a-token", answer: ANSWER })).toEqual(refusal(404));
    expect(await send(routes.reply, { answer: ANSWER })).toEqual(refusal(400));
    expect(await send(routes.reply, { token, answer: { ...ANSWER, picks: [] } })).toEqual(refusal(400));
    expect(await send(routes.reply, { token, answer: { ...ANSWER, note: "x".repeat(9000) } })).toEqual(refusal(400));
    expect((await linkView(token))?.state).toBe("open");

    expect(await send(routes.reply, { token, answer: ANSWER })).toEqual({ status: 200, body: { ok: true } });
    expect(await send(routes.reply, { token, answer: { ...ANSWER, note: "Or not" } })).toEqual(refusal(409));
    expect(await send(routes.reply, { token, decline: true, note: "Sorry" })).toEqual(refusal(409));

    const [saved] = await rows("SELECT answer, answered_by, declined_at FROM asks WHERE invite_id = ?", id);
    expect(saved).toMatchObject({ answered_by: null, declined_at: null });
    expect(JSON.parse(String(saved.answer))).toEqual({
      ...ANSWER,
      area: { label: SAMS_AREA.label, lat: 34.05, lng: -118.5 },
    });
  });

  it("reaches the asker by email, with everything but where Sam is coming from", async () => {
    const { id, token } = await answeredAsk();
    expect(outside.emails).toEqual([
      expect.objectContaining({ kind: "ask-answered", to: "alex-1@example.com", subject: "Sam said yes" }),
    ]);
    expect(outside.emails[0].html).toContain(`login?returnTo=%2Fask%2F${id}`);
    expectNoArea(outside.emails);

    const view = await askerSees(id);
    const { picks, times, reach, needs, note } = ANSWER;
    expect(view).toMatchObject({ state: "yes", made: null, date: null, planId: null });
    expect(view?.answer).toEqual({ picks, times, reach, needs, note });
    expectNoArea(view);
    // Alex has the link as well, so it only shows Sam what they picked.
    expect(await linkView(token)).toEqual({ token, ask: ASK, timeZone: LA, state: "sent", picks, date: null });
  });

  it("can be a no, which ends it kindly", async () => {
    const { id, token } = await newAsk();
    session.userId = null;
    const note = "I'm seeing someone.\nThank you for asking";
    expect(await send(routes.reply, { token, decline: true, note })).toEqual({ status: 200, body: { ok: true } });
    expect(await send(routes.reply, { token, answer: ANSWER })).toEqual(refusal(409));

    expect(outside.emails).toEqual([
      expect.objectContaining({ kind: "ask-declined", to: "alex-1@example.com", subject: "Sam can't make this one" }),
    ]);
    expect(outside.emails[0].html).toContain("I'm seeing someone.<br>Thank you for asking");
    expect(await rows("SELECT status FROM invites WHERE id = ?", id)).toEqual([{ status: "cancelled" }]);
    expect(await askerSees(id)).toMatchObject({ state: "no", note, answer: null });
    expect(await linkView(token)).toMatchObject({ state: "no", picks: [] });

    session.userId = "alex-1";
    expect(await send(routes.plans, { half: HALF }, id)).toEqual(refusal(409));
    expect(await send(routes.date, ANY_CHOICE, id)).toEqual(refusal(409));
  });

  it("stops anyone who keeps trying", async () => {
    const wrong = { token: "not-a-token", answer: ANSWER };
    for (let count = 0; count < 30; count += 1) expect((await send(routes.reply, wrong)).status).toBe(404);
    expect(await send(routes.reply, wrong)).toEqual(refusal(429));
    expect((await send(routes.reply, wrong, "", "203.0.113.2")).status).toBe(404);

    const { token } = await newAsk();
    session.userId = null;
    for (let count = 0; count < 20; count += 1) {
      expect((await send(routes.reply, { token, answer: {} }, "", `198.51.100.${count}`)).status).toBe(400);
    }
    const right = { token, answer: ANSWER };
    expect(await send(routes.reply, right, "", "198.51.100.99")).toEqual(refusal(429));
    vi.setSystemTime(NOW.getTime() + HOUR);
    expect((await send(routes.reply, right, "", "198.51.100.99")).status).toBe(200);
  });

  it("keeps the days that are left when midnight passes on the way", async () => {
    const times: TimeKey[] = ["2026-12-29/night", "2027-01-02/evening", "2027-01-03/evening"];
    // Two minutes to twelve in Los Angeles, and then two minutes past.
    vi.setSystemTime(new Date("2026-12-30T07:58:00Z"));
    const { id, token } = await newAsk({ times });
    vi.setSystemTime(new Date("2026-12-30T08:02:00Z"));

    session.userId = null;
    expect(await send(routes.reply, { token, answer: { ...ANSWER, times: times.slice(0, 1) } })).toEqual(refusal(400));
    expect((await send(routes.reply, { token, answer: { ...ANSWER, times } })).status).toBe(200);
    session.userId = "alex-1";
    expect((await send(routes.plans, { half: { ...HALF, times } }, id)).status).toBe(200);

    const { ask } = (await asks.findAsk(id))!;
    expect(ask.answer?.times).toEqual(times.slice(1));
    expect(ask.half?.times).toEqual(times.slice(1));
  });

  it("gets too late when every day that was picked has gone by", async () => {
    session.userId = "late-1";
    const { id, token } = (await send(routes.ask, { ask: ASK, timeZone: LA })).body;
    session.userId = "late-2";
    await send(routes.reply, { token, answer: ANSWER });

    const seen = async (at: string) => ({
      link: (await linkView(token, new Date(at)))?.state,
      lists: [
        ...(await asks.listAsks("late-1", new Date(at))),
        ...(await asks.listAsks("late-2", new Date(at))),
      ].map(({ state }) => state),
    });
    // Half past seven that evening is the last moment for a date that starts by half past eight.
    expect(await seen("2027-01-03T03:30:00Z")).toEqual({ link: "sent", lists: ["yes", "yes"] });
    expect(await seen("2027-01-03T03:31:00Z")).toEqual({ link: "late", lists: ["late", "late"] });
    expect((await asks.findAsk(id))?.ask.answeredAt).not.toBeNull();
  });

  it("has one winner when two come in at the same moment", async () => {
    const { id } = await newAsk();
    const won = await Promise.all([
      asks.saveReply(id, { answer: ANSWER }, null),
      asks.saveReply(id, { decline: true, note: "Sorry" }, null),
    ]);

    expect(won.filter(Boolean)).toHaveLength(1);
    const [saved] = await rows("SELECT answered_at, declined_at FROM asks WHERE invite_id = ?", id);
    expect([saved.answered_at !== null, saved.declined_at !== null]).toEqual(won);
    expect(await rows("SELECT kind FROM notification_jobs WHERE invite_id = ?", id)).toEqual([
      { kind: won[0] ? "ask_answered" : "ask_declined" },
    ]);
  });
});

describe.sequential("when the database can't be reached to count", () => {
  it("nobody is told that they tried too often", async () => {
    const { token } = await newAsk();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await client.execute("ALTER TABLE service_budgets RENAME TO service_budgets_away");
    const ask = await send(routes.ask, { ask: ASK, timeZone: LA });
    session.userId = null;
    const reply = await send(routes.reply, { token, answer: ANSWER });
    await client.execute("ALTER TABLE service_budgets_away RENAME TO service_budgets");
    vi.restoreAllMocks();

    expect([ask, reply]).toEqual([refusal(503), refusal(503)]);
    expect((await linkView(token))?.state).toBe("open");
  });
});

describe.sequential("the plans", () => {
  it("wait for a yes, and are only for the asker", async () => {
    const { id } = await newAsk();
    expect(await send(routes.plans, { half: HALF }, id)).toEqual(refusal(409));
    expect(await send(routes.date, ANY_CHOICE, id)).toEqual(refusal(409));

    for (const [userId, status] of [["stranger-1", 404], [null, 401]] as const) {
      session.userId = userId;
      expect(await send(routes.plans, { half: HALF }, id)).toEqual(refusal(status));
      expect(await send(routes.date, ANY_CHOICE, id)).toEqual(refusal(status));
    }
    expect(outside.lookUp).not.toHaveBeenCalled();
  });

  it("say how long Sam needs, and nothing about where from", async () => {
    const { id, token } = await answeredAsk();
    expect(await send(routes.plans, { half: { ...HALF, reach: 20 } }, id)).toEqual(refusal(400));

    const { status, body } = await send(routes.plans, { half: HALF }, id);
    expect(status).toBe(200);
    expect(body).toEqual({ plans: expect.any(Array), leftOut: expect.any(Array), half: HALF, at: NOW.toISOString() });
    expect(body.plans).toHaveLength(3);
    expect(body.plans[0].trip).toEqual({ asker: expect.any(Number), asked: expect.any(Number) });
    expectNoArea(body);
    expect(outside.lookUp).toHaveBeenCalledExactlyOnceWith(expect.any(Array), "alex-1");

    const view = await askerSees(id);
    expect(view).toMatchObject({ state: "yes", made: body });
    expectNoArea(view);
    expect(await linkView(token)).toEqual({
      token,
      ask: ASK,
      timeZone: LA,
      state: "sent",
      picks: ANSWER.picks,
      date: null,
    });
  });

  it("aren't made for two people in different cities, and nothing is spent on them", async () => {
    const { id } = await answeredAsk();
    const area = { label: "New York, New York", lat: 40.71, lng: -74.01 };
    const { status, body } = await send(routes.plans, { half: { ...HALF, area } }, id);
    expect(status).toBe(409);
    expect(body.message).toContain("change where you're coming from");
    expect(outside.lookUp).not.toHaveBeenCalled();
    expect(await askerSees(id)).toMatchObject({ state: "yes", made: null });
  });

  it("are the same for everyone who comes from the same few miles", async () => {
    const plansFrom = async (lat: number, lng: number) => {
      const { id } = await answeredAsk(null, {}, { area: { label: "Somewhere", lat, lng } });
      return (await send(routes.plans, { half: HALF }, id)).body;
    };
    expect(await plansFrom(34.03, -118.47)).toEqual(await plansFrom(34.07, -118.43));
  });

  it("make way for new ones until the date is set", async () => {
    const { id } = await plannedAsk();
    const half = { ...HALF, picks: ["bookstore"] };
    vi.setSystemTime(NOW.getTime() + 1000);
    const { body } = await send(routes.plans, { half }, id);
    expect(body).toMatchObject({ half, at: new Date(NOW.getTime() + 1000).toISOString() });
    expect((await askerSees(id))?.made).toEqual(body);
  });

  it("stay as they were when there is no looking anything up", async () => {
    const { id, plans } = await plannedAsk();
    const none = (why: "failed" | "limit") => async (searches: Search[]) => ({
      places: {},
      missed: Object.fromEntries(searches.map(({ id }) => [id, why])),
    });

    outside.lookUp.mockImplementationOnce(none("limit"));
    expect(await send(routes.plans, { half: HALF }, id)).toEqual(refusal(429));

    outside.lookUp.mockImplementationOnce(none("failed"));
    expect(await send(routes.plans, { half: HALF }, id)).toEqual(refusal(503));

    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    outside.lookUp.mockRejectedValueOnce(new Error("the map is down"));
    expect(await send(routes.plans, { half: HALF }, id)).toEqual(refusal(500));
    expect(logged.mock.calls.map(([line]) => JSON.parse(line))).toEqual([
      {
        event: "ask_plans_failed",
        reason: "unexpected_error",
        route: "/api/asks/[id]/plans",
        error: "Error: the map is down",
      },
    ]);
    logged.mockRestore();

    expect((await askerSees(id))?.made?.plans).toEqual(plans);
  });

  it("can come to nothing, which is an answer too", async () => {
    const { id } = await answeredAsk();
    outside.lookUp.mockResolvedValueOnce({ places: {}, missed: { arcade: "failed" } });
    const { status, body } = await send(routes.plans, { half: HALF }, id);
    expect(status).toBe(200);
    expect(body.plans).toEqual([]);
    // One we couldn't look up, and one that isn't there, are different news.
    expect(body.leftOut).toContainEqual({ id: "arcade", why: "failed" });
    expect(body.leftOut).toContainEqual({ id: "mini-golf", why: "place" });
  });

  it("say which ideas have to wait until tomorrow, and by then that has passed", async () => {
    const { id } = await answeredAsk();
    outside.lookUp.mockImplementationOnce(async (searches: Search[]) => ({
      places: { ...findSome(searches), arcade: undefined },
      missed: { arcade: "limit" },
    }));
    const { body } = await send(routes.plans, { half: HALF }, id);
    expect(body.leftOut).toContainEqual({ id: "arcade", why: "limit" });
    expect((await askerSees(id))?.made).toEqual(body);

    vi.setSystemTime(NOW.getTime() + 24 * HOUR);
    expect((await askerSees(id))?.made?.leftOut).toContainEqual({ id: "arcade", why: "failed" });
  });

  it("go by the clock where they meet, wherever the card was written", async () => {
    session.userId = "alex-1";
    const { body: made } = await send(routes.ask, { ask: ASK, timeZone: "America/New_York" });
    session.userId = null;
    const answer = { ...ANSWER, picks: ["sunset"] };
    expect((await send(routes.reply, { token: made.token, answer })).status).toBe(200);
    session.userId = "alex-1";
    const { body } = await send(routes.plans, { half: { ...HALF, picks: ["sunset"] } }, made.id);

    // The sun sets at 4:54 PM there that day. In New York it is 7:54 PM by then.
    const sunset = body.plans[0].why.find((reason: { kind: string }) => reason.kind === "sunset").at;
    expect(sunset).toBeGreaterThan(16.5 * 60);
    expect(sunset).toBeLessThan(17.5 * 60);
    expect((await askerSees(made.id))?.timeZone).toBe(LA);

    const { status } = await send(routes.date, { choice: toChoice(body.plans[0]), mode: "share" }, made.id);
    expect(status).toBe(200);
    expect((await linkView(made.token))?.timeZone).toBe(LA);
    expect(await rows("SELECT timezone FROM date_plans WHERE invite_id = ?", made.id)).toEqual([{ timezone: LA }]);
  });

  it("leave out the part of today that has gone by", async () => {
    const times: TimeKey[] = ["2026-12-29/afternoon", "2026-12-29/evening"];
    const { id } = await answeredAsk(null, { times }, { times });
    // Half past four, too late to start an afternoon.
    vi.setSystemTime(new Date("2026-12-30T00:30:00Z"));
    const { body } = await send(routes.plans, { half: { ...HALF, times } }, id);
    expect(body.plans.length).toBeGreaterThan(0);
    for (const plan of body.plans) expect(plan.time).toBe("2026-12-29/evening");

    // Seven, so there is still an evening, but it starts an hour from now at the earliest.
    vi.setSystemTime(new Date("2026-12-30T03:00:00Z"));
    const { body: soon } = await send(routes.plans, { half: { ...HALF, times } }, id);
    expect(soon.plans.length).toBeGreaterThan(0);
    for (const plan of soon.plans) expect(plan.start).toBeGreaterThanOrEqual(20 * 60);
    expect((await askerSees(id))?.made?.half.times).toEqual(times);

    // Eleven at night, and nobody chose one in time.
    vi.setSystemTime(new Date("2026-12-30T07:00:00Z"));
    const late = { choice: toChoice(soon.plans[0]), mode: "share" };
    expect(await send(routes.date, late, id)).toEqual(refusal(409));
    expect((await askerSees(id))?.state).toBe("yes");
  });
});

describe.sequential("the date", () => {
  it("is the plan as Alex changed it, where the rest of the app looks for one", async () => {
    const { id, token, plans } = await plannedAsk();
    // Mini golf, tacos, ice cream: start later, at another taco truck, and skip the last one.
    const moved = startPlanAt(plans[0], 19 * 60, SETTING);
    const chosen = dropStop(swapPlace(moved, 1, plans[0].stops[1].others[0].id, SETTING), 2, SETTING);
    const { status, body } = await send(routes.date, { choice: toChoice(chosen), mode: "share" }, id);
    expect(status).toBe(200);
    expect(body).toEqual({ planId: expect.any(String) });

    const [plan] = await rows("SELECT * FROM date_plans WHERE invite_id = ?", id);
    expect(plan).toMatchObject({
      id: body.planId,
      sender_id: "alex-1",
      recipient_id: null,
      selected_date: "2027-01-02",
      selected_date_label: "Saturday, Jan 2",
      selected_time: "19:00",
      selected_time_label: "7:00 PM",
      timezone: LA,
      selected_activities: JSON.stringify(["Mini golf", "Taco truck"]),
      selected_entree: null,
      selected_entree_venue: null,
      notification_mode: "share",
      confirmed_at: NOW.toISOString(),
      completed_at: NOW.toISOString(),
      canceled_at: null,
      revealed_at: null,
      start_point: null,
    });
    const stops = await rows("SELECT * FROM plan_stops WHERE plan_id = ? ORDER BY position", body.planId);
    const [golf, tacos] = chosen.stops;
    expect(stops).toMatchObject([
      { kind: "activity", activity: "Mini golf", duration_minutes: 90, travel_minutes: 0 },
      {
        kind: "activity",
        activity: "Taco truck",
        duration_minutes: 45,
        travel_minutes: tacos.start - golf.end,
        leg_mode: tacos.hop!.by,
      },
    ]);
    const venues = stops.map((stop) => JSON.parse(String(stop.venue)));
    expect(venues.map((venue) => venue.id)).toEqual([golf.place!.id, plans[0].stops[1].others[0].id]);
    expect(venues.every((venue) => !("away" in venue) && !("open" in venue))).toBe(true);

    expect(await rows("SELECT status FROM invites WHERE id = ?", id)).toEqual([{ status: "completed" }]);
    // Both of them see the date the way Alex left it, each with their own way there.
    const date = { day: "2027-01-02", start: 19 * 60, end: tacos.end, near: chosen.near };
    const places = chosen.stops.map((stop) => expect.objectContaining({ id: stop.id, start: stop.start }));
    expect(await askerSees(id)).toMatchObject({
      state: "set",
      planId: body.planId,
      made: null,
      date: { ...date, away: chosen.trip!.asker, stops: places },
    });
    expect(await linkView(token)).toMatchObject({
      state: "set",
      picks: ANSWER.picks,
      date: { ...date, away: chosen.trip!.asked, stops: places },
    });
  });

  it("forgets where Sam was coming from", async () => {
    const { id, planId } = await setDate();
    const [ask] = await rows("SELECT * FROM asks WHERE invite_id = ?", id);
    expect(JSON.parse(String(ask.answer))).not.toHaveProperty("area");
    expect(JSON.parse(String(ask.answer))).toMatchObject({ picks: ANSWER.picks, note: ANSWER.note });
    expect(ask.plans).toBeNull();
    // The places that lost go with the plans.
    const { stops } = JSON.parse(String(ask.chosen)).plan;
    expect(stops.map((stop: { others: unknown[] }) => stop.others)).toEqual(stops.map(() => []));
    expectNoArea(ask);
    expectNoArea(await rows("SELECT * FROM date_plans WHERE id = ?", planId));
    expectNoArea(await rows("SELECT * FROM plan_stops WHERE plan_id = ?", planId));
    expectNoArea(await askerSees(id));
  });

  it("keeps the places a surprise until it starts", async () => {
    const { id, token, planId } = await setDate(null, "surprise");
    const { date } = (await linkView(token))!;
    expect(date).toMatchObject({ day: "2027-01-02", stops: null });
    expect((await askerSees(id))?.date?.stops).not.toBeNull();

    // Midnight in Los Angeles, plus the minute it starts.
    const starts = Date.parse("2027-01-02T08:00:00Z") + date!.start * 60_000;
    expect((await linkView(token, new Date(starts - 60_000)))?.date?.stops).toBeNull();
    expect((await linkView(token, new Date(starts)))?.date?.stops).not.toBeNull();

    // Called off, it stays a secret. Alex might want to use it another time.
    expect((await send(routes.cancel, {}, planId)).status).toBe(200);
    expect((await linkView(token, new Date(starts)))?.date?.stops).toBeNull();
  });

  it("is a memory once it's over, unless it was called off", async () => {
    const { id, planId } = await setDate();
    const { date } = (await askerSees(id))!;
    const ends = Date.parse("2027-01-02T08:00:00Z") + date!.end * 60_000;
    const isMemory = async (at: number) => asks.isMemory((await asks.findAsk(id))!, new Date(at));
    expect(await isMemory(ends)).toBe(false);
    expect(await isMemory(ends + 60_000)).toBe(true);

    session.userId = "alex-1";
    await send(routes.cancel, {}, planId);
    expect(await isMemory(ends + 60_000)).toBe(false);
  });

  it("is on the lists of both of them, with whose turn it is", async () => {
    session.userId = "lists-1";
    const first = await send(routes.ask, { ask: ASK, timeZone: LA });
    vi.setSystemTime(NOW.getTime() + 1000);
    const { id, token } = first.body;
    const mine = { id, token, to: "Sam", from: "Alex", look: ASK.look, mine: true };
    expect(await asks.listAsks("lists-1")).toEqual([{ ...mine, state: "waiting" }]);
    expect(await asks.listAsks("lists-2")).toEqual([]);

    session.userId = "lists-2";
    await send(routes.reply, { token, answer: ANSWER });
    expect(await asks.listAsks("lists-1")).toEqual([{ ...mine, state: "yes" }]);
    expect(await asks.listAsks("lists-2")).toEqual([{ ...mine, mine: false, state: "yes" }]);
  });

  it("shows on both sides when Alex calls it off, for good", async () => {
    const { id, token, planId } = await setDate();
    session.userId = "alex-1";
    expect((await send(routes.cancel, {}, planId)).status).toBe(200);
    expect(await askerSees(id)).toMatchObject({ state: "off", planId, date: { day: "2027-01-02" } });
    expect(await linkView(token)).toMatchObject({ state: "off", date: { day: "2027-01-02" } });
    expect(await send(routes.plans, { half: HALF }, id)).toEqual(refusal(409));
    expect(await send(routes.date, ANY_CHOICE, id)).toEqual(refusal(409));
    expect(await send(routes.reply, { token, answer: ANSWER })).toEqual(refusal(403));
  });

  it("isn't set after two months, when we forget where Sam was coming from", async () => {
    const { id } = await plannedAsk();
    const later = (days: number) => new Date(NOW.getTime() + days * 24 * HOUR);
    await asks.forgetOldAreas(later(61));
    expect((await asks.findAsk(id))?.ask).toMatchObject({
      answer: { area: { label: ANSWER.area!.label } },
      plans: expect.anything(),
    });
    await asks.forgetOldAreas(later(63));
    const { answer, plans } = (await asks.findAsk(id))!.ask;
    expect(plans).toBeNull();
    expect(answer).not.toHaveProperty("area");
    expect(answer).toMatchObject({ picks: ANSWER.picks, note: ANSWER.note });
    expect(await send(routes.plans, { half: HALF }, id)).toEqual(refusal(409));
  });

  it("can only be something that was on offer, and only once", async () => {
    const { id, plans } = await plannedAsk();
    const choice = toChoice(plans[0]);
    const elsewhere = choice.stops.map((stop) => ({ ...stop, place: "somewhere-else" }));
    expect(await send(routes.date, { choice: { ...choice, stops: elsewhere }, mode: "share" }, id)).toEqual(refusal(409));
    expect(await send(routes.date, { choice: { ...choice, start: 3 * 60 }, mode: "share" }, id)).toEqual(refusal(409));
    expect(await send(routes.date, { choice }, id)).toEqual(refusal(400));
    expect((await askerSees(id))?.state).toBe("yes");

    expect((await send(routes.date, { choice, mode: "share" }, id)).status).toBe(200);
    expect(await send(routes.date, { choice, mode: "share" }, id)).toEqual(refusal(409));
    expect(await send(routes.plans, { half: HALF }, id)).toEqual(refusal(409));
    expect(await rows("SELECT id FROM date_plans WHERE invite_id = ?", id)).toHaveLength(1);
  });

  it("is set once when two tabs try at the same moment", async () => {
    const { id, plans } = await plannedAsk();
    const saved = (await asks.findAsk(id))!;
    const set = await Promise.all([
      asks.setDate(saved, plans[0], "share"),
      asks.setDate(saved, plans[1], "surprise"),
    ]);
    const [planId, ...others] = set.filter(Boolean);
    expect(others).toEqual([]);
    expect(await rows("SELECT id FROM date_plans WHERE invite_id = ?", id)).toEqual([{ id: planId }]);
    expect(await rows("SELECT kind FROM notification_jobs WHERE plan_id = ?", planId!)).toEqual([{ kind: "plan_ready" }]);
  });

  it("isn't set from plans that were replaced in the meantime", async () => {
    const { id, plans } = await plannedAsk();
    const before = (await asks.findAsk(id))!;
    vi.setSystemTime(NOW.getTime() + 1000);
    await send(routes.plans, { half: { ...HALF, picks: ["bookstore"] } }, id);

    expect(await asks.setDate(before, plans[0], "share")).toBeNull();
    const after = (await asks.findAsk(id))!;
    expect(after.invite.status).toBe("pending");
    expect(after.ask.answer?.area).toBeDefined();
    expect(await rows("SELECT id FROM date_plans WHERE invite_id = ?", id)).toEqual([]);
  });

  it("can't land on another day than the one Alex was looking at", async () => {
    const times: TimeKey[] = ["2027-01-02/evening", "2027-01-03/evening"];
    const { id } = await answeredAsk(null, {}, { times });
    const choiceFor = async (time: TimeKey) => {
      const { body } = await send(routes.plans, { half: { ...HALF, times: [time] } }, id);
      return toChoice(body.plans[0]);
    };
    const saturday = await choiceFor(times[0]);
    const sunday = await choiceFor(times[1]);
    // The same places at the same hour, so only the plan itself can say which day it is.
    expect(sunday).toEqual({ ...saturday, id: expect.any(String) });

    expect(await send(routes.date, { choice: saturday, mode: "share" }, id)).toEqual(refusal(409));
    expect((await send(routes.date, { choice: sunday, mode: "share" }, id)).status).toBe(200);
    expect(await rows("SELECT selected_date FROM date_plans WHERE invite_id = ?", id)).toEqual([
      { selected_date: "2027-01-03" },
    ]);
  });

  it("goes to someone without an account by the link, not by email", async () => {
    const { id, planId } = await setDate();
    session.userId = "alex-1";
    expect((await send(routes.edit, {}, planId)).status).toBe(409);
    expect((await send(routes.cancel, {}, planId)).status).toBe(200);

    expect(outside.emails.map((email) => email.kind)).toEqual(["ask-answered"]);
    expect(
      await rows(
        "SELECT kind, channel, status, last_error_code FROM notification_jobs WHERE invite_id = ? OR plan_id = ? ORDER BY kind",
        id,
        planId,
      ),
    ).toEqual([
      { kind: "ask_answered", channel: "email", status: "sent", last_error_code: null },
      { kind: "date_canceled", channel: "email", status: "canceled", last_error_code: "recipient_email_missing" },
      { kind: "plan_ready", channel: "email", status: "canceled", last_error_code: "recipient_email_missing" },
    ]);
  });

  it("can be claimed by whoever opened the finished link, but not by Alex or a stranger", async () => {
    const { id, token, planId } = await setDate();
    const opened = await redeem(token);
    expect(opened.headers.get("location")).toBe(`http://localhost/plan/${planId}`);
    const cookie = verifyPlanCapability(opened.cookies.get(planCapabilityCookieName(planId))!.value, SECRET);
    if (!cookie.valid) throw new Error("The cookie doesn't open the plan");
    const capability = cookie.claims;

    const emailAddresses = [{ emailAddress: "sam@example.com", verification: { status: "verified" } }];
    const plan = { id: planId, senderId: "alex-1", recipientId: null, inviteId: id, capabilityVersion: 1 };
    expect(claims.mayClaimPlan(plan, "", { userId: "stranger-1", emailAddresses })).toBe(false);
    expect(claims.mayClaimPlan(plan, "", { userId: "alex-1", emailAddresses, capability })).toBe(false);
    expect(claims.mayClaimPlan(plan, "", { userId: "sam-1", emailAddresses, capability })).toBe(true);

    expect(await claims.claimPlanRecipient(planId, id, "sam-1")).toEqual({
      claimed: true,
      recipientId: "sam-1",
      capabilityVersion: 2,
    });
    // It is theirs now, so neither the link nor the cookie opens it for anyone else.
    expect((await redeem(token)).cookies.getAll()).toEqual([]);
    const unclaimed = { ...plan, capabilityVersion: 2 };
    expect(claims.mayClaimPlan(unclaimed, "", { userId: "sam-2", emailAddresses, capability })).toBe(false);
  });

  it("goes straight to Sam's account when they answered signed in", async () => {
    await client.execute(`INSERT INTO push_subscriptions (id, user_id, endpoint, p256dh, auth)
      VALUES ('sams-phone', 'sam-1', 'https://push.example.com/1', 'key', 'auth')`);
    const { token, planId } = await setDate("sam-1", "surprise");

    const [plan] = await rows("SELECT * FROM date_plans WHERE id = ?", planId);
    expect(plan).toMatchObject({ recipient_id: "sam-1", notification_mode: "surprise" });
    expect(outside.sendPush).toHaveBeenCalledExactlyOnceWith(
      "sams-phone",
      "sam-1",
      expect.objectContaining({
        url: `/invite/${token}`,
        body: "Alex has a date all planned for you ✨",
      }),
    );
    // The finished link takes Sam there as well, once we know that it's Sam.
    session.userId = "sam-1";
    const opened = await redeem(token);
    expect(opened.headers.get("location")).toBe(`http://localhost/plan/${planId}`);
    expect(opened.cookies.getAll()).toEqual([]);
    session.userId = null;
    const signIn = new URL((await redeem(token)).headers.get("location")!);
    expect(signIn.pathname).toBe("/login");
    expect(validatedLoginReturnPath(signIn.searchParams.get("returnTo"))).toBe(`/plan/${planId}`);

    // A surprise stays one until half past six on the day.
    const seenAt = (iso: string) =>
      areRecipientPlanDetailsVisible(
        {
          notificationMode: "surprise",
          confirmedAt: String(plan.confirmed_at),
          revealedAt: null,
          selectedDate: String(plan.selected_date),
          selectedTime: String(plan.selected_time),
          timezone: String(plan.timezone),
        },
        new Date(iso),
      );
    expect(seenAt("2027-01-03T02:29:00Z")).toBe(false);
    expect(seenAt("2027-01-03T02:30:00Z")).toBe(true);
  });
});

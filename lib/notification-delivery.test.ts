import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  jobs: [] as Array<Record<string, unknown>>,
  selections: [] as Array<Array<Record<string, unknown>>>,
}));

const mocks = vi.hoisted(() => ({
  sendAskAnsweredEmail: vi.fn(),
  sendAskDeclinedEmail: vi.fn(),
  sendDateCanceledEmail: vi.fn(),
  sendSpotReadyEmail: vi.fn(),
  sendPushToSubscription: vi.fn(),
  markCanceled: vi.fn(),
  markFailed: vi.fn(),
  markSent: vi.fn(),
  schedule: vi.fn(),
}));

vi.mock("@clerk/nextjs/server", () => ({
  clerkClient: async () => ({
    users: {
      getUser: async () => ({
        firstName: "Sender",
        emailAddresses: [{ emailAddress: "sender@example.test" }],
      }),
    },
  }),
}));

vi.mock("@/lib/db", () => ({
  getDbClient: () => ({}),
  db: {
    select: () => ({
      from: () => ({
        where: () => ({
          limit: async () => state.selections.shift() ?? [],
          orderBy: async () => state.selections.shift() ?? [],
        }),
      }),
    }),
  },
}));

vi.mock("@/lib/email", () => ({
  sendAskAnsweredEmail: mocks.sendAskAnsweredEmail,
  sendAskDeclinedEmail: mocks.sendAskDeclinedEmail,
  sendDateCanceledEmail: mocks.sendDateCanceledEmail,
  sendInviteEmail: vi.fn(),
  sendPlanNotificationEmail: vi.fn(),
  sendSpotReadyEmail: mocks.sendSpotReadyEmail,
}));

vi.mock("@/lib/notification-outbox", () => ({
  claimNotificationJobs: async () => state.jobs,
  claimInviteNotificationJobs: vi.fn(),
  claimPlanNotificationJobs: vi.fn(),
  markNotificationCanceled: mocks.markCanceled,
  markNotificationFailed: mocks.markFailed,
  markNotificationSent: mocks.markSent,
}));

vi.mock("@/lib/notification-queue", () => ({
  scheduleNotificationDelivery: mocks.schedule,
}));

vi.mock("@/lib/push", () => ({
  sendPushToSubscription: mocks.sendPushToSubscription,
}));

import { deliverPendingNotificationJobs } from "./notification-delivery";

const invite = {
  id: "invite-1",
  senderId: "sender-1",
  recipientName: "Recipient",
  recipientEmail: "recipient@example.test",
  token: "invite-token",
};

function plan(recipientId: string | null) {
  return {
    id: "plan-1",
    inviteId: invite.id,
    senderId: "sender-1",
    recipientId,
    notificationMode: "surprise",
    selectedDateLabel: "Friday",
    selectedTimeLabel: "6:30 PM",
    selectedActivities: "[]",
    selectedActivityVenues: "{}",
    selectedEntree: null,
    selectedEntreeVenue: null,
  };
}

beforeEach(() => {
  state.jobs = [];
  state.selections = [];
  vi.clearAllMocks();
  mocks.schedule.mockResolvedValue(true);
});

describe("notification delivery policy", () => {
  it("links claimed recipients through authenticated plan access", async () => {
    state.jobs = [{
      id: "email-job",
      planId: "plan-1",
      inviteId: null,
      channel: "email",
      targetId: "email",
      kind: "plan_ready",
      attempts: 1,
    }];
    state.selections = [[plan("recipient-1")], [invite], []];
    mocks.sendSpotReadyEmail.mockResolvedValue(undefined);

    await deliverPendingNotificationJobs();

    expect(mocks.sendSpotReadyEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        planId: "plan-1",
        inviteToken: undefined,
        deliveryKey: "email-job",
      }),
    );
    expect(mocks.markSent).toHaveBeenCalledWith({}, "email-job");
  });

  it("uses the stable job id to replace a retried push on one subscription", async () => {
    state.jobs = [{
      id: "push-job",
      planId: "plan-1",
      inviteId: null,
      channel: "push",
      targetId: "subscription-1",
      kind: "plan_ready",
      attempts: 2,
    }];
    state.selections = [[plan("recipient-1")], [invite]];
    mocks.sendPushToSubscription.mockResolvedValue("sent");

    await deliverPendingNotificationJobs();

    expect(mocks.sendPushToSubscription).toHaveBeenCalledWith(
      "subscription-1",
      "recipient-1",
      expect.objectContaining({
        url: "/plan/plan-1",
        tag: "push-job",
      }),
    );
    expect(mocks.markSent).toHaveBeenCalledWith({}, "push-job");
  });

  it("calls the asker what the card called them, not what their account does", async () => {
    state.jobs = [{
      id: "push-job",
      planId: "plan-1",
      inviteId: null,
      channel: "push",
      targetId: "subscription-1",
      kind: "plan_ready",
      attempts: 1,
    }];
    state.selections = [[plan("recipient-1")], [invite], [{ fromName: "Alex" }]];
    mocks.sendPushToSubscription.mockResolvedValue("sent");

    await deliverPendingNotificationJobs();

    expect(mocks.sendPushToSubscription).toHaveBeenCalledWith(
      "subscription-1",
      "recipient-1",
      expect.objectContaining({ body: expect.stringMatching(/^Alex has a date/) }),
    );
  });

  it("schedules a durable wake-up at the outbox retry time", async () => {
    state.jobs = [{
      id: "failed-push-job",
      planId: "plan-1",
      inviteId: null,
      channel: "push",
      targetId: "subscription-1",
      kind: "plan_ready",
      attempts: 2,
    }];
    state.selections = [[plan("recipient-1")], [invite]];
    mocks.sendPushToSubscription.mockResolvedValue("transient_failure");
    mocks.markFailed.mockResolvedValue("failed");

    await expect(deliverPendingNotificationJobs()).resolves.toEqual({
      sent: 0,
      failed: 1,
      exhausted: 0,
      canceled: 0,
    });

    expect(mocks.markFailed).toHaveBeenCalledWith(
      {},
      "failed-push-job",
      "push_provider_failed",
      4,
      2,
    );
    expect(mocks.schedule).toHaveBeenCalledWith({
      idempotencyKey: "notification-retry:failed-push-job:2",
      reason: "retry",
      delaySeconds: 240,
    });
  });

  it("tells the asker about an answer, without a plan to go with it", async () => {
    state.jobs = [{
      id: "answered-job",
      planId: null,
      inviteId: "invite-1",
      channel: "email",
      targetId: "email",
      kind: "ask_answered",
      attempts: 1,
    }];
    state.selections = [[invite]];

    await expect(deliverPendingNotificationJobs()).resolves.toMatchObject({ sent: 1, failed: 0 });

    expect(mocks.sendAskAnsweredEmail).toHaveBeenCalledWith({
      askerEmail: "sender@example.test",
      askedName: "Recipient",
      askId: "invite-1",
      deliveryKey: "answered-job",
    });
    expect(mocks.markSent).toHaveBeenCalledWith({}, "answered-job");
  });

  it("passes on what came with a no", async () => {
    state.jobs = [{
      id: "declined-job",
      planId: null,
      inviteId: "invite-1",
      channel: "email",
      targetId: "email",
      kind: "ask_declined",
      attempts: 1,
    }];
    state.selections = [[invite], [{ declineNote: "Not right now." }]];

    await expect(deliverPendingNotificationJobs()).resolves.toMatchObject({ sent: 1, failed: 0 });

    expect(mocks.sendAskDeclinedEmail).toHaveBeenCalledWith({
      askerEmail: "sender@example.test",
      askedName: "Recipient",
      note: "Not right now.",
      deliveryKey: "declined-job",
    });
  });

  it("skips emails about a plan when the link was sent by hand", async () => {
    const job = (id: string, kind: string) => ({
      id,
      planId: "plan-1",
      inviteId: null,
      channel: "email",
      targetId: "email",
      kind,
      attempts: 1,
    });
    const saved = [[plan(null)], [{ ...invite, recipientEmail: "" }], [{ fromName: "Alex" }]];
    state.jobs = [job("ready-job", "plan_ready"), job("canceled-job", "date_canceled")];
    state.selections = [...saved, ...saved];

    await expect(deliverPendingNotificationJobs()).resolves.toEqual({
      sent: 0,
      failed: 0,
      exhausted: 0,
      canceled: 2,
    });

    expect(mocks.markCanceled).toHaveBeenCalledWith({}, "ready-job", "recipient_email_missing");
    expect(mocks.markCanceled).toHaveBeenCalledWith({}, "canceled-job", "recipient_email_missing");
    expect(mocks.sendSpotReadyEmail).not.toHaveBeenCalled();
    expect(mocks.sendDateCanceledEmail).not.toHaveBeenCalled();
    expect(mocks.markFailed).not.toHaveBeenCalled();
  });

  it("logs one JSON line per failed job with the reason and whether it retries", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    state.jobs = [{
      id: "failed-email-job",
      planId: "plan-1",
      inviteId: null,
      channel: "email",
      targetId: "recipient@example.test",
      kind: "plan_ready",
      attempts: 6,
    }];
    state.selections = [[plan("recipient-1")], [invite], []];
    mocks.sendSpotReadyEmail.mockRejectedValue(new Error("Resend refused recipient@example.test"));
    mocks.markFailed.mockResolvedValue("exhausted");

    await deliverPendingNotificationJobs();

    const line = String(error.mock.calls[0]?.[0]);
    expect(JSON.parse(line)).toEqual({
      event: "notification_delivery_failed",
      reason: "delivery_failed",
      route: "/api/notifications/process",
      jobId: "failed-email-job",
      kind: "plan_ready",
      channel: "email",
      attempt: 6,
      outcome: "exhausted",
      error: "Error: Resend refused [email]",
    });
    expect(line).not.toContain("recipient@example.test");
  });
});

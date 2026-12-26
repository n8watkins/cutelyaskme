import { clerkClient } from "@clerk/nextjs/server";
import { eq } from "drizzle-orm";
import { getDbClient, db } from "@/lib/db";
import { asks, datePlans, invites, planStops } from "@/lib/db/schema";
import {
  sendAskAnsweredEmail,
  sendAskDeclinedEmail,
  sendDateCanceledEmail,
  sendInviteEmail,
  sendPlanNotificationEmail,
  sendSpotReadyEmail,
} from "@/lib/email";
import {
  claimNotificationJobs,
  claimInviteNotificationJobs,
  claimPlanNotificationJobs,
  markNotificationCanceled,
  markNotificationFailed,
  markNotificationSent,
  type InviteNotificationKind,
  type PlanNotificationKind,
  type ClaimedNotificationJob,
} from "@/lib/notification-outbox";
import { scheduleNotificationDelivery } from "@/lib/notification-queue";
import { sendPushToSubscription } from "@/lib/push";
import type { Venue } from "@/lib/venues";
import { readPlanStops } from "@/lib/plan-stops";
import { errorSummary, logError, logWarn, safeCode } from "@/lib/log";

const ROUTE = "/api/notifications/process";

/** The HTTP status on a Clerk API error, if it has one. */
function clerkStatus(error: unknown): number | undefined {
  const status = (error as { status?: unknown } | null)?.status;
  return typeof status === "number" ? status : undefined;
}

function safeParse<T>(value: string | null, fallback: T): T {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

async function senderDisplayName(senderId: string): Promise<string> {
  try {
    const clerk = await clerkClient();
    const sender = await clerk.users.getUser(senderId);
    return (
      sender.firstName ??
      sender.emailAddresses[0]?.emailAddress?.split("@")[0] ??
      "Someone special"
    );
  } catch (error) {
    logWarn({
      event: "clerk_lookup_failed",
      reason: "sender_name",
      route: ROUTE,
      clerkStatus: clerkStatus(error),
      error: errorSummary(error),
    });
    return "Someone special";
  }
}

async function senderEmailAddress(senderId: string): Promise<string> {
  const clerk = await clerkClient();
  const sender = await clerk.users.getUser(senderId);
  const email = sender.emailAddresses[0]?.emailAddress;
  if (!email) throw new Error("sender_email_missing");
  return email;
}

export async function deliverPlanNotificationJobs(
  planId: string,
  kind: PlanNotificationKind,
): Promise<NotificationDeliverySummary> {
  const client = getDbClient();
  const jobs = await claimPlanNotificationJobs(client, planId, kind);
  return deliverClaimedNotificationJobs(jobs);
}

export async function deliverInviteNotificationJobs(
  inviteId: string,
  kind: InviteNotificationKind,
): Promise<NotificationDeliverySummary> {
  const jobs = await claimInviteNotificationJobs(getDbClient(), inviteId, kind);
  return deliverClaimedNotificationJobs(jobs);
}

export async function deliverPendingNotificationJobs(
  limit = 20,
): Promise<NotificationDeliverySummary> {
  return deliverClaimedNotificationJobs(await claimNotificationJobs(getDbClient(), limit));
}

async function deliverClaimedNotificationJobs(
  jobs: ClaimedNotificationJob[],
): Promise<NotificationDeliverySummary> {
  if (jobs.length === 0) return { sent: 0, failed: 0, exhausted: 0, canceled: 0 };

  const client = getDbClient();
  let sent = 0;
  let failed = 0;
  let exhausted = 0;
  let canceled = 0;

  for (const job of jobs) {
    try {
      const [plan] = job.planId
        ? await db.select().from(datePlans).where(eq(datePlans.id, job.planId)).limit(1)
        : [];
      const inviteId = job.inviteId ?? plan?.inviteId;
      const [invite] = inviteId
        ? await db.select().from(invites).where(eq(invites.id, inviteId)).limit(1)
        : [];
      const [ask] = inviteId
        ? await db
            .select({ fromName: asks.fromName, declineNote: asks.declineNote })
            .from(asks)
            .where(eq(asks.inviteId, inviteId))
            .limit(1)
        : [];
      const senderId = invite?.senderId ?? plan?.senderId;
      // On an ask they said what to call them, and that is the name the other person knows.
      const senderName =
        ask?.fromName ?? (senderId ? await senderDisplayName(senderId) : "Someone special");

      if (job.kind === "invite_created") {
        if (!invite) throw new Error("invite_missing");
        await sendInviteEmail({
          recipientName: invite.recipientName,
          recipientEmail: invite.recipientEmail,
          senderName,
          token: invite.token,
          location: invite.location,
          deliveryKey: job.id,
        });
        await markNotificationSent(client, job.id);
        sent += 1;
        continue;
      }

      if (job.kind === "ask_answered" || job.kind === "ask_declined") {
        if (!invite) throw new Error("invite_missing");
        const askerEmail = await senderEmailAddress(invite.senderId);
        const askedName = invite.recipientName;
        if (job.kind === "ask_answered") {
          await sendAskAnsweredEmail({ askerEmail, askedName, askId: invite.id, deliveryKey: job.id });
        } else {
          await sendAskDeclinedEmail({
            askerEmail,
            askedName,
            note: ask?.declineNote ?? "",
            deliveryKey: job.id,
          });
        }
        await markNotificationSent(client, job.id);
        sent += 1;
        continue;
      }

      if (!plan) throw new Error("plan_missing");
      if (job.kind === "sender_plan_completed") {
        if (!invite) throw new Error("invite_missing");
        await sendPlanNotificationEmail({
          senderEmail: await senderEmailAddress(plan.senderId),
          recipientName: invite.recipientName,
          selectedDateLabel: plan.selectedDateLabel,
          planId: plan.id,
          deliveryKey: job.id,
        });
        await markNotificationSent(client, job.id);
        sent += 1;
        continue;
      }

      if (job.kind === "plan_ready" && plan.canceledAt) {
        await markNotificationCanceled(client, job.id, "plan_canceled");
        canceled += 1;
        continue;
      }

      if (job.channel === "push") {
        if (!plan.recipientId) {
          await markNotificationCanceled(client, job.id, "recipient_unclaimed");
          canceled += 1;
          continue;
        }
        // Whoever got an ask has one page for all of it, and that is the link.
        const url = ask && invite ? `/invite/${invite.token}` : `/plan/${plan.id}`;
        const pushResult = await sendPushToSubscription(
            job.targetId,
            plan.recipientId,
            job.kind === "date_canceled"
              ? {
                  title: "A little change of plans 💌",
                  body: ask
                    ? `${senderName} had to call off your date.`
                    : "Tonight's plan was called off - more soon 💌",
                  url,
                  tag: job.id,
                }
              : {
                  title:
                    plan.notificationMode === "share"
                      ? "Your date is set! 📍"
                      : "A surprise awaits ✨",
                  body:
                    plan.notificationMode === "share"
                      ? `${senderName} locked in the spots for your date - tap to see the plan.`
                      : `${senderName} has a date all planned for you ✨`,
                  url,
                  tag: job.id,
                },
        );
        if (pushResult === "missing" || pushResult === "dead") {
          await markNotificationCanceled(client, job.id, `push_subscription_${pushResult}`);
          canceled += 1;
          continue;
        }
        if (pushResult === "transient_failure") {
          throw new Error("push_provider_failed");
        }
      } else {
        if (!invite) throw new Error("invite_missing");
        // The asker sent the link by hand, so there is nobody to write to.
        if (!invite.recipientEmail) {
          await markNotificationCanceled(client, job.id, "recipient_email_missing");
          canceled += 1;
          continue;
        }
        if (job.kind === "date_canceled") {
          await sendDateCanceledEmail({
            recipientEmail: invite.recipientEmail,
            recipientName: invite.recipientName,
            senderName,
            selectedDateLabel: plan.selectedDateLabel,
            deliveryKey: job.id,
          });
        } else {
          const normalizedStops = await db
            .select()
            .from(planStops)
            .where(eq(planStops.planId, plan.id))
            .orderBy(planStops.position);
          const stops = readPlanStops(plan, normalizedStops);
          const venues =
            plan.notificationMode === "share"
              ? stops.flatMap((stop) => {
                  const venue = safeParse<Venue | null>(stop.venue, null);
                  return venue
                    ? [{
                        name: venue.name,
                        address: venue.address,
                        lat: venue.lat,
                        lng: venue.lng,
                      }]
                    : [];
                })
              : [];
          await sendSpotReadyEmail({
            mode: plan.notificationMode === "share" ? "share" : "surprise",
            recipientEmail: invite.recipientEmail,
            recipientName: invite.recipientName,
            senderName,
            selectedDateLabel: plan.selectedDateLabel,
            selectedTimeLabel: plan.selectedTimeLabel,
            planId: plan.id,
            inviteToken: plan.recipientId ? undefined : invite.token,
            venues,
            deliveryKey: job.id,
          });
        }
      }

      await markNotificationSent(client, job.id);
      sent += 1;
    } catch (error) {
      const errorCode =
        error instanceof Error && /^[a-z0-9_-]{1,64}$/i.test(error.message)
          ? error.message
          : "delivery_failed";
      const retryDelayMinutes = Math.min(60, 2 ** Math.min(job.attempts, 5));
      const status = await markNotificationFailed(
        client,
        job.id,
        errorCode,
        retryDelayMinutes,
        job.attempts,
      );
      // One line per failed job: what it was, why, and whether it retries.
      // Errors are masked (Clerk and email errors can quote addresses).
      logError({
        event: "notification_delivery_failed",
        reason: errorCode,
        route: ROUTE,
        jobId: safeCode(job.id),
        kind: job.kind,
        channel: job.channel,
        attempt: job.attempts,
        outcome: status === "exhausted" ? "exhausted" : "retry",
        retryInMinutes: status === "exhausted" ? undefined : retryDelayMinutes,
        clerkStatus: clerkStatus(error),
        error: errorCode === "delivery_failed" ? errorSummary(error) : undefined,
      });
      if (status === "exhausted") exhausted += 1;
      else {
        failed += 1;
        await scheduleNotificationDelivery({
          idempotencyKey: `notification-retry:${job.id}:${job.attempts}`,
          reason: "retry",
          delaySeconds: retryDelayMinutes * 60,
        });
      }
    }
  }

  return { sent, failed, exhausted, canceled };
}

export type NotificationDeliverySummary = {
  sent: number;
  failed: number;
  exhausted: number;
  canceled: number;
};

import { auth, currentUser } from "@clerk/nextjs/server";
import { db } from "@/lib/db";
import { invites, datePlans, dateRatings, venueVerdicts, planStops } from "@/lib/db/schema";
import { and, eq, ne, or, inArray, desc, sql } from "drizzle-orm";
import Link from "next/link";
import type { ReactNode } from "react";
import { AskList } from "@/components/AskList";
import { CopyLinkButton } from "@/components/CopyLinkButton";
import { EnableNotifications } from "@/components/EnableNotifications";
import { HistoryMap, type HistoryPoint } from "@/components/HistoryMap";
import { DateReviewModal } from "@/components/DateReviewModal";
import type { VerdictStop } from "@/components/VenueVerdicts";
import { listAsks } from "@/lib/asks";
import { picturePath } from "@/lib/pictures";
import { pickReviewPromptPlan, reviewPromptTitle } from "@/lib/review-prompt";
import { ACTIVITY_ICONS, type Venue } from "@/lib/venues";
import { classifyPlanDate } from "@/lib/plan-time";
import { readPlanStops } from "@/lib/plan-stops";
import { areRecipientPlanDetailsVisible } from "@/lib/plan-visibility";

function parseJson<T>(json: string | null, fallback: T): T {
  if (!json) return fallback;
  try { return JSON.parse(json) as T; } catch { return fallback; }
}

export default async function DashboardPage() {
  const { userId } = await auth();
  if (!userId) return null;

  const me = await currentUser();
  const myEmail = me?.emailAddresses?.[0]?.emailAddress?.toLowerCase() ?? null;

  const [asks, allInvites, myPlans] = await Promise.all([
    listAsks(userId),
    db
      .select()
      .from(invites)
      .where(eq(invites.senderId, userId))
      .orderBy(desc(invites.createdAt)),
    db
      .select()
      .from(datePlans)
      .where(
        or(eq(datePlans.senderId, userId), eq(datePlans.recipientId, userId)),
      )
      .orderBy(desc(datePlans.completedAt)),
  ]);

  // Once an ask is a date, it's in the list of dates below.
  const openAsks = asks.filter((ask) => ask.state !== "set" && ask.state !== "off");
  const myTurn = openAsks.filter((ask) => ask.mine && ask.state === "yes");
  const otherAsks = openAsks.filter((ask) => !myTurn.includes(ask));
  // From before asks. Those keep the list and the planner they started with.
  const askIds = new Set(asks.map((ask) => ask.id));
  const sentInvites = allInvites.filter((invite) => !askIds.has(invite.id));

  const completedPlans = myPlans.filter((p) => p.completedAt !== null);
  const normalizedStops = myPlans.length
    ? await db
        .select()
        .from(planStops)
        .where(inArray(planStops.planId, myPlans.map((plan) => plan.id)))
        .orderBy(planStops.position)
    : [];
  const stopsByPlan = new Map(
    myPlans.map((plan) => [
      plan.id,
      readPlanStops(
        plan,
        normalizedStops.filter((stop) => stop.planId === plan.id),
      ),
    ]),
  );
  // Split by the date itself: upcoming (today or later) vs past.
  // F4: canceled plans never count as upcoming. They live in Past, badged.
  const now = new Date();
  const hiddenSurprisePlanIds = new Set(
    completedPlans
      .filter(
        (plan) =>
          plan.senderId !== userId && !areRecipientPlanDetailsVisible(plan, now),
      )
      .map((plan) => plan.id),
  );
  // Only for the map and the stats: a date that was called off isn't one of them.
  const keptPlans = completedPlans.filter((plan) => !plan.canceledAt);
  const plansWithVisibleDetails = keptPlans.filter(
    (plan) => !hiddenSurprisePlanIds.has(plan.id),
  );
  const upcomingPlans = completedPlans.filter(
    (plan) => {
      const classification = classifyPlanDate(plan.selectedDate, plan.timezone, now);
      return !plan.canceledAt && (classification === "today" || classification === "future");
    },
  );
  const pastPlans = completedPlans.filter(
    (plan) => !upcomingPlans.includes(plan),
  );

  // F5: the soonest upcoming date is the hero; the rest list below it.
  const upcomingSorted = [...upcomingPlans].sort((a, b) =>
    (a.selectedDate ?? "") < (b.selectedDate ?? "") ? -1 : 1,
  );
  const heroPlan = upcomingSorted[0] ?? null;
  const laterPlans = upcomingSorted.slice(1);

  const planByInvite = Object.fromEntries(
    completedPlans
      .filter((p) => p.inviteId)
      .map((p) => [p.inviteId!, p.id]),
  );

  // Fetch invite details for completed plans so we can show recipient names
  const inviteIds = completedPlans.map((p) => p.inviteId).filter(Boolean) as string[];
  const planInvites = inviteIds.length
    ? await db
        .select({ id: invites.id, recipientName: invites.recipientName })
        .from(invites)
        .where(inArray(invites.id, inviteIds))
    : [];
  /** The other one's name, whichever side of the date this is. */
  const otherName = new Map([
    ...planInvites.map((invite): [string, string] => [invite.id, invite.recipientName]),
    ...asks.filter((ask) => !ask.mine).map((ask): [string, string] => [ask.id, ask.from]),
  ]);
  const nameFor = (plan: { inviteId: string | null; senderId: string }) =>
    plan.inviteId && (plan.senderId === userId || askIds.has(plan.inviteId))
      ? (otherName.get(plan.inviteId) ?? null)
      : null;

  // Dates I've been invited to — matched by the email the sender used.
  const invitedToMe = myEmail
    ? await db
        .select()
        .from(invites)
        .where(and(sql`lower(${invites.recipientEmail}) = ${myEmail}`, ne(invites.senderId, userId)))
        .orderBy(desc(invites.createdAt))
    : [];
  const invitedInviteIds = invitedToMe.map((i) => i.id);
  const invitedPlans = invitedInviteIds.length
    ? await db
        .select({ id: datePlans.id, inviteId: datePlans.inviteId })
        .from(datePlans)
        .where(inArray(datePlans.inviteId, invitedInviteIds))
    : [];
  const myPlanByInvite = Object.fromEntries(
    invitedPlans.filter((p) => p.inviteId).map((p) => [p.inviteId!, p.id]),
  );

  // Your verdicts → "Your places" + status overlay on the map.
  const myVerdicts = await db
    .select()
    .from(venueVerdicts)
    .where(eq(venueVerdicts.userId, userId))
    .orderBy(desc(venueVerdicts.createdAt));
  const statusByVenueId = new Map(myVerdicts.map((v) => [v.venueId, v.status]));

  // F3: "How did your date go?" — prompt once about the most recently ended
  // confirmed plan this user hasn't rated or swiped verdicts for. The client
  // adds a ca:reviewPrompted:<planId> localStorage flag so dismissing it never
  // re-prompts either.
  const myRatings = await db
    .select({ planId: dateRatings.planId })
    .from(dateRatings)
    .where(eq(dateRatings.raterId, userId));
  const reviewedPlanIds = new Set<string>([
    ...myRatings.map((r) => r.planId),
    ...myVerdicts.map((v) => v.planId),
  ]);
  const reviewPlan = pickReviewPromptPlan(myPlans, reviewedPlanIds, now, stopsByPlan);
  let reviewStops: VerdictStop[] = [];
  if (reviewPlan) {
    reviewStops = (stopsByPlan.get(reviewPlan.id) ?? []).flatMap((stop) => {
      const venue = parseJson<Venue | null>(stop.venue, null);
      return venue
        ? [{ activity: stop.kind === "entree" ? "__entree__" : stop.activity, venue }]
        : [];
    });
  }

  type PlaceItem = { venue: Venue; activity: string | null };
  const likedPlaces: PlaceItem[] = myVerdicts
    .filter((v) => v.status === "liked")
    .map((v) => ({ venue: parseJson<Venue>(v.venue, {} as Venue), activity: v.activity }));
  const dislikedPlaces: PlaceItem[] = myVerdicts
    .filter((v) => v.status === "disliked")
    .map((v) => ({ venue: parseJson<Venue>(v.venue, {} as Venue), activity: v.activity }));

  // "Our map" — every venue from your plans that has coordinates.
  const mapPoints: HistoryPoint[] = [];
  for (const plan of myPlans) {
    if (plan.canceledAt || hiddenSurprisePlanIds.has(plan.id)) continue;
    const entries = (stopsByPlan.get(plan.id) ?? []).flatMap((stop) => {
      const venue = parseJson<Venue | null>(stop.venue, null);
      return venue ? [{ activity: stop.activity, venue }] : [];
    });
    for (const { activity, venue } of entries) {
      if (venue && typeof venue.lat === "number" && typeof venue.lng === "number") {
        mapPoints.push({
          id: `${plan.id}-${venue.id}`,
          name: venue.name,
          address: venue.address,
          lat: venue.lat,
          lng: venue.lng,
          dateLabel: plan.selectedDateLabel,
          activity,
          status: statusByVenueId.get(venue.id) ?? "neutral",
        });
      }
    }
  }

  // Profile stats.
  function mode(arr: string[]): string | null {
    const counts: Record<string, number> = {};
    let best: string | null = null;
    let bestN = 0;
    for (const x of arr) {
      counts[x] = (counts[x] ?? 0) + 1;
      if (counts[x] > bestN) {
        bestN = counts[x];
        best = x;
      }
    }
    return best;
  }
  const totalDates = keptPlans.length;
  const favCuisine = mode(
    plansWithVisibleDetails
      .map((p) => p.selectedEntree)
      .filter((e): e is string => !!e && e !== "Surprise me"),
  );
  const allActivities: string[] = [];
  for (const p of plansWithVisibleDetails) {
    try {
      allActivities.push(...(JSON.parse(p.selectedActivities) as string[]));
    } catch {}
  }
  const favActivity = mode(allActivities);

  const nothingYet =
    asks.length === 0 && sentInvites.length === 0 && invitedToMe.length === 0 && completedPlans.length === 0;

  // F5 order: act on what's next (review prompt, next date, invites) →
  // browse history (map + stats, past dates, your places).
  return (
    <main className="mx-auto w-full max-w-lg px-4 py-10">
      {reviewPlan && (
        <DateReviewModal
          planId={reviewPlan.id}
          title={reviewPromptTitle(reviewPlan.selectedDate)}
          stops={reviewStops}
        />
      )}

      <div className="mb-8 flex flex-wrap items-center justify-between gap-3">
        <h1 className="whitespace-nowrap text-2xl font-black text-[#3a2530] sm:text-3xl">
          Your dates 💌
        </h1>
        <div className="flex shrink-0 items-center gap-2">
          <Link
            href="/settings"
            aria-label="Settings"
            title="Settings"
            className="rounded-full border-2 border-[#ffd6e8] bg-white px-3 py-2 text-sm font-black text-[#8a6a78] transition hover:bg-[#fff7fb]"
          >
            ⚙️
          </Link>
          <Link
            href="/ask"
            className="whitespace-nowrap rounded-full bg-[#c22f6c] px-4 py-2.5 text-sm font-black text-white shadow-[0_8px_20px_rgba(194,47,108,0.28)] hover:brightness-105 sm:px-5"
          >
            + New ask
          </Link>
        </div>
      </div>

      <div className="mb-8">
        <EnableNotifications />
      </div>

      {nothingYet && (
        <section className="rounded-[28px] border-2 border-[#ffd6e8] bg-white px-6 pb-8 pt-5 text-center">
          {/* eslint-disable-next-line @next/next/no-img-element -- small files from our own site, no resizing service in between */}
          <img src={picturePath("ask")!} alt="" width={220} height={220} className="mx-auto h-44 w-44" />
          <h2 className="text-2xl font-black text-[#3a2530]">Who would you love to ask?</h2>
          <p className="mx-auto mt-1 max-w-xs text-[#7a5a68]">
            Make a card, send the link, and we find a time and a place that works for both of you.
          </p>
          <Link
            href="/ask"
            className="mt-5 inline-flex min-h-12 items-center rounded-full bg-[#c22f6c] px-7 font-black text-white hover:brightness-105"
          >
            Ask someone out
          </Link>
        </section>
      )}

      {myTurn.length > 0 && (
        <section className="mb-8">
          <Heading>Your turn</Heading>
          <AskList asks={myTurn} turn />
        </section>
      )}

      {heroPlan && (
        <section className="mb-8">
          <Heading>💘 Up next</Heading>
          <HeroPlanCard
            plan={heroPlan}
            isSender={heroPlan.senderId === userId}
            name={nameFor(heroPlan)}
            detailsHidden={hiddenSurprisePlanIds.has(heroPlan.id)}
          />
        </section>
      )}

      {laterPlans.length > 0 && (
        <section className="mb-8">
          <Heading>Upcoming dates</Heading>
          <div className="grid gap-3">
            {laterPlans.map((plan) => (
              <PlanCard
                key={plan.id}
                plan={plan}
                isSender={plan.senderId === userId}
                name={nameFor(plan)}
                detailsHidden={hiddenSurprisePlanIds.has(plan.id)}
              />
            ))}
          </div>
        </section>
      )}

      {otherAsks.length > 0 && (
        <section className="mb-8">
          <Heading>Your asks</Heading>
          <AskList asks={otherAsks} />
        </section>
      )}

      {invitedToMe.length > 0 && (
        <section className="mb-8">
          <Heading>Dates you&apos;re invited to</Heading>
          <div className="grid gap-3">
            {invitedToMe.map((invite) => {
              const planId = myPlanByInvite[invite.id];
              return (
                <div
                  key={invite.id}
                  className="flex items-center justify-between gap-3 rounded-[20px] border-2 border-[#e7d9ff] bg-[#faf7ff] p-4"
                >
                  <div className="min-w-0">
                    <p className="font-black text-[#3a2530]">Someone asked you on a date 💌</p>
                    {invite.location && (
                      <p className="truncate text-xs text-[#c0a0b0]">📍 {invite.location}</p>
                    )}
                  </div>
                  {planId ? (
                    <Link
                      href={`/plan/${planId}`}
                      className="shrink-0 rounded-full bg-[#c7a6ff] px-3 py-1 text-xs font-black text-white"
                    >
                      View →
                    </Link>
                  ) : (
                    <Link
                      href={`/invite/${invite.token}`}
                      className="shrink-0 rounded-full bg-[#ff7aaa] px-3 py-1 text-xs font-black text-white"
                    >
                      Respond →
                    </Link>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {sentInvites.length > 0 && (
        <section className="mb-8">
          <Heading>Sent invites</Heading>
          <div className="grid gap-3">
            {sentInvites.map((invite) => {
              const planId = planByInvite[invite.id];
              return (
                <div
                  key={invite.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-[20px] border-2 border-[#ffd6e8] bg-white p-4"
                >
                  <div className="min-w-0 flex-1 basis-24">
                    <p className="font-black text-[#3a2530]">{invite.recipientName}</p>
                    <p className="truncate text-xs text-[#c0a0b0]">{invite.recipientEmail}</p>
                    {invite.location && (
                      <p className="truncate text-xs text-[#c0a0b0]">📍 {invite.location}</p>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <StatusBadge status={invite.status} />
                    {planId ? (
                      <Link
                        href={`/plan/${planId}`}
                        className="rounded-full bg-[#ff7aaa] px-3 py-1 text-xs font-black text-white"
                      >
                        View plan →
                      </Link>
                    ) : (
                      <div className="flex items-center gap-2">
                        <Link
                          href={`/invite/${invite.token}`}
                          className="rounded-full border-2 border-[#ffd6e8] px-3 py-1 text-xs font-black text-[#8a6a78]"
                        >
                          Preview →
                        </Link>
                        <CopyLinkButton token={invite.token} />
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {(mapPoints.length > 0 || totalDates > 0) && (
        <section className="mb-8">
          <div className="flex items-baseline justify-between">
            <Heading>💞 Your map + stats</Heading>
            {mapPoints.length > 0 && (
              <span className="text-xs font-black text-[#8a6a78]">{mapPoints.length} spots</span>
            )}
          </div>
          {mapPoints.length > 0 && (
            <>
              <div className="h-[300px] overflow-hidden rounded-[24px] border-2 border-[#ffd6e8] shadow-sm">
                <HistoryMap points={mapPoints} />
              </div>
              <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] font-black text-[#c0a0b0]">
                <span>🟢 loved</span>
                <span>🔴 nope</span>
                <span>🩷 been there</span>
              </p>
            </>
          )}
          {totalDates > 0 && (
            <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-5">
              <Stat icon="💞" value={totalDates} label={totalDates === 1 ? "date" : "dates"} />
              <Stat icon="📍" value={mapPoints.length} label="places" />
              <Stat icon="❤️" value={likedPlaces.length} label="loved" />
              {favCuisine && <Stat icon="🍽️" value={favCuisine} label="go-to" />}
              {favActivity && <Stat icon="🎯" value={favActivity} label="favorite" />}
            </div>
          )}
        </section>
      )}

      {pastPlans.length > 0 && (
        <section className="mb-8">
          <Heading>Past dates</Heading>
          <div className="grid gap-3">
            {pastPlans.map((plan) => (
              <PlanCard
                key={plan.id}
                plan={plan}
                isSender={plan.senderId === userId}
                name={nameFor(plan)}
                detailsHidden={hiddenSurprisePlanIds.has(plan.id)}
              />
            ))}
          </div>
        </section>
      )}

      {myVerdicts.length > 0 && (
        <section>
          <Heading>⭐ Your places</Heading>
          <p className="mb-3 text-xs text-[#c0a0b0]">
            Loved spots come back as 💞 Reminisce suggestions when you plan your next date.
          </p>
          <div className="grid gap-4">
            {likedPlaces.length > 0 && (
              <div>
                <p className="mb-2 text-xs font-black text-[#5fa86b]">❤️ Loved ({likedPlaces.length})</p>
                <div className="grid gap-2">
                  {likedPlaces.map(({ venue, activity }) => (
                    <PlaceRow key={`l-${venue.id}`} venue={venue} activity={activity} />
                  ))}
                </div>
              </div>
            )}
            {dislikedPlaces.length > 0 && (
              <div>
                <p className="mb-2 text-xs font-black text-[#c0708a]">👎 Not for us ({dislikedPlaces.length})</p>
                <div className="grid gap-2">
                  {dislikedPlaces.map(({ venue, activity }) => (
                    <PlaceRow key={`d-${venue.id}`} venue={venue} activity={activity} />
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>
      )}
    </main>
  );
}

function Heading({ children }: { children: ReactNode }) {
  return <h2 className="mb-3 text-lg font-black text-[#3a2530]">{children}</h2>;
}

function Stat({ icon, value, label }: { icon: string; value: string | number; label: string }) {
  return (
    <div className="rounded-2xl border-2 border-[#ffd6e8] bg-white p-3 text-center">
      <div className="text-lg">{icon}</div>
      <div className="truncate text-sm font-black text-[#3a2530]" title={String(value)}>
        {value}
      </div>
      <div className="text-[10px] font-black uppercase tracking-wide text-[#c0a0b0]">{label}</div>
    </div>
  );
}

type PlanCardPlan = {
  id: string;
  selectedActivities: string;
  selectedDateLabel: string | null;
  selectedTimeLabel: string | null;
  selectedEntree: string | null;
  canceledAt: string | null;
};

function planCardCopy(plan: PlanCardPlan, isSender: boolean, name: string | null) {
  let activities: string[] = [];
  try { activities = JSON.parse(plan.selectedActivities) as string[]; } catch {}
  const who = name ? `Date with ${name}` : isSender ? "You planned this" : "Planned for you";
  const when = [plan.selectedDateLabel, plan.selectedTimeLabel].filter(Boolean).join(" at ");
  return { activities, who, when };
}

// F5 hero: the soonest upcoming date, big enough to act on at a glance.
function HeroPlanCard({
  plan,
  isSender,
  name,
  detailsHidden,
}: {
  plan: PlanCardPlan;
  isSender: boolean;
  name: string | null;
  detailsHidden: boolean;
}) {
  const { activities, who, when } = planCardCopy(plan, isSender, name);
  return (
    <Link
      href={`/plan/${plan.id}`}
      className="block rounded-[24px] border-2 border-[#ffd6e8] bg-white p-5 shadow-sm transition hover:bg-[#fff7fb]"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-lg font-black text-[#3a2530]">{who}</p>
          {when && <p className="mt-1 text-sm font-black text-[#ff7aaa]">{when}</p>}
          {detailsHidden ? (
            <p className="mt-1 text-xs font-black text-[#c0a0b0]">
              Surprise details unlock when the date begins 🎁
            </p>
          ) : activities.length > 0 && (
            <p className="mt-1 text-xs text-[#c0a0b0]">
              {activities.join(" + ")}
              {plan.selectedEntree ? ` · ${plan.selectedEntree}` : ""}
            </p>
          )}
        </div>
        <span className="shrink-0 text-2xl">💘</span>
      </div>
    </Link>
  );
}

function PlanCard({
  plan,
  isSender,
  name,
  detailsHidden,
}: {
  plan: PlanCardPlan;
  isSender: boolean;
  name: string | null;
  detailsHidden: boolean;
}) {
  const { activities, who, when } = planCardCopy(plan, isSender, name);
  const canceled = plan.canceledAt !== null;

  return (
    <Link
      href={`/plan/${plan.id}`}
      className={`block rounded-[20px] border-2 border-[#ffd6e8] bg-white p-4 transition hover:bg-[#fff7fb] ${canceled ? "opacity-70" : ""}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-black text-[#3a2530]">
            {who}
            {canceled && (
              <span className="ml-2 rounded-full bg-[#f6eef2] px-2 py-0.5 align-middle text-[10px] font-black uppercase tracking-wide text-[#c0708a]">
                called off 💔
              </span>
            )}
          </p>
          {when && <p className="mt-0.5 text-sm text-[#8a6a78]">{when}</p>}
          {detailsHidden ? (
            <p className="mt-0.5 text-xs font-black text-[#c0a0b0]">
              Surprise details unlock when the date begins 🎁
            </p>
          ) : activities.length > 0 && (
            <p className="mt-0.5 text-xs text-[#c0a0b0]">
              {activities.join(" + ")}
              {plan.selectedEntree ? ` · ${plan.selectedEntree}` : ""}
            </p>
          )}
        </div>
        <span className="shrink-0 text-xs text-[#c0a0b0]">→</span>
      </div>
    </Link>
  );
}

function PlaceRow({ venue, activity }: { venue: Venue; activity: string | null }) {
  const icon = activity === "__entree__" ? "🍽️" : (ACTIVITY_ICONS[activity ?? ""] ?? "📍");
  return (
    <div className="flex items-center gap-3 rounded-2xl border-2 border-[#ffd6e8] bg-white p-3">
      <span className="text-lg">{icon}</span>
      <div className="min-w-0 flex-1">
        <p className="truncate font-black text-[#3a2530]">{venue.name}</p>
        <p className="truncate text-xs text-[#8a6a78]">{venue.address}</p>
      </div>
      <a
        href={`https://maps.google.com/?q=${venue.lat},${venue.lng}`}
        target="_blank"
        rel="noopener noreferrer"
        className="shrink-0 rounded-full bg-[#f5f0ff] px-2.5 py-1.5 text-xs font-black text-[#7c5aa0] transition hover:bg-[#e7d9ff]"
      >
        Map
      </a>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    pending: "bg-yellow-100 text-yellow-700",
    completed: "bg-green-100 text-green-700",
    cancelled: "bg-gray-100 text-gray-500",
  };
  return (
    <span className={`rounded-full px-2.5 py-0.5 text-xs font-black ${styles[status] ?? styles.pending}`}>
      {status}
    </span>
  );
}

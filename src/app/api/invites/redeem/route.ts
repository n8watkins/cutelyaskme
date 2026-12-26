import { db } from "@/lib/db";
import { datePlans, invites } from "@/lib/db/schema";
import { withoutToken } from "@/lib/invite-token";
import { mintPlanCapability } from "@/lib/plan-capability";
import { planCapabilityCookieName } from "@/lib/plan-route-access";
import { resolveZonedDateTime } from "@/lib/plan-time";
import { auth } from "@clerk/nextjs/server";
import { and, eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";

const MINIMUM_TTL_MS = 90 * 24 * 60 * 60 * 1000;

export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get("token")?.trim();
  if (!token) return NextResponse.redirect(new URL("/", request.url));

  const found = db
    .select({
      plan: datePlans,
      capabilityVersion: invites.capabilityVersion,
    })
    .from(invites)
    .innerJoin(datePlans, eq(datePlans.inviteId, invites.id))
    .where(and(eq(invites.token, token), eq(invites.status, "completed")))
    .limit(1);
  const [record] = await found.catch(withoutToken);
  if (!record) return NextResponse.redirect(new URL("/login", request.url));

  const planPath = `/plan/${record.plan.id}`;
  // Once the plan is in someone's account, that account opens it and the link alone
  // doesn't. The plan page checks whose it is.
  if (record.plan.recipientId) {
    const { userId } = await auth();
    const signIn = `/login?returnTo=${encodeURIComponent(planPath)}`;
    return NextResponse.redirect(new URL(userId ? planPath : signIn, request.url));
  }

  const secret = process.env.PLAN_CAPABILITY_SECRET;
  if (!secret) return NextResponse.redirect(new URL("/", request.url));
  const start =
    record.plan.selectedDate && record.plan.selectedTime
      ? resolveZonedDateTime(
          record.plan.selectedDate,
          record.plan.selectedTime,
          record.plan.timezone,
        )
      : null;
  const expiresAt = Math.max(
    Date.now() + MINIMUM_TTL_MS,
    start?.ok ? start.instant.getTime() + 30 * 24 * 60 * 60 * 1000 : 0,
  );
  const capability = mintPlanCapability(
    {
      planId: record.plan.id,
      inviteId: record.plan.inviteId!,
      capabilityVersion: record.capabilityVersion,
      expiresAt,
    },
    secret,
  );
  const response = NextResponse.redirect(new URL(planPath, request.url));
  response.cookies.set(planCapabilityCookieName(record.plan.id), capability, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: Math.floor((expiresAt - Date.now()) / 1000),
    expires: new Date(expiresAt),
  });
  return response;
}

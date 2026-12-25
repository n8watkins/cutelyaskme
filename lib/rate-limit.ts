import { getDbClient } from "@/lib/db";
import { errorSummary, logError } from "@/lib/log";
import { reserveServiceBudget } from "@/lib/service-budget";

// Persistent, atomic fixed-window rate limit. Returns true if the request is
// allowed and fails closed when the backing budget cannot be reserved.
export async function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number,
): Promise<boolean> {
  const now = Date.now();
  const windowStart = Math.floor(now / windowMs) * windowMs;

  try {
    const reservation = await reserveServiceBudget(getDbClient(), {
      service: "request",
      windowStart,
      windowEnd: windowStart + windowMs,
      limits: [{ subjectId: key, limit }],
    });
    return reservation.allowed;
  } catch (error) {
    // Only the first part of the key: the rest says who it was.
    logError({ event: "rate_limit_failed", reason: "database_error", route: key.split(":")[0], error: errorSummary(error) });
    return false;
  }
}

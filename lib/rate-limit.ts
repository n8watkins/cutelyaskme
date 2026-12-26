import { getDbClient } from "@/lib/db";
import { errorSummary, logError } from "@/lib/log";
import { reserveServiceBudget } from "@/lib/service-budget";

// Persistent, atomic fixed-window rate limit. "unknown" is when the database didn't
// answer. That's a no as well, but not one to blame on whoever is asking.
export async function rateLimit(
  key: string,
  limit: number,
  windowMs: number,
): Promise<"allowed" | "too many" | "unknown"> {
  const now = Date.now();
  const windowStart = Math.floor(now / windowMs) * windowMs;

  try {
    const reservation = await reserveServiceBudget(getDbClient(), {
      service: "request",
      windowStart,
      windowEnd: windowStart + windowMs,
      limits: [{ subjectId: key, limit }],
    });
    return reservation.allowed ? "allowed" : "too many";
  } catch (error) {
    // Only the first part of the key: the rest says who it was.
    logError({ event: "rate_limit_failed", reason: "database_error", route: key.split(":")[0], error: errorSummary(error) });
    return "unknown";
  }
}

/** The same as a plain yes or no. */
export async function checkRateLimit(key: string, limit: number, windowMs: number): Promise<boolean> {
  return (await rateLimit(key, limit, windowMs)) === "allowed";
}

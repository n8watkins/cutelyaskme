import { getApiLimit, type TrackedService } from "@/lib/api-limits";
import { getDbClient } from "@/lib/db";
import { reserveServiceBudget, returnServiceBudget } from "@/lib/service-budget";

const DAY_MS = 24 * 60 * 60 * 1000;
const today = () => Math.floor(Date.now() / DAY_MS) * DAY_MS;

export function viewerDailyBudget(globalDailyBudget: number): number {
  return Math.min(globalDailyBudget, Math.max(10, Math.floor(globalDailyBudget / 10)));
}

/** Reserve paid third-party calls against both viewer and application caps. */
export async function reserveTrackedApiCall(
  service: TrackedService,
  subjectId: string,
  cost = 1,
): Promise<boolean> {
  const configured = getApiLimit(service);
  if (!configured || configured.dailyBudget === null) return true;

  const windowStart = today();
  try {
    const result = await reserveServiceBudget(getDbClient(), {
      service,
      cost,
      windowStart,
      windowEnd: windowStart + DAY_MS,
      limits: [
        { subjectId: `viewer:${subjectId}`, limit: viewerDailyBudget(configured.dailyBudget) },
        { subjectId: "global", limit: configured.dailyBudget },
      ],
    });
    return result.allowed;
  } catch {
    return false;
  }
}

/** Gives a reserved call back, for one that was turned away and costs nothing. */
export async function returnTrackedApiCall(service: TrackedService, subjectId: string): Promise<void> {
  try {
    await returnServiceBudget(getDbClient(), {
      service,
      windowStart: today(),
      subjectIds: [`viewer:${subjectId}`, "global"],
    });
  } catch {
    // Then it stays counted, which is the safe side.
  }
}

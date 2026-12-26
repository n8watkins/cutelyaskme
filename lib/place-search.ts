import type { Search } from "./flow/plan";
import type { Venue } from "./venues";

// PLACEHOLDER: finds nothing. The real lookups are being built separately, with
// this same signature, and take the place of this file when the parts are joined.
export async function lookUp(
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  searches: readonly Search[],
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  userId: string,
): Promise<{ places: Record<string, Venue[]>; outOfBudget: boolean; failed: string[] }> {
  return { places: {}, outOfBudget: false, failed: [] };
}

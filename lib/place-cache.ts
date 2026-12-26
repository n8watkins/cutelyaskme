// The one place_cache read/write pattern, shared by every API route that
// caches third-party lookups (places, details, photos, geocode, routes,
// weather). Fail-soft by design: a cache outage must never break the request.

import { db } from "@/lib/db";
import { placeCache } from "@/lib/db/schema";
import { eq, lte } from "drizzle-orm";

/** Unexpired cached value for a key, or undefined on miss/error. `null` is a
 * legitimate cached value (negative caching), so the miss sentinel is undefined. */
export async function cacheGet<T>(cacheKey: string): Promise<T | undefined> {
  try {
    const now = new Date().toISOString();
    const [row] = await db
      .select()
      .from(placeCache)
      .where(eq(placeCache.cacheKey, cacheKey))
      .limit(1);
    if (row && row.expiresAt > now) return JSON.parse(row.results) as T;
  } catch {}
  return undefined;
}

/** Upsert a value with a TTL. Fire-and-forget safe: never throws. */
export async function cacheSet(cacheKey: string, value: unknown, ttlMs: number): Promise<void> {
  const expiresAt = new Date(Date.now() + ttlMs).toISOString();
  const results = JSON.stringify(value);
  await db
    .insert(placeCache)
    .values({ id: crypto.randomUUID(), cacheKey, results, expiresAt })
    .onConflictDoUpdate({
      target: placeCache.cacheKey,
      set: { results, expiresAt },
    })
    .catch(() => null);
}

const claimOn = (cacheKey: string) => `claim:${cacheKey}`;

/**
 * True for one caller at a time, so that two people who need the same answer don't
 * both pay for it. It's yours until you release it or the time is up. When the
 * database can't say, everyone gets a yes.
 */
export async function cacheClaim(cacheKey: string, ms: number): Promise<boolean> {
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + ms).toISOString();
  try {
    const claimed = await db
      .insert(placeCache)
      .values({ id: crypto.randomUUID(), cacheKey: claimOn(cacheKey), results: "null", expiresAt })
      .onConflictDoUpdate({ target: placeCache.cacheKey, set: { expiresAt }, setWhere: lte(placeCache.expiresAt, now) })
      .returning({ id: placeCache.id });
    return claimed.length > 0;
  } catch {
    return true;
  }
}

/** Lets the next one have it. Never throws. */
export async function cacheRelease(cacheKey: string): Promise<void> {
  await db
    .delete(placeCache)
    .where(eq(placeCache.cacheKey, claimOn(cacheKey)))
    .catch(() => null);
}

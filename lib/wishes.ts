import { BEST_PARTS, GIFTS, IDEA_IDS, type BestPartId, type GiftId, type IdeaId } from "./landing-ideas";

// What the landing page may tell us, and nothing else. Everything but the note
// has to be an id we already know, so the table can't fill up with junk.

/** One idea in the visitor's own words, and all the ideas of one visit together. */
export const IDEA_LIMIT = 240;
export const NOTE_LIMIT = 1_500;

export type Wish = {
  id: string;
  loved: IdeaId[];
  passed: IdeaId[];
  bestPart: BestPartId | null;
  gift: GiftId | null;
  note: string | null;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function ideas(value: unknown): IdeaId[] | null {
  if (!Array.isArray(value) || value.length > IDEA_IDS.length) return null;
  const known = value.filter((id): id is IdeaId => (IDEA_IDS as readonly unknown[]).includes(id));
  return known.length === value.length && new Set(known).size === known.length ? known : null;
}

function oneOf<T extends string>(options: readonly { id: T }[], value: unknown): T | null | undefined {
  if (value === null || value === undefined) return null;
  return options.find((option) => option.id === value)?.id;
}

/** Returns null for anything that isn't exactly a wish. */
export function parseWish(input: unknown): Wish | null {
  if (!input || typeof input !== "object") return null;
  const raw = input as Record<string, unknown>;
  if (typeof raw.id !== "string" || !UUID.test(raw.id)) return null;

  const loved = ideas(raw.loved);
  const passed = ideas(raw.passed);
  if (!loved || !passed || loved.some((id) => passed.includes(id))) return null;

  const bestPart = oneOf(BEST_PARTS, raw.bestPart);
  const gift = oneOf(GIFTS, raw.gift);
  if (bestPart === undefined || gift === undefined) return null;

  if (raw.note !== null && raw.note !== undefined && typeof raw.note !== "string") return null;
  // Control characters out, runs of space down to one.
  const note = (raw.note ?? "").replace(/[\p{Cc}\s]+/gu, " ").trim();
  if (note.length > NOTE_LIMIT) return null;

  if (loved.length + passed.length === 0 && !bestPart && !gift && !note) return null;
  return { id: raw.id, loved, passed, bestPart, gift, note: note || null };
}

/** The ideas of one visit as one note. The oldest give way if there are more than the server takes. */
export function joinIdeas(ideas: readonly string[]): string {
  const note = ideas.join(" / ");
  return note.length > NOTE_LIMIT ? joinIdeas(ideas.slice(1)) : note;
}

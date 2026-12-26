import { sendAsk } from "@/lib/flow/api";
import { isAhead, isTimeKey } from "@/lib/flow/times";
import type { Ask, TimeKey } from "@/lib/flow/types";
import { isLookId, looksFor, type LookId } from "@/lib/looks";
import { formatName } from "@/lib/planner-copy";
import { deviceZone, keepDraft, readDraft, type Now } from "./hooks";

/** An ask that's still being written. It has an id from the moment it's sent until something on it changes. */
export type AskDraft = { to: string; from: string; look: LookId | null; times: TimeKey[]; id?: string };

export const EMPTY: AskDraft = { to: "", from: "", look: null, times: [] };

/** Where it waits on this phone until it's sent, also while they sign in. */
export const ASK_DRAFT = "cutely:ask";

export function readAskDraft(saved: unknown): AskDraft {
  const { to, from, look, times, id } = (saved ?? {}) as Partial<Record<keyof AskDraft, unknown>>;
  return {
    to: typeof to === "string" ? to : "",
    from: typeof from === "string" ? from : "",
    look: isLookId(look) ? look : null,
    times: Array.isArray(times) ? times.filter(isTimeKey) : [],
    id: typeof id === "string" ? id : undefined,
  };
}

/** The look they chose, or the one that suits the day until they do. */
export function lookOf(draft: AskDraft | null, today: string): LookId {
  return draft?.look ?? looksFor(today)[0].id;
}

/** What's written so far, tidied up. Null while something is still missing. */
export function askFrom(draft: AskDraft, now: Now): Ask | null {
  // A draft from last week still has last week's times in it.
  const times = draft.times.filter((time) => isAhead(time, now.today, now.minute));
  if (!draft.to.trim() || !draft.from.trim() || times.length === 0) return null;
  return { to: formatName(draft.to), from: formatName(draft.from), look: lookOf(draft, now.today), times };
}

/**
 * Sends the card that's on this phone. When the answer gets lost on the way, sending it
 * again gives the same link instead of a second ask.
 */
export function sendCard(ask: Ask) {
  const draft = readDraft(ASK_DRAFT, readAskDraft) ?? EMPTY;
  const id = draft.id ?? crypto.randomUUID();
  if (!draft.id) keepDraft(ASK_DRAFT, { ...draft, id });
  return sendAsk(ask, deviceZone(), id);
}

/** Once it's sent, the next one starts empty. Nobody has to write their own name twice. */
export function startOver(from: string) {
  keepDraft(ASK_DRAFT, { ...EMPTY, from });
}

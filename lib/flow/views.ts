import type { Answer, Ask, AskerHalf, LeftOut, Plan } from "./types";

// What each side's screens are told about an ask. Built on the server, read in
// the browser, so this is where the privacy rules in docs/ask-flow.md live.

export type AskerView = {
  id: string;
  /** The end of the link they send. */
  token: string;
  ask: Ask;
  timeZone: string;
  /** Nobody has answered, they can't make it, they said yes, or the date is set. */
  state: "waiting" | "no" | "yes" | "set";
  /** What came with a no. */
  note: string;
  /** What they sent back, without where they're coming from. */
  answer: Omit<Answer, "area"> | null;
  half: AskerHalf | null;
  made: { plans: Plan[]; leftOut: LeftOut[] } | null;
  planId: string | null;
};

/**
 * What the link shows. The asker has the same link, so once an answer is in,
 * this has the picks and nothing else about the person who sent them.
 */
export type AskedView = {
  token: string;
  ask: Ask;
  timeZone: string;
  state: "open" | "no" | "sent" | "set";
  picks: string[];
};

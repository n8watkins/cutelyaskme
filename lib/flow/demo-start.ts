import { isLookId } from "../looks";
import type { Ask } from "./types";

// What someone wrote on the home page's card, so the demo starts with it. It stays
// in this tab and goes when the tab does.

type Start = Pick<Ask, "to" | "from" | "look">;

const KEY = "demo-start";

export function keepForDemo(start: Start): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(start));
  } catch {
    // No storage, so the demo starts with its own two names.
  }
}

export function startOfDemo(): Start | null {
  try {
    const kept: unknown = JSON.parse(sessionStorage.getItem(KEY) ?? "null");
    if (typeof kept !== "object" || kept === null) return null;
    const { to, from, look } = kept as Record<string, unknown>;
    const isName = (name: unknown): name is string => typeof name === "string" && name.length > 0 && name.length <= 40;
    return isName(to) && isName(from) && isLookId(look) ? { to, from, look } : null;
  } catch {
    return null;
  }
}

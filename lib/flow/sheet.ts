import { ACTIVITIES, GROUPS, type Activity, type Group } from "../activities";
import { bestStart, inSeason } from "./ideas";
import { skyOver, type Sky } from "./sky";
import { isFreeAfter, splitTime } from "./times";
import type { TimeKey } from "./types";

// What goes on the sticker sheet someone picks from, and in what order.

/** A bit of everything, easy ones first. Nothing at home: that's for later dates. */
const MIX: readonly string[] = [
  "taco-truck",
  "mini-golf",
  "coffee",
  "sunset",
  "arcade",
  "bookstore",
  "ramen",
  "ice-cream",
  "picnic",
  "museum",
  "movie",
  "bowling",
  "boba",
  "pottery",
  "karaoke",
  "stargazing",
  "live-music",
  "roller-skating",
  "photo-booth",
  "hike",
  "drinks",
  "comedy",
];

/** How many ideas of the season go at the top of the mix. */
const IN_SEASON = 3;
/** In season for months, but hours away for most people. Not what the sheet should open with. */
const TOO_FAR_TO_LEAD: readonly string[] = ["snow-day"];

/** Nobody has said where they'd meet yet, so the sun over Los Angeles stands in. The plans go by the real one. */
const SOMEWHERE = { lat: 34.05, lng: -118.25 };
const SOMEWHERE_ZONE = "America/Los_Angeles";

/** Ideas that suit one of these times, and that a plan could really be made of then. */
export function ideasFor(times: readonly TimeKey[]): Activity[] {
  const slots = times.map((time) => ({ time, ...splitTime(time), freeAfter: isFreeAfter(time, times) }));
  const skies = new Map<string, Sky | null>();
  for (const { date } of slots) {
    if (!skies.has(date)) skies.set(date, skyOver(date, SOMEWHERE, SOMEWHERE_ZONE));
  }
  return ACTIVITIES.filter((activity) => {
    // The sun decides about these two, not the clock: in December it sets in the afternoon.
    const bySun = activity.light === "sunset" || activity.light === "sunrise";
    return slots.some(
      ({ time, date, part, freeAfter }) =>
        (bySun || activity.parts.includes(part)) &&
        inSeason(activity, date) &&
        bestStart(time, [{ activity, from: "asked" }], [null], skies.get(date)!, freeAfter, 0) !== null,
    );
  });
}

export type SheetTab = "mix" | Group;

/** The tabs that have something in them. */
export function tabsFor(ideas: readonly Activity[]): { id: SheetTab; name: string }[] {
  const used = new Set(ideas.map((idea) => idea.group));
  return [{ id: "mix", name: "A bit of everything" }, ...GROUPS.filter((group) => used.has(group.id))];
}

export function ideasIn(ideas: readonly Activity[], tab: SheetTab): Activity[] {
  if (tab !== "mix") return ideas.filter((idea) => idea.group === tab);
  const seasonal = ideas
    .filter((idea) => idea.season && idea.group !== "home" && !TOO_FAR_TO_LEAD.includes(idea.id))
    .slice(0, IN_SEASON);
  const rest = MIX.flatMap((id) => ideas.find((idea) => idea.id === id) ?? []);
  return [...new Set([...seasonal, ...rest])];
}

/** Ideas whose name or note has every word someone typed. */
export function searchIdeas(ideas: readonly Activity[], typed: string): Activity[] {
  const words = typed.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const found = ideas.filter((idea) => {
    const text = `${idea.name} ${idea.note}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
  // Someone typing "tea" wants the tea stop before the comedy show with teasing.
  const starts = (idea: Activity) => (idea.name.toLowerCase().startsWith(words[0]) ? 0 : 1);
  return found.sort((a, b) => starts(a) - starts(b));
}

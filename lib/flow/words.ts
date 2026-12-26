import { getActivity } from "../activities";
import { formatTime } from "../datetime";
import { isOpen } from "./places";
import { dayName, getPart, monthDay, splitTime } from "./times";
import type { LeftOut, Need, Plan, PlanStop, Reach, Reason, TimeKey, Trip } from "./types";

// How the flow says things, in one place, so both phones use the same words.

export const NEED_NAMES: Record<Need, string> = {
  "no-alcohol": "No alcohol",
  vegetarian: "Vegetarian",
  vegan: "Vegan",
  "gluten-free": "Gluten-free",
  halal: "Halal",
  cheap: "Keep it cheap",
  quiet: "Somewhere quiet",
  "step-free": "Step-free",
};

export const REACH_NAMES: Record<Reach, string> = { 15: "15 min", 30: "30 min", 45: "45 min", 60: "An hour" };

function capital(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** "a, b and c" */
export function list(items: readonly string[]): string {
  if (items.length < 2) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

export function ideaName(id: string): string {
  return getActivity(id)?.name ?? "Something fun";
}

const KEEPS_ITS_CAPITAL = /^(Korean|Ethiopian|Christmas|New Year|Friendsgiving)\b/;

/** The name inside a sentence: "mini golf", but "Korean BBQ" and "New Year's countdown". */
export function ideaInText(id: string): string {
  const name = ideaName(id);
  return KEEPS_ITS_CAPITAL.test(name) ? name : name.charAt(0).toLowerCase() + name.slice(1);
}

/** The stops in the order they happen: "Ramen, mini golf and ice cream". */
export function stopNames(stops: readonly Pick<PlanStop, "id">[]): string {
  return capital(list(stops.map((stop) => ideaInText(stop.id))));
}

/** "6:30 PM". Works past midnight too. */
export function clock(minute: number): string {
  return formatTime(minute);
}

/**
 * "Saturday afternoon and evening, and Sunday morning". A long list ends in "and more",
 * and two Saturdays get their dates.
 */
export function timesText(times: readonly TimeKey[]): string {
  const days = [...new Set(times.map((time) => splitTime(time).date))];
  const alike = days.length > 1 && dayName(days[0]) === dayName(days[1]);
  const said = days.slice(0, 2).map((day) => {
    const parts = times.filter((time) => splitTime(time).date === day).map((time) => getPart(splitTime(time).part).word);
    return `${dayName(day)} ${list(parts)}${alike ? ` (${monthDay(day)})` : ""}`;
  });
  if (days.length > 2) return `${said.join(", ")}, and more`;
  return said.length === 2 && said[0].includes(" and ") ? said.join(", and ") : list(said);
}

/** "About 20 min for you, 25 for Sam" */
export function tripText(trip: Trip, them: string): string {
  if (trip.asker === trip.asked) return `About ${trip.asker} min for each of you`;
  return `About ${trip.asker} min for you, ${trip.asked} for ${them}`;
}

/** "Open until 10:00 PM", or what's wrong when a place isn't open for the whole stop. */
export function hoursText({ place, start, end }: Pick<PlanStop, "place" | "start" | "end">) {
  if (!place?.open) return null;
  const now = place.open.find((hours) => hours.start <= start && hours.end > start);
  if (!now) {
    const later = place.open.find((hours) => hours.start > start);
    return { shut: true, text: later ? `Doesn't open until ${clock(later.start)}` : "Closed by then" };
  }
  if (!isOpen(place, start, end)) return { shut: true, text: `Closes at ${clock(now.end)}` };
  return now.end - now.start >= 1440 ? null : { shut: false, text: `Open until ${clock(now.end)}` };
}

/** Why a plan suits them, said to the person who asked. */
export function reasonText(reason: Reason, them: string): string {
  switch (reason.kind) {
    case "both":
      return `You both picked ${list(reason.ids.map(ideaInText))}`;
    case "each":
      return `${capital(ideaInText(reason.asker))} for you, ${ideaInText(reason.asked)} for ${them}`;
    case "sunset":
      return `Timed for the sunset at ${clock(reason.at)}`;
    case "far":
      return reason.who === "asker" ? "A longer trip than you said" : `A longer trip than ${them} said`;
    case "needs":
      return `We searched for ${list(reason.needs.map((need) => NEED_NAMES[need].toLowerCase()))} food. Check the menu before you go`;
  }
}

/** Why something they picked isn't in any plan. Goes behind its name, so it works for "Zoo" and "Whale watching" alike. */
export function leftOutText(why: LeftOut["why"], them: string): string {
  switch (why) {
    case "time":
      return "doesn't work at the times you share";
    case "season":
      return "out of season on those days";
    case "dark":
      return "it's dark by then";
    case "light":
      return "it's still light then";
    case "needs":
      return `doesn't fit what ${them} asked for`;
    case "place":
      return "nowhere close enough for you both";
    case "closed":
      return "every place we found is closed then";
    case "failed":
      return "we couldn't look up places just now";
    case "limit":
      return "we can't look up more places until tomorrow";
    case "far":
      return "too far from the rest";
    case "room":
      return "didn't fit, so save it for next time";
  }
}

/** The most each of them might spend, in words. See costUpTo in plan.ts. */
export function costText(upTo: number | null): string {
  if (upTo === null) return "A splurge, over $50 each";
  if (upTo === 0) return "Free, snacks aside";
  return `Up to about $${upTo} each`;
}

/** What to wear or bring, without giving the places away. Someone who can't see the places always hears what to wear. */
export function hints(plan: Pick<Plan, "stops">, secret: boolean): string[] {
  const ideas = plan.stops.flatMap((stop) => getActivity(stop.id) ?? []);
  const found: string[] = [];
  if (ideas.some((idea) => idea.energy === 3)) found.push("Wear something you can move in");
  else if (ideas.some((idea) => idea.energy === 2)) found.push("Wear shoes you like walking in");
  else if (secret) found.push("Wear whatever you feel good in");
  if (ideas.some((idea) => idea.setting === "out")) found.push("Bring a layer, some of it is outside");
  if (ideas.some((idea) => idea.slot === "meal")) found.push("Come hungry");
  return found;
}

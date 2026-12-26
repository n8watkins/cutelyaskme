import type { Part } from "../activities";
import type { TimeKey } from "./types";

// Days are "YYYY-MM-DD" strings and times are minutes after midnight, both read
// in the time zone the date happens in. Nothing here knows about time zones, so
// it gives the same answer on the server and on either phone.

export type PartOfDay = {
  id: Part;
  name: string;
  /** As in "Saturday night". */
  word: string;
  /** When a date in this part may start. */
  from: number;
  to: number;
  /** When we would start one, left to ourselves. */
  best: number;
  /** When it should be over, unless they are free for the next part as well. */
  over: number;
};

export const PARTS: readonly PartOfDay[] = [
  { id: "morning", name: "Morning", word: "morning", from: 9 * 60, to: 12 * 60, best: 10 * 60, over: 13 * 60 },
  { id: "afternoon", name: "Afternoon", word: "afternoon", from: 12 * 60, to: 17 * 60, best: 14 * 60, over: 18 * 60 },
  { id: "evening", name: "Evening", word: "evening", from: 17 * 60, to: 21 * 60, best: 18 * 60 + 30, over: 23 * 60 },
  { id: "night", name: "Late", word: "night", from: 21 * 60, to: 24 * 60, best: 21 * 60, over: 25 * 60 },
];

/** Time to get ready and get going, for a date that's today. */
export const HEADS_UP_MINUTES = 60;

/** The last minute a date in this part of the day can start. */
export function lastStart(part: Part): number {
  return getPart(part).to - 30;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function getPart(part: Part): PartOfDay {
  return PARTS.find((entry) => entry.id === part)!;
}

export function timeKey(date: string, part: Part): TimeKey {
  return `${date}/${part}`;
}

export function splitTime(key: TimeKey): { date: string; part: Part } {
  const [date, part] = key.split("/");
  return { date, part: part as Part };
}

function utc(date: string): Date {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

export function isDate(value: unknown): value is string {
  return typeof value === "string" && DATE.test(value) && addDays(value, 0) === value;
}

export function isTimeKey(value: unknown): value is TimeKey {
  if (typeof value !== "string") return false;
  const [date, part, ...rest] = value.split("/");
  return rest.length === 0 && isDate(date) && PARTS.some((entry) => entry.id === part);
}

export function addDays(date: string, days: number): string {
  const at = utc(date);
  at.setUTCDate(at.getUTCDate() + days);
  return at.toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((utc(to).getTime() - utc(from).getTime()) / 86_400_000);
}

/** The next days, starting with today. */
export function daysFrom(today: string, count: number): string[] {
  return Array.from({ length: count }, (_, index) => addDays(today, index));
}

/** How many days to put on the screen: whole weeks, and enough of them to see every time that's stamped. */
export function daysToShow(stamped: readonly TimeKey[], today: string, least: number): number {
  const needed = stamped.map((key) => daysBetween(today, splitTime(key).date) + 1);
  return Math.max(least, Math.ceil(Math.max(0, ...needed) / 7) * 7);
}

/** Whether the part of the day after this one is free too, so a date can run on. */
export function isFreeAfter(time: TimeKey, times: readonly TimeKey[]): boolean {
  const { date, part } = splitTime(time);
  const next = PARTS[PARTS.findIndex(({ id }) => id === part) + 1];
  return !!next && times.includes(timeKey(date, next.id));
}

/** 0 is Sunday. */
export function weekday(date: string): number {
  return utc(date).getUTCDay();
}

const names = (options: Intl.DateTimeFormatOptions) => {
  const formatter = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", ...options });
  return (date: string) => formatter.format(utc(date));
};

/** "Saturday" */
export const dayName = names({ weekday: "long" });
/** "Sat" */
export const shortDay = names({ weekday: "short" });
/** "Jan 2" */
export const monthDay = names({ month: "short", day: "numeric" });

/** "Saturday evening", "Saturday night" */
export function timeName(key: TimeKey): string {
  const { date, part } = splitTime(key);
  return `${dayName(date)} ${getPart(part).word}`;
}

/** Times both people picked, soonest first. */
export function sharedTimes(a: readonly TimeKey[], b: readonly TimeKey[]): TimeKey[] {
  const theirs = new Set(b);
  return sortTimes([...new Set(a)].filter((key) => theirs.has(key)));
}

export function sortTimes(keys: readonly TimeKey[]): TimeKey[] {
  const order = (key: TimeKey) => {
    const { date, part } = splitTime(key);
    return `${date}${PARTS.findIndex((entry) => entry.id === part)}`;
  };
  return [...keys].sort((a, b) => order(a).localeCompare(order(b)));
}

/** True while a date can still start in that part of the day. */
export function isAhead(key: TimeKey, today: string, minuteNow: number): boolean {
  const { date, part } = splitTime(key);
  if (date !== today) return date > today;
  return minuteNow + HEADS_UP_MINUTES <= lastStart(part);
}

/** Which part a minute falls in. Past midnight still counts as the night before. */
export function partAt(minute: number): Part {
  if (minute < 12 * 60) return "morning";
  if (minute < 17 * 60) return "afternoon";
  if (minute < 21 * 60) return "evening";
  return "night";
}

/** What day and minute it is somewhere right now. */
export function nowIn(timeZone: string, at: Date = new Date()): { today: string; minute: number } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(at);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)!.value;
  return {
    today: `${get("year")}-${get("month")}-${get("day")}`,
    minute: Number(get("hour")) * 60 + Number(get("minute")),
  };
}

/** What time it probably is for someone whose time zone we don't know yet. Their page goes by their own clock after that. */
export const likelyNow = () => nowIn("America/Los_Angeles");

import { isActivityId } from "./activities";
import type { Area } from "./areas";
import type { Choice } from "./flow/plan";
import { daysBetween, isTimeKey, sortTimes, splitTime } from "./flow/times";
import {
  MAX_NOTE,
  MAX_PICKS,
  NEEDS,
  REACHES,
  type Answer,
  type Ask,
  type AskerHalf,
  type Need,
  type TimeKey,
} from "./flow/types";
import type { DateMode } from "./flow/views";
import { isLookId } from "./looks";
import { dateKeyInTimeZone, isValidTimeZone } from "./plan-time";

// Reads what the two browsers send to the ask routes. Every value is checked and
// copied over by name, so nothing we didn't ask for is ever saved. Anything that
// isn't right gives null, and the route decides what to say about it.

/** The longest real answer is under 4 KB. */
const MAX_BODY_BYTES = 8 * 1024;
/** Three weeks of four parts a day, all of them. */
const MAX_TIMES = 3 * 7 * 4;
export const MAX_DAYS_AHEAD = 60;
const MAX_NAME = 40;
const MAX_LABEL = 80;
/** What crypto.randomUUID() gives. */
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/** What the link sends back: an answer, or a no with whatever they said with it. */
export type Reply = { answer: Answer } | { decline: true; note: string };

/**
 * The body as JSON. Anyone with a link can send one, so it stops reading as soon
 * as there is more than we would ever send ourselves.
 */
export async function readBody(request: Request): Promise<unknown> {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder();
  let bytes = 0;
  let text = "";
  try {
    for (let part = await reader.read(); !part.done; part = await reader.read()) {
      bytes += part.value.byteLength;
      if (bytes > MAX_BODY_BYTES) {
        await reader.cancel();
        return null;
      }
      text += decoder.decode(part.value, { stream: true });
    }
    return JSON.parse(text + decoder.decode());
  } catch {
    return null;
  }
}

/** `id` is the card's own, so the same card can't become two asks. */
export function parseNewAsk(body: unknown, now: Date): { ask: Ask; timeZone: string; id?: string } | null {
  const { ask, timeZone, id } = fieldsOf(body);
  if (typeof timeZone !== "string" || !isValidTimeZone(timeZone)) return null;
  if (id !== undefined && (typeof id !== "string" || !UUID.test(id))) return null;
  const { to, from, look, times } = fieldsOf(ask);
  const toName = lineOf(to, MAX_NAME);
  const fromName = lineOf(from, MAX_NAME);
  const free = timesOf(times, dateKeyInTimeZone(now, timeZone)!);
  if (!toName || !fromName || !isLookId(look) || !free) return null;
  return { ask: { to: toName, from: fromName, look, times: free }, timeZone, id };
}

export function parseToken(body: unknown): string | null {
  const { token } = fieldsOf(body);
  return typeof token === "string" ? token : null;
}

/** `today` is the day it is in the ask's own time zone, here and below. */
export function parseReply(body: unknown, today: string): Reply | null {
  const { answer, decline, note } = fieldsOf(body);
  if (decline === undefined) {
    const read = answerOf(answer, today);
    return read && { answer: { ...read, area: roughly(read.area) } };
  }
  const said = noteOf(note);
  return decline === true && answer === undefined && said !== null ? { decline, note: said } : null;
}

/** The asker can leave the ideas to the other one, who always has some. */
export function parseHalf(body: unknown, today: string): AskerHalf | null {
  return halfOf(fieldsOf(body).half, today);
}

/** Only the shape: what was on offer is up to applyChoice in lib/flow/plan.ts. */
export function parseDateChoice(body: unknown): { choice: Choice; mode: DateMode } | null {
  const { choice, mode } = fieldsOf(body);
  const { id, start, stops } = fieldsOf(choice);
  if (typeof id !== "string" || !isWhole(start) || !Array.isArray(stops)) return null;
  if (mode !== "share" && mode !== "surprise") return null;
  const read: Choice["stops"] = [];
  for (const stop of stops) {
    const { id: activity, place } = fieldsOf(stop);
    if (!isActivityId(activity) || (place !== null && typeof place !== "string")) return null;
    read.push({ id: activity, place });
  }
  return { choice: { id, start, stops: read }, mode };
}

function answerOf(value: unknown, today: string): Answer | null {
  const half = halfOf(value, today);
  const { needs, note } = fieldsOf(value);
  const known = listOf(needs, isNeed, NEEDS.length);
  const said = noteOf(note);
  return half?.picks.length && known && said !== null ? { ...half, needs: known, note: said } : null;
}

/** What both of them fill in: ideas, times, where from and how far. */
function halfOf(value: unknown, today: string): AskerHalf | null {
  const fields = fieldsOf(value);
  const picks = listOf(fields.picks, isActivityId, MAX_PICKS);
  const times = timesOf(fields.times, today);
  const area = areaOf(fields.area);
  const reach = REACHES.find((minutes) => minutes === fields.reach);
  return picks && times && area && reach ? { picks, times, area, reach } : null;
}

/**
 * Days that are over are left out: midnight can pass while someone is choosing. A
 * part of today that has just gone by stays, and the plans leave that out.
 */
function timesOf(value: unknown, today: string): TimeKey[] | null {
  const times = listOf(value, isTimeKey, MAX_TIMES)?.filter((time) => splitTime(time).date >= today);
  if (!times?.length) return null;
  const close = times.every((time) => daysBetween(today, splitTime(time).date) <= MAX_DAYS_AHEAD);
  return close ? sortTimes(times) : null;
}

function areaOf(value: unknown): Area | null {
  const fields = fieldsOf(value);
  const label = lineOf(fields.label, MAX_LABEL);
  const lat = coordinateOf(fields.lat, 90);
  const lng = coordinateOf(fields.lng, 180);
  return label && lat !== null && lng !== null ? { label, lat, lng } : null;
}

/**
 * The middle of a square about three miles wide, for the asked person. The asker
 * gets minutes to places on a map and can ask for new plans all day, which leads
 * back to the point the minutes were counted from (docs/ask-flow.md, "Who sees what").
 */
function roughly(area: Area): Area {
  const toGrid = (degrees: number) => Math.round(degrees * 20) / 20;
  return { ...area, lat: toGrid(area.lat), lng: toGrid(area.lng) };
}

/** Two decimals is about a kilometer: plenty for a travel time, no use for finding a door. */
function coordinateOf(value: unknown, limit: number): number | null {
  return typeof value === "number" && Math.abs(value) <= limit ? Math.round(value * 100) / 100 : null;
}

/** One line of text, tidied up. */
function lineOf(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const line = value.replace(/[\s\p{Cc}]+/gu, " ").trim();
  return line && line.length <= max ? line : null;
}

/** A few words, which can be none and can run over several lines. */
function noteOf(value: unknown): string | null {
  if (value === undefined) return "";
  if (typeof value !== "string") return null;
  const note = value.replace(/\r\n?/g, "\n").replace(/[^\P{Cc}\n]/gu, " ").trim();
  return note.length <= MAX_NOTE ? note : null;
}

/** Things we know, each at most once. */
function listOf<T>(value: unknown, isKnown: (item: unknown) => item is T, max: number): T[] | null {
  if (!Array.isArray(value) || value.length > max || !value.every(isKnown)) return null;
  return new Set(value).size === value.length ? value : null;
}

function fieldsOf(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

function isNeed(value: unknown): value is Need {
  return NEEDS.includes(value as Need);
}

function isWhole(value: unknown): value is number {
  return Number.isInteger(value);
}

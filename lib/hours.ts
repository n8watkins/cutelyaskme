// Venue business-hours helpers (C4) — pure, tested in hours.test.ts.

import { formatTime } from "@/lib/datetime";

/** One opening window from venue details. Days: 0=Mon … 6=Sun. */
export type OpenSlot = {
  day: number;
  start: string; // "1700"
  end: string; // "2300"
  is_overnight: boolean;
};

export type VenueDetails = {
  hours: OpenSlot[];
  isOpenNow: boolean | null;
  url?: string;
  /** The venue's own site — menus, tickets, reservations. */
  website?: string;
  phone?: string;
  reviews: { rating: number; text: string; author: string; date: string }[];
};

type GooglePeriodPoint = { day: number; hour: number; minute: number };
/** One stretch of opening hours as Google sends it. Days: 0=Sun. No close = always open. */
export type GooglePeriod = { open: GooglePeriodPoint; close?: GooglePeriodPoint };

const pad = (n: number) => String(n).padStart(2, "0");

/** Google periods (day 0=Sun, hour/minute ints) → our OpenSlot (day 0=Mon, "HHMM"). */
export function toOpenSlots(periods: GooglePeriod[]): OpenSlot[] {
  // Always-open venues are one close-less period — without this expansion
  // they'd map to hours: [] and render as "Closed", the opposite of reality.
  if (periods.length === 1 && !periods[0].close) {
    return Array.from({ length: 7 }, (_, day) => ({
      day,
      start: "0000",
      end: "2400",
      is_overnight: false,
    }));
  }
  return periods.flatMap(({ open, close }) => {
    if (!close) return [];
    const day = (open.day + 6) % 7;
    const start = `${pad(open.hour)}${pad(open.minute)}`;
    const end = `${pad(close.hour)}${pad(close.minute)}`;
    // How many midnights it's open for.
    const nights = (close.day - open.day + 7) % 7 || (end <= start ? 7 : 0);
    if (nights === 0 || (nights === 1 && end <= start)) return [{ day, start, end, is_overnight: nights > 0 }];
    // Open for longer than a day, so every day of it gets its own hours.
    return Array.from({ length: nights + 1 }, (_, i) => ({
      day: (day + i) % 7,
      start: i === 0 ? start : "0000",
      end: i === nights ? end : "2400",
      is_overnight: false,
    })).filter((slot) => slot.start !== slot.end);
  });
}

/** "2026-06-20" → day index (0=Mon). */
export function dayIndexFromDate(dateStr: string): number | null {
  const d = new Date(`${dateStr}T12:00:00`);
  if (Number.isNaN(d.getTime())) return null;
  return (d.getDay() + 6) % 7; // JS 0=Sun → 0=Mon
}

/** "1730" → minutes since midnight (1050). */
export function slotMinutes(t: string): number {
  return parseInt(t.slice(0, 2), 10) * 60 + parseInt(t.slice(2), 10);
}

/** Opening windows for a day, ends extended past midnight for overnight slots. */
export function daySlots(slots: OpenSlot[], day: number): { start: number; end: number }[] {
  return slots
    .filter((s) => s.day === day)
    .map((s) => {
      const start = slotMinutes(s.start);
      let end = slotMinutes(s.end);
      if (s.is_overnight || end <= start) end += 1440;
      return { start, end };
    })
    .sort((a, b) => a.start - b.start);
}

/**
 * When a place is open around one day, in minutes after that day's midnight. A
 * late night runs on past 1440, and a place that never closes is one long stretch.
 */
export function openAround(slots: OpenSlot[], day: number): { start: number; end: number }[] {
  const stretches: { start: number; end: number }[] = [];
  for (const shift of [-1, 0, 1]) {
    for (const slot of daySlots(slots, (day + shift + 7) % 7)) {
      const start = slot.start + shift * 1440;
      const end = slot.end + shift * 1440;
      const last = stretches.at(-1);
      if (last && start <= last.end) last.end = Math.max(last.end, end);
      else stretches.push({ start, end });
    }
  }
  return stretches.filter(({ start, end }) => end > 0 && start < 1440);
}

/** "5:00 PM – 11:00 PM, …" for a day, or "Closed". */
export function formatDayHours(slots: OpenSlot[], day: number): string {
  const ranges = daySlots(slots, day);
  if (!ranges.length) return "Closed";
  return ranges.map((r) => `${formatTime(r.start)} – ${formatTime(r.end)}`).join(", ");
}

export type OpenBadge = {
  state: "open" | "closes-early" | "opens-late" | "closed" | "unknown";
  label: string;
};

/**
 * Does the venue's schedule cover the planned stop window?
 * Window minutes may exceed 1440 when the timeline wraps past midnight.
 */
export function openBadge(
  slots: OpenSlot[],
  day: number | null,
  startMin: number,
  endMin: number,
): OpenBadge {
  if (day == null || !slots.length) return { state: "unknown", label: "Hours unknown" };
  const ranges = daySlots(slots, day);
  if (!ranges.length) return { state: "closed", label: "Closed that day" };

  for (const r of ranges) {
    if (startMin >= r.start && endMin <= r.end) {
      return { state: "open", label: "Open during your stop" };
    }
  }
  // Partial overlaps → say what clips the plan.
  for (const r of ranges) {
    if (startMin < r.end && endMin > r.start) {
      if (endMin > r.end) {
        return { state: "closes-early", label: `Closes ${formatTime(r.end)}` };
      }
      return { state: "opens-late", label: `Opens ${formatTime(r.start)}` };
    }
  }
  return {
    state: "closed",
    label: `Closed then (open ${formatTime(ranges[0].start)} – ${formatTime(ranges[0].end)})`,
  };
}

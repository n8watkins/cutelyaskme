import { icsEscape } from "../calendar";
import { addDays } from "./times";
import type { DateView } from "./views";
import { clock, ideaName, stopNames } from "./words";

// A set date as a calendar event. A surprise stays one: without the stops there
// is nothing about them in here either.

/** "20270102T183000". A date that runs past midnight ends on the next day. */
function stamp(day: string, minute: number): string {
  const date = addDays(day, Math.floor(minute / 1440)).replaceAll("-", "");
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date}T${pad(Math.floor(minute / 60) % 24)}${pad(minute % 60)}00`;
}

function describe(date: DateView, them: string, link: string) {
  const stops = date.stops ?? [];
  const lines = stops.map((stop) =>
    [`${clock(stop.start)} ${ideaName(stop.id)}`, stop.place?.name, stop.place?.address].filter(Boolean).join(", "),
  );
  return {
    title: `Date with ${them}`,
    where: stops.find((stop) => stop.place)?.place?.address ?? "",
    details: [...(stops.length > 0 ? [stopNames(stops), ...lines, ""] : []), link].join("\n"),
  };
}

export function googleEvent(date: DateView, them: string, link: string, timeZone: string): string {
  const { title, where, details } = describe(date, them, link);
  const url = new URL("https://calendar.google.com/calendar/render");
  url.search = new URLSearchParams({
    action: "TEMPLATE",
    text: title,
    dates: `${stamp(date.day, date.start)}/${stamp(date.day, date.end)}`,
    ctz: timeZone,
    location: where,
    details,
  }).toString();
  return url.toString();
}

/** For Apple's calendar, Outlook and everything else. Times are the ones on the wall there. */
export function eventFile(date: DateView, them: string, link: string): string {
  const { title, where, details } = describe(date, them, link);
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Cutely Ask Me//EN",
    "BEGIN:VEVENT",
    `UID:${link.split("/").pop()}@cutelyaskme`,
    // When this file was made, which has to be in UTC.
    `DTSTAMP:${new Date().toISOString().replace(/[-:]|\.\d+/g, "")}`,
    `DTSTART:${stamp(date.day, date.start)}`,
    `DTEND:${stamp(date.day, date.end)}`,
    `SUMMARY:${icsEscape(title)}`,
    ...(where ? [`LOCATION:${icsEscape(where)}`] : []),
    `DESCRIPTION:${icsEscape(details)}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
}

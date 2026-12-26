import { AREAS } from "../areas";
import { looksFor } from "../looks";
import { draftPlans, finishPlans } from "./plan";
import { samplePlaces } from "./sample-places";
import { addDays, timeKey, weekday } from "./times";
import type { Answer, Ask, AskerHalf, TimeKey } from "./types";
import type { Made } from "./views";

// What the demo has in place of a server: the real plan maker, with a short
// list of real places in Los Angeles where the app would search. Nothing leaves
// the page.

export const DEMO_ZONE = "America/Los_Angeles";

export function demoPlans(today: string, half: AskerHalf, answer: Answer): Made {
  const draft = draftPlans({ today, timeZone: DEMO_ZONE, asker: half, asked: answer });
  const places = Object.fromEntries(draft.searches.map(({ id }) => [id, samplePlaces(id)]));
  return { ...finishPlans(draft, places), half, at: new Date().toISOString() };
}

const area = (label: string) => AREAS.find((entry) => entry.label === label)!;

/** A story to skip ahead in: two people, a few days from now. */
export function demoStory(today: string): { ask: Ask; answer: Answer; half: AskerHalf } {
  // The first Saturday that isn't today.
  const saturday = addDays(today, ((6 - weekday(today) + 7) % 7) || 7);
  const sunday = addDays(saturday, 1);
  const times: TimeKey[] = [
    timeKey(saturday, "afternoon"),
    timeKey(saturday, "evening"),
    timeKey(sunday, "afternoon"),
    timeKey(sunday, "evening"),
  ];
  return {
    ask: { to: "Sam", from: "Alex", look: looksFor(today)[0].id, times },
    answer: {
      picks: ["ramen", "photo-booth", "sunset", "bookstore"],
      times: [times[1], times[2]],
      area: area("Highland Park"),
      reach: 30,
      needs: ["no-alcohol"],
      note: "Fair warning: I take ramen very seriously.",
    },
    half: { picks: ["ramen", "karaoke", "ice-cream"], times: [times[1], times[2]], area: area("Mar Vista"), reach: 30 },
  };
}

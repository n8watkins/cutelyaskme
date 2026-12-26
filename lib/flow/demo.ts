import { AREAS } from "../areas";
import { looksFor } from "../looks";
import { draftPlans, finishPlans } from "./plan";
import { samplePlaces } from "./sample-places";
import { addDays, timeKey, weekday } from "./times";
import type { Answer, Ask, AskerHalf, LeftOut, Plan, TimeKey } from "./types";

// What the demo has in place of a server: the real plan maker, with a short
// list of real places in Los Angeles where the app would search. Nothing leaves
// the page.

export const DEMO_ZONE = "America/Los_Angeles";

export function demoPlans(
  today: string,
  half: AskerHalf,
  answer: Answer,
): { plans: Plan[]; leftOut: LeftOut[] } {
  const draft = draftPlans({ today, timeZone: DEMO_ZONE, asker: half, asked: answer });
  return finishPlans(draft, Object.fromEntries(draft.searches.map(({ id }) => [id, samplePlaces(id)])));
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
      picks: ["taco-truck", "mini-golf", "sunset", "bookstore"],
      times: [times[1], times[2]],
      area: area("Silver Lake"),
      reach: 30,
      needs: ["no-alcohol"],
      note: "I'm so bad at mini golf. Let's go play mini golf.",
    },
    half: { picks: ["mini-golf", "ice-cream", "arcade"], times: [times[1], times[2]], area: area("Culver City"), reach: 45 },
  };
}

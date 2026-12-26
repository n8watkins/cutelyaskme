import { seasonsOn, type Season } from "./activities";

// The looks someone can dress their ask in. The colors and the pattern behind
// each one live in components/flow/flow.css under [data-look="<id>"], and pictures
// drawn for a look go in public/art/looks/<id>/ (see art/STYLE_GUIDE.md).
//
// Ids are saved with every ask, so a look can be renamed or recolored, but an
// id never changes and never goes away.

export type LookId =
  | "bubblegum"
  | "matcha"
  | "arcade"
  | "beach"
  | "christmas"
  | "newyear"
  | "valentines"
  | "halloween"
  | "thanksgiving";

export type Look = {
  id: LookId;
  name: string;
  /** The question on the card. */
  question: string;
  /** When we suggest it first. */
  season?: Season;
};

const QUESTION = "Will you go on a date with me?";

export const LOOKS: readonly Look[] = [
  { id: "bubblegum", name: "Bubblegum", question: QUESTION },
  { id: "matcha", name: "Matcha", question: QUESTION },
  { id: "arcade", name: "Arcade", question: "Will you be my player two?" },
  { id: "beach", name: "Beach", question: "Will you go on a sunny date with me?", season: "summer" },
  { id: "christmas", name: "Christmas", question: "Will you be my Christmas date?", season: "christmas" },
  { id: "newyear", name: "New Year's", question: "Will you start the year with me?", season: "newyear" },
  { id: "valentines", name: "Valentine's", question: "Will you be my valentine?", season: "valentines" },
  { id: "halloween", name: "Halloween", question: "Will you get spooky with me?", season: "halloween" },
  { id: "thanksgiving", name: "Thanksgiving", question: "Will you be my cozy date?", season: "thanksgiving" },
];

export const DEFAULT_LOOK: LookId = "bubblegum";

export function isLookId(value: unknown): value is LookId {
  return LOOKS.some((look) => look.id === value);
}

export function getLook(id: string): Look {
  return LOOKS.find((look) => look.id === id) ?? LOOKS[0];
}

/** Every look, with the ones that suit the day first. */
export function looksFor(date: string): Look[] {
  const now = seasonsOn(date);
  const rank = (look: Look) => (look.season && now.includes(look.season) ? 0 : 1);
  return [...LOOKS].sort((a, b) => rank(a) - rank(b));
}

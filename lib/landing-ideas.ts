// The date ideas on the landing page: what a visitor swipes, what lands on
// their island, and what POST /api/wishes is allowed to store. Ids are saved in
// the database, so rename labels freely but never an id.

export const IDEA_IDS = [
  "tacos", "stars", "books", "pier", "picnic", "arcade", "music", "movie",
] as const;
export type IdeaId = (typeof IDEA_IDS)[number];

type Mood = "slow" | "playful" | "lively";

export type Idea = {
  id: IdeaId;
  title: string;
  line: string;
  mood: Mood;
  /** Where it falls in an evening, 0 (late afternoon) to 1 (late night). */
  hour: number;
  /** What the night says when it reaches this stop. */
  moment: string;
  /** A real Los Angeles example. Not a partner. */
  place: string;
  area: string;
};

export const IDEAS: readonly Idea[] = [
  {
    id: "tacos",
    title: "Tacos from a truck",
    line: "Standing up, extra napkins",
    mood: "lively",
    hour: 0.42,
    moment: "Order one of everything and split it.",
    place: "Grand Central Market",
    area: "Downtown",
  },
  {
    id: "stars",
    title: "Stars from a hilltop",
    line: "Whole city underneath you",
    mood: "slow",
    hour: 0.95,
    moment: "Find one constellation. Make up the rest.",
    place: "Griffith Observatory",
    area: "Griffith Park",
  },
  {
    id: "books",
    title: "Lost in a bookstore",
    line: "Pick a book for each other",
    mood: "slow",
    hour: 0.2,
    moment: "Ten minutes apart, then trade what you found.",
    place: "The Last Bookstore",
    area: "Downtown",
  },
  {
    id: "pier",
    title: "One ride on the pier",
    line: "Stuck at the top, hopefully",
    mood: "playful",
    hour: 0.5,
    moment: "Get in line just before the sun goes down.",
    place: "Santa Monica Pier",
    area: "Santa Monica",
  },
  {
    id: "picnic",
    title: "A picnic, no rush",
    line: "Shoes off, phones away",
    mood: "slow",
    hour: 0.05,
    moment: "Bring one thing they mentioned last week.",
    place: "Echo Park Lake",
    area: "Echo Park",
  },
  {
    id: "arcade",
    title: "An arcade rematch",
    line: "Loser buys dessert",
    mood: "playful",
    hour: 0.68,
    moment: "Best of three. Then best of five.",
    place: "XLanes",
    area: "Little Tokyo",
  },
  {
    id: "music",
    title: "Live music, any genre",
    line: "Dance badly on purpose",
    mood: "lively",
    hour: 0.8,
    moment: "Stand close enough that you have to lean in to talk.",
    place: "Lodge Room",
    area: "Highland Park",
  },
  {
    id: "movie",
    title: "A movie outdoors",
    line: "One blanket between two",
    mood: "playful",
    hour: 0.88,
    moment: "Let them pick it. No sighing.",
    place: "Hollywood Forever",
    area: "Hollywood",
  },
];

export const ideaById = Object.fromEntries(IDEAS.map((idea) => [idea.id, idea])) as Record<IdeaId, Idea>;

/** What the night uses for anyone who scrolls on without swiping. */
export const DEFAULT_NIGHT: IdeaId[] = ["picnic", "tacos", "stars"];

/** "What made your best date so good?" */
export const BEST_PARTS = [
  { id: "time", label: "Lost track of time", tip: "Then leave the last stop open-ended. That hour is the date." },
  { id: "laughed", label: "Laughed all night", tip: "Then start with something you're both bad at." },
  { id: "remembered", label: "They really listened", tip: "Then plan one stop around a thing they said once." },
  { id: "unplanned", label: "No plan at all", tip: "Then book the first stop only, and wander from there." },
  { id: "new", label: "Something new", tip: "Then pick the place neither of you has been to." },
  { id: "place", label: "Beautiful place", tip: "Then time it for sunset. It does half the work." },
  { id: "not-yet", label: "Haven't had it yet", tip: "Good. You get to plan it on purpose." },
] as const;
export type BestPartId = (typeof BEST_PARTS)[number]["id"];

/** Keepsakes people can vote for. None of them are on sale. */
export const GIFTS = [
  { id: "magnet", short: "Magnet", title: "Photo magnet", price: "about $12", note: "Your best frame, on the fridge" },
  { id: "locket", short: "Heart", title: "Engraved heart", price: "about $45", note: "Your words, on a chain" },
  { id: "globe", short: "Globe", title: "Snow globe", price: "about $120", note: "The island you built, under glass" },
] as const;
export type GiftId = (typeof GIFTS)[number]["id"];

/** The stops for one night: up to three loved ideas, spread over the evening. */
export function planNight(loved: readonly IdeaId[]): IdeaId[] {
  const chosen = [...new Set(loved)];
  for (const id of DEFAULT_NIGHT) if (chosen.length < 3 && !chosen.includes(id)) chosen.push(id);
  const byHour = chosen.sort((a, b) => ideaById[a].hour - ideaById[b].hour);
  if (byHour.length === 3) return byHour;
  return [byHour[0], byHour[Math.floor(byHour.length / 2)], byHour[byHour.length - 1]];
}

export type DateType = { title: string; body: string };

/** Reads the swipes back as something worth disagreeing with. */
export function readDateType(loved: readonly IdeaId[]): DateType {
  if (loved.length === 0) {
    return {
      title: "You're hard to impress.",
      body: "Fair. None of these were it, which means yours is more interesting. Tell us below.",
    };
  }
  if (loved.length === IDEA_IDS.length) {
    return {
      title: "You'd say yes to anything.",
      body: "For you it was never about the place. It's who's standing next to you.",
    };
  }
  const score: Record<Mood, number> = { slow: 0, playful: 0, lively: 0 };
  const size: Record<Mood, number> = { slow: 0, playful: 0, lively: 0 };
  for (const idea of IDEAS) {
    size[idea.mood] += 1;
    if (loved.includes(idea.id)) score[idea.mood] += 1;
  }
  const ranked = (Object.keys(score) as Mood[]).sort((a, b) => score[b] / size[b] - score[a] / size[a]);
  if (score[ranked[0]] / size[ranked[0]] === score[ranked[1]] / size[ranked[1]]) {
    return {
      title: "You like a night with range.",
      body: "Quiet start, loud middle, long walk home. One stop was never going to be enough.",
    };
  }
  return {
    slow: {
      title: "You take the slow way home.",
      body: "You'd trade a packed night for one conversation that runs too long.",
    },
    playful: {
      title: "You flirt by competing.",
      body: "Give you a game, a ride or a bet, and the small talk takes care of itself.",
    },
    lively: {
      title: "You want the night to be loud.",
      body: "Good food, good noise, and a reason to stand a little closer.",
    },
  }[ranked[0]];
}

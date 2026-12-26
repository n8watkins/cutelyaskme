// Every date idea in the app, in one list. Add one here and everything else
// picks it up: the sticker sheet, the plan maker and the list of pictures still
// to make. Its picture is public/art/activities/<id>.webp, and what to draw for
// it goes in art/pictures.json (see art/STYLE_GUIDE.md).
//
// The 21 names from the first planner (Coffee, Movie, Mini golf...) are kept
// word for word, because saved plans use the name as a key.

export type Part = "morning" | "afternoon" | "evening" | "night";

export type Group =
  | "eat"
  | "sips"
  | "play"
  | "make"
  | "wander"
  | "outside"
  | "shows"
  | "home"
  | "good";

export type Season =
  | "spring"
  | "summer"
  | "fall"
  | "halloween"
  | "thanksgiving"
  | "christmas"
  | "newyear"
  | "winter"
  | "valentines";

/** Where an idea happens. Google is paid per search, the open map is free. */
export type Find =
  | { by: "google"; query: string }
  | { by: "map"; kind: "park" | "viewpoint" | "stargazing" | "scenic_drive" }
  | { by: "home" }
  | { by: "anywhere" };

/** What an idea is for in a plan: a meal, a small treat, the main thing, or an easy extra. */
export type Slot = "meal" | "treat" | "main" | "extra";

export type Activity = {
  id: string;
  name: string;
  note: string;
  emoji: string;
  group: Group;
  slot: Slot;
  minutes: number;
  parts: readonly Part[];
  setting: "in" | "out";
  /** What the sky has to be doing. Absent = it doesn't matter. */
  light?: "day" | "sunset" | "sunrise" | "dark";
  /** For each person: 0 free, 1 under $20, 2 up to $50, 3 more than that. */
  cost: 0 | 1 | 2 | 3;
  /** 1 sit and talk, 2 on your feet, 3 you will sweat. */
  energy: 1 | 2 | 3;
  find: Find;
  /** Only offered at these times of year. Absent = all year. */
  season?: readonly Season[];
  /** Built around alcohol, so 21 and over. */
  drinks?: true;
  loud?: true;
};

export const GROUPS: readonly { id: Group; name: string }[] = [
  { id: "eat", name: "Eat" },
  { id: "sips", name: "Sweets and sips" },
  { id: "play", name: "Play" },
  { id: "make", name: "Make" },
  { id: "wander", name: "Wander" },
  { id: "outside", name: "Outside" },
  { id: "shows", name: "Shows" },
  { id: "home", name: "Stay in" },
  { id: "good", name: "Feel good" },
];

const DAY = ["morning", "afternoon"] as const;
const MORNING = ["morning"] as const;
const AFTERNOON = ["afternoon"] as const;
const LATE = ["evening", "night"] as const;
const EVENING = ["evening"] as const;
const NIGHT = ["night"] as const;
const NOT_LATE = ["morning", "afternoon", "evening"] as const;
const NOT_EARLY = ["afternoon", "evening", "night"] as const;
const MIDDAY = ["afternoon", "evening"] as const;
const ANY = ["morning", "afternoon", "evening", "night"] as const;

const google = (query: string): Find => ({ by: "google", query });
const HOME: Find = { by: "home" };
const ANYWHERE: Find = { by: "anywhere" };
const PARK: Find = { by: "map", kind: "park" };
const VIEW: Find = { by: "map", kind: "viewpoint" };

export const ACTIVITIES: readonly Activity[] = [
  // Eat
  { id: "taco-truck", name: "Taco truck", note: "Standing up, extra napkins", emoji: "🌮", group: "eat", slot: "meal", minutes: 45, parts: NOT_EARLY, setting: "out", cost: 1, energy: 1, find: google("taco truck") },
  { id: "ramen", name: "Ramen", note: "Two bowls, foggy glasses", emoji: "🍜", group: "eat", slot: "meal", minutes: 60, parts: NOT_EARLY, setting: "in", cost: 1, energy: 1, find: google("ramen restaurant") },
  { id: "sushi", name: "Sushi", note: "Fight over the last piece", emoji: "🍣", group: "eat", slot: "meal", minutes: 75, parts: NOT_EARLY, setting: "in", cost: 2, energy: 1, find: google("sushi restaurant") },
  { id: "pizza", name: "Pizza by the slice", note: "Fold it, walk, repeat", emoji: "🍕", group: "eat", slot: "meal", minutes: 45, parts: NOT_EARLY, setting: "in", cost: 1, energy: 1, find: google("pizza by the slice") },
  { id: "korean-bbq", name: "Korean BBQ", note: "You flip, they judge", emoji: "🥩", group: "eat", slot: "meal", minutes: 90, parts: LATE, setting: "in", cost: 2, energy: 1, find: google("korean bbq restaurant"), loud: true },
  { id: "hot-pot", name: "Hot pot", note: "One pot, many opinions", emoji: "🍲", group: "eat", slot: "meal", minutes: 90, parts: LATE, setting: "in", cost: 2, energy: 1, find: google("hot pot restaurant") },
  { id: "dumplings", name: "Dumplings", note: "Burn your tongues together", emoji: "🥟", group: "eat", slot: "meal", minutes: 60, parts: NOT_EARLY, setting: "in", cost: 1, energy: 1, find: google("dumpling restaurant") },
  { id: "burgers", name: "Burgers and fries", note: "One basket of fries, four hands", emoji: "🍔", group: "eat", slot: "meal", minutes: 60, parts: NOT_EARLY, setting: "in", cost: 1, energy: 1, find: google("burger restaurant") },
  { id: "diner", name: "Diner booth", note: "Pancakes at the wrong time of day", emoji: "🥞", group: "eat", slot: "meal", minutes: 60, parts: ANY, setting: "in", cost: 1, energy: 1, find: google("classic diner") },
  { id: "brunch", name: "Brunch", note: "Eggs first, plans later", emoji: "🍳", group: "eat", slot: "meal", minutes: 75, parts: DAY, setting: "in", cost: 2, energy: 1, find: google("brunch restaurant") },
  { id: "dim-sum", name: "Dim sum", note: "Point at the carts, hope for the best", emoji: "🥠", group: "eat", slot: "meal", minutes: 75, parts: DAY, setting: "in", cost: 1, energy: 1, find: google("dim sum restaurant") },
  { id: "pasta", name: "Pasta night", note: "Soft lighting, loud slurping", emoji: "🍝", group: "eat", slot: "meal", minutes: 90, parts: LATE, setting: "in", cost: 2, energy: 1, find: google("italian restaurant") },
  { id: "small-plates", name: "Small plates", note: "Order six things, share all six", emoji: "🍢", group: "eat", slot: "meal", minutes: 90, parts: LATE, setting: "in", cost: 2, energy: 1, find: google("tapas restaurant") },
  { id: "curry", name: "Curry house", note: "Tear the naan down the middle", emoji: "🍛", group: "eat", slot: "meal", minutes: 75, parts: NOT_EARLY, setting: "in", cost: 1, energy: 1, find: google("indian restaurant") },
  { id: "ethiopian", name: "Ethiopian food", note: "One big plate, no forks", emoji: "🫓", group: "eat", slot: "meal", minutes: 75, parts: NOT_EARLY, setting: "in", cost: 1, energy: 1, find: google("ethiopian restaurant") },
  { id: "food-hall", name: "Food hall", note: "Split up, meet back with snacks", emoji: "🍱", group: "eat", slot: "meal", minutes: 75, parts: NOT_LATE, setting: "in", cost: 1, energy: 2, find: google("food hall") },
  { id: "night-market", name: "Night market", note: "Eat your way down one street", emoji: "🏮", group: "eat", slot: "meal", minutes: 90, parts: LATE, setting: "out", cost: 1, energy: 2, find: google("night market"), loud: true },
  { id: "picnic", name: "Park picnic", note: "Blanket, snacks, nowhere to be", emoji: "🧺", group: "eat", slot: "meal", minutes: 90, parts: NOT_LATE, setting: "out", light: "day", cost: 1, energy: 1, find: PARK },
  { id: "fancy-dinner", name: "Fancy dinner", note: "Book it, iron something", emoji: "🍽️", group: "eat", slot: "meal", minutes: 120, parts: LATE, setting: "in", cost: 3, energy: 1, find: google("fine dining restaurant") },

  // Sweets and sips
  { id: "coffee", name: "Coffee", note: "The classic for a reason", emoji: "☕", group: "sips", slot: "treat", minutes: 45, parts: DAY, setting: "in", cost: 1, energy: 1, find: google("coffee shop") },
  { id: "tea", name: "Tea stop", note: "Warm cup, soft talking", emoji: "🫖", group: "sips", slot: "treat", minutes: 45, parts: NOT_LATE, setting: "in", cost: 1, energy: 1, find: google("tea room") },
  { id: "boba", name: "Boba", note: "Trade sips, defend your order", emoji: "🧋", group: "sips", slot: "treat", minutes: 30, parts: NOT_EARLY, setting: "in", cost: 1, energy: 1, find: google("boba tea shop") },
  { id: "matcha", name: "Matcha", note: "Green and a little smug", emoji: "🍵", group: "sips", slot: "treat", minutes: 40, parts: DAY, setting: "in", cost: 1, energy: 1, find: google("matcha cafe") },
  { id: "ice-cream", name: "Ice cream", note: "Race the drip", emoji: "🍦", group: "sips", slot: "treat", minutes: 30, parts: NOT_EARLY, setting: "out", cost: 1, energy: 1, find: google("ice cream shop") },
  { id: "donuts", name: "Donuts", note: "Half of each, that's the rule", emoji: "🍩", group: "sips", slot: "treat", minutes: 30, parts: ANY, setting: "in", cost: 1, energy: 1, find: google("donut shop") },
  { id: "bakery", name: "Bakery run", note: "Point at the flaky ones", emoji: "🥐", group: "sips", slot: "treat", minutes: 30, parts: MORNING, setting: "in", cost: 1, energy: 1, find: google("bakery") },
  { id: "hot-chocolate", name: "Hot chocolate", note: "Extra marshmallows, obviously", emoji: "🍫", group: "sips", slot: "treat", minutes: 30, parts: NOT_EARLY, setting: "in", cost: 1, energy: 1, find: google("hot chocolate cafe") },
  { id: "dessert", name: "Dessert for dinner", note: "Nobody can stop you", emoji: "🍰", group: "sips", slot: "treat", minutes: 45, parts: LATE, setting: "in", cost: 1, energy: 1, find: google("dessert bar") },
  { id: "chocolate-tasting", name: "Chocolate tasting", note: "Very serious research", emoji: "🍬", group: "sips", slot: "treat", minutes: 45, parts: MIDDAY, setting: "in", cost: 2, energy: 1, find: google("chocolate shop") },
  { id: "wine-tasting", name: "Wine tasting", note: "Say oaky with confidence", emoji: "🍷", group: "sips", slot: "main", minutes: 75, parts: MIDDAY, setting: "in", cost: 2, energy: 1, find: google("wine tasting room"), drinks: true },
  { id: "drinks", name: "Drinks", note: "Something sparkly or cozy", emoji: "🍹", group: "sips", slot: "treat", minutes: 75, parts: LATE, setting: "in", cost: 2, energy: 1, find: google("cocktail bar"), drinks: true },
  { id: "rooftop", name: "Rooftop bar", note: "The skyline does the work", emoji: "🌃", group: "sips", slot: "treat", minutes: 75, parts: LATE, setting: "out", cost: 2, energy: 1, find: google("rooftop bar"), drinks: true },
  { id: "brewery", name: "Brewery", note: "Two flights, one favorite", emoji: "🍺", group: "sips", slot: "treat", minutes: 75, parts: NOT_EARLY, setting: "in", cost: 1, energy: 1, find: google("brewery taproom"), drinks: true, loud: true },
  { id: "speakeasy", name: "Speakeasy", note: "Find the door first", emoji: "🥃", group: "sips", slot: "treat", minutes: 75, parts: NIGHT, setting: "in", cost: 3, energy: 1, find: google("speakeasy bar"), drinks: true },
  { id: "mocktails", name: "Mocktails", note: "All of the umbrella, none of the headache", emoji: "🍸", group: "sips", slot: "treat", minutes: 60, parts: LATE, setting: "in", cost: 1, energy: 1, find: google("mocktail bar") },

  // Play
  { id: "mini-golf", name: "Mini golf", note: "Loser buys ice cream", emoji: "⛳", group: "play", slot: "main", minutes: 90, parts: ANY, setting: "out", cost: 1, energy: 2, find: google("mini golf course") },
  { id: "arcade", name: "Arcade", note: "Tiny competition, no mercy", emoji: "🕹️", group: "play", slot: "main", minutes: 90, parts: NOT_EARLY, setting: "in", cost: 1, energy: 2, find: google("arcade"), loud: true },
  { id: "bowling", name: "Bowling", note: "Rented shoes, real rivalry", emoji: "🎳", group: "play", slot: "main", minutes: 90, parts: NOT_EARLY, setting: "in", cost: 1, energy: 2, find: google("bowling alley"), loud: true },
  { id: "board-games", name: "Board games", note: "Cute rivalry, controlled chaos", emoji: "🎲", group: "play", slot: "main", minutes: 90, parts: NOT_EARLY, setting: "in", cost: 1, energy: 1, find: google("board game cafe") },
  { id: "pool", name: "Shoot pool", note: "Call your shot, miss it anyway", emoji: "🎱", group: "play", slot: "main", minutes: 75, parts: LATE, setting: "in", cost: 1, energy: 2, find: google("pool hall") },
  { id: "ping-pong", name: "Ping pong", note: "First to eleven, again", emoji: "🏓", group: "play", slot: "main", minutes: 60, parts: NOT_EARLY, setting: "in", cost: 1, energy: 3, find: google("ping pong") },
  { id: "karaoke", name: "Karaoke", note: "Pick each other's song", emoji: "🎤", group: "play", slot: "main", minutes: 90, parts: LATE, setting: "in", cost: 2, energy: 2, find: google("karaoke bar"), loud: true },
  { id: "trivia", name: "Trivia night", note: "Learn what useless things they know", emoji: "💡", group: "play", slot: "main", minutes: 120, parts: EVENING, setting: "in", cost: 1, energy: 1, find: google("trivia night"), loud: true },
  { id: "escape-room", name: "Escape room", note: "See how you both handle a locked door", emoji: "🗝️", group: "play", slot: "main", minutes: 75, parts: NOT_EARLY, setting: "in", cost: 2, energy: 2, find: google("escape room") },
  { id: "go-karts", name: "Go-karts", note: "Drive like you mean it", emoji: "🏎️", group: "play", slot: "main", minutes: 60, parts: NOT_EARLY, setting: "in", cost: 2, energy: 2, find: google("go kart racing"), loud: true },
  { id: "trampolines", name: "Trampoline park", note: "Grip socks are the dress code", emoji: "🧦", group: "play", slot: "main", minutes: 60, parts: NOT_LATE, setting: "in", cost: 2, energy: 3, find: google("trampoline park"), loud: true },
  { id: "claw-machines", name: "Claw machines", note: "Win them something ugly", emoji: "🧸", group: "play", slot: "extra", minutes: 45, parts: NOT_EARLY, setting: "in", cost: 1, energy: 1, find: google("claw machine arcade") },
  { id: "roller-skating", name: "Roller skating", note: "Hold hands or fall down", emoji: "🛼", group: "play", slot: "main", minutes: 90, parts: NOT_EARLY, setting: "in", cost: 1, energy: 3, find: google("roller skating rink"), loud: true },
  { id: "ice-skating", name: "Ice skating", note: "Wobble with confidence", emoji: "⛸️", group: "play", slot: "main", minutes: 75, parts: NOT_EARLY, setting: "in", cost: 1, energy: 3, find: google("ice skating rink") },
  { id: "tennis", name: "Tennis", note: "Love means zero", emoji: "🎾", group: "play", slot: "main", minutes: 60, parts: NOT_LATE, setting: "out", light: "day", cost: 0, energy: 3, find: google("public tennis courts") },
  { id: "pickleball", name: "Pickleball", note: "Everyone's doing it, so find out why", emoji: "🥒", group: "play", slot: "main", minutes: 60, parts: NOT_LATE, setting: "out", light: "day", cost: 0, energy: 3, find: google("pickleball courts") },
  { id: "hoops", name: "Shoot hoops", note: "Winner picks dinner", emoji: "🏀", group: "play", slot: "extra", minutes: 45, parts: NOT_LATE, setting: "out", light: "day", cost: 0, energy: 3, find: google("outdoor basketball court") },
  { id: "climbing", name: "Climbing gym", note: "Cheer from below", emoji: "🧗", group: "play", slot: "main", minutes: 90, parts: ANY, setting: "in", cost: 2, energy: 3, find: google("climbing gym") },
  { id: "archery", name: "Archery", note: "Cupid practice", emoji: "🏹", group: "play", slot: "main", minutes: 60, parts: DAY, setting: "out", light: "day", cost: 2, energy: 2, find: google("archery range") },
  { id: "ferris-wheel", name: "Ferris wheel", note: "Stuck at the top, hopefully", emoji: "🎡", group: "play", slot: "extra", minutes: 45, parts: NOT_EARLY, setting: "out", cost: 1, energy: 1, find: google("ferris wheel") },
  { id: "theme-park", name: "Theme park", note: "Scream, then eat something fried", emoji: "🎢", group: "play", slot: "main", minutes: 300, parts: DAY, setting: "out", cost: 3, energy: 3, find: google("theme park"), loud: true },

  // Make
  { id: "pottery", name: "Pottery class", note: "Yes, like the movie", emoji: "🏺", group: "make", slot: "main", minutes: 120, parts: NOT_LATE, setting: "in", cost: 2, energy: 2, find: google("pottery class") },
  { id: "paint-and-sip", name: "Paint and sip", note: "Same picture, two disasters", emoji: "🎨", group: "make", slot: "main", minutes: 120, parts: LATE, setting: "in", cost: 2, energy: 1, find: google("paint and sip studio") },
  { id: "candle-making", name: "Candle making", note: "Argue about smells", emoji: "🕯️", group: "make", slot: "main", minutes: 75, parts: MIDDAY, setting: "in", cost: 2, energy: 1, find: google("candle making workshop") },
  { id: "rings", name: "Make rings", note: "Something small for each other", emoji: "💍", group: "make", slot: "main", minutes: 120, parts: MIDDAY, setting: "in", cost: 3, energy: 1, find: google("ring making class") },
  { id: "flowers", name: "Flower arranging", note: "Say it with stems", emoji: "💐", group: "make", slot: "main", minutes: 75, parts: NOT_LATE, setting: "in", cost: 2, energy: 1, find: google("flower arranging class") },
  { id: "terrarium", name: "Terrarium making", note: "A tiny world you both water", emoji: "🌱", group: "make", slot: "main", minutes: 75, parts: NOT_LATE, setting: "in", cost: 2, energy: 1, find: google("terrarium workshop") },
  { id: "dance-class", name: "Dance class", note: "Step on each other's feet, legally", emoji: "💃", group: "make", slot: "main", minutes: 75, parts: LATE, setting: "in", cost: 1, energy: 3, find: google("salsa dance class"), loud: true },
  { id: "cooking-class", name: "Cooking class", note: "Someone else does the dishes", emoji: "👩‍🍳", group: "make", slot: "main", minutes: 150, parts: MIDDAY, setting: "in", cost: 3, energy: 2, find: google("couples cooking class") },
  { id: "photo-booth", name: "Photo booth", note: "Proof that you were cute", emoji: "📸", group: "make", slot: "extra", minutes: 30, parts: NOT_EARLY, setting: "in", cost: 1, energy: 1, find: google("photo booth") },
  { id: "film-camera", name: "Film camera walk", note: "One roll, no deleting", emoji: "🎞️", group: "make", slot: "extra", minutes: 60, parts: NOT_LATE, setting: "out", light: "day", cost: 1, energy: 2, find: ANYWHERE },

  // Wander
  { id: "bookstore", name: "Bookstore", note: "Pick each other a book", emoji: "📚", group: "wander", slot: "extra", minutes: 60, parts: NOT_LATE, setting: "in", cost: 1, energy: 1, find: google("bookstore") },
  { id: "museum", name: "Museum", note: "Quiet wandering, whispered opinions", emoji: "🏛️", group: "wander", slot: "main", minutes: 120, parts: DAY, setting: "in", cost: 1, energy: 2, find: google("museum") },
  { id: "gallery", name: "Gallery stroll", note: "Nod like you get it", emoji: "🖼️", group: "wander", slot: "main", minutes: 75, parts: NOT_LATE, setting: "in", cost: 0, energy: 2, find: google("art gallery") },
  { id: "thrift", name: "Thrift browse", note: "Dress each other for ten dollars", emoji: "🧥", group: "wander", slot: "extra", minutes: 60, parts: DAY, setting: "in", cost: 1, energy: 2, find: google("thrift store") },
  { id: "records", name: "Record store", note: "Swap an album", emoji: "🎧", group: "wander", slot: "extra", minutes: 45, parts: MIDDAY, setting: "in", cost: 1, energy: 1, find: google("record store") },
  { id: "plants", name: "Plant shop", note: "Adopt something low effort", emoji: "🪴", group: "wander", slot: "extra", minutes: 45, parts: DAY, setting: "in", cost: 1, energy: 1, find: google("plant nursery") },
  { id: "flea-market", name: "Flea market", note: "Haggle badly", emoji: "🛍️", group: "wander", slot: "main", minutes: 90, parts: DAY, setting: "out", light: "day", cost: 1, energy: 2, find: google("flea market") },
  { id: "farmers-market", name: "Farmers market", note: "Buy one weird vegetable", emoji: "🥕", group: "wander", slot: "extra", minutes: 60, parts: MORNING, setting: "out", light: "day", cost: 1, energy: 2, find: google("farmers market") },
  { id: "aquarium", name: "Aquarium", note: "Blue light, slow fish", emoji: "🐠", group: "wander", slot: "main", minutes: 120, parts: DAY, setting: "in", cost: 2, energy: 2, find: google("aquarium") },
  { id: "zoo", name: "Zoo", note: "Find each other's spirit animal", emoji: "🦩", group: "wander", slot: "main", minutes: 150, parts: DAY, setting: "out", light: "day", cost: 2, energy: 2, find: google("zoo") },
  { id: "garden", name: "Botanical garden", note: "Read the plant names out loud", emoji: "🌷", group: "wander", slot: "main", minutes: 90, parts: DAY, setting: "out", light: "day", cost: 1, energy: 2, find: google("botanical garden") },
  { id: "planetarium", name: "Planetarium", note: "Lean back, look up", emoji: "🪐", group: "wander", slot: "main", minutes: 75, parts: MIDDAY, setting: "in", cost: 1, energy: 1, find: google("planetarium") },
  { id: "street-art", name: "Street art walk", note: "Take the photo, skip the caption", emoji: "🎨", group: "wander", slot: "extra", minutes: 60, parts: DAY, setting: "out", light: "day", cost: 0, energy: 2, find: google("street art murals") },
  { id: "library", name: "Library date", note: "Whisper only", emoji: "📖", group: "wander", slot: "extra", minutes: 45, parts: DAY, setting: "in", cost: 0, energy: 1, find: google("public library") },
  { id: "new-neighborhood", name: "A new neighborhood", note: "Somewhere neither of you knows", emoji: "🗺️", group: "wander", slot: "extra", minutes: 60, parts: NOT_LATE, setting: "out", light: "day", cost: 0, energy: 2, find: ANYWHERE },
  { id: "open-houses", name: "Open house tour", note: "Pretend you're buying", emoji: "🏡", group: "wander", slot: "extra", minutes: 60, parts: AFTERNOON, setting: "in", light: "day", cost: 0, energy: 2, find: ANYWHERE },
  { id: "shelter-dogs", name: "Meet shelter dogs", note: "Warning: you may leave with one", emoji: "🐶", group: "wander", slot: "extra", minutes: 45, parts: AFTERNOON, setting: "in", cost: 0, energy: 1, find: google("animal shelter") },
  { id: "cat-cafe", name: "Cat cafe", note: "Be ignored by cats", emoji: "🐱", group: "wander", slot: "main", minutes: 60, parts: MIDDAY, setting: "in", cost: 2, energy: 1, find: google("cat cafe") },

  // Outside
  { id: "sunset", name: "Sunset view", note: "Show up ten minutes early", emoji: "🌅", group: "outside", slot: "extra", minutes: 45, parts: EVENING, setting: "out", light: "sunset", cost: 0, energy: 1, find: VIEW },
  { id: "stargazing", name: "Stargazing", note: "Make up the constellations", emoji: "🌌", group: "outside", slot: "extra", minutes: 60, parts: NIGHT, setting: "out", light: "dark", cost: 0, energy: 1, find: { by: "map", kind: "stargazing" } },
  { id: "scenic-drive", name: "Scenic drive", note: "Playlist required", emoji: "🚗", group: "outside", slot: "extra", minutes: 60, parts: NOT_EARLY, setting: "out", light: "day", cost: 0, energy: 1, find: { by: "map", kind: "scenic_drive" } },
  { id: "hike", name: "Hike", note: "Earn the view, then lunch", emoji: "🥾", group: "outside", slot: "main", minutes: 120, parts: DAY, setting: "out", light: "day", cost: 0, energy: 3, find: google("hiking trail") },
  { id: "beach", name: "Beach day", note: "Sand gets everywhere, accept it", emoji: "🏖️", group: "outside", slot: "main", minutes: 150, parts: DAY, setting: "out", light: "day", cost: 0, energy: 2, find: google("beach") },
  { id: "bonfire", name: "Beach bonfire", note: "Smell like smoke for days", emoji: "🔥", group: "outside", slot: "main", minutes: 90, parts: LATE, setting: "out", light: "dark", cost: 1, energy: 1, find: google("beach fire pits") },
  { id: "bike-ride", name: "Bike ride", note: "Ring the bell a lot", emoji: "🚲", group: "outside", slot: "main", minutes: 75, parts: NOT_LATE, setting: "out", light: "day", cost: 1, energy: 3, find: google("bike rental") },
  { id: "kayaking", name: "Kayaking", note: "Same boat, different opinions", emoji: "🛶", group: "outside", slot: "main", minutes: 90, parts: DAY, setting: "out", light: "day", cost: 2, energy: 3, find: google("kayak rental") },
  { id: "swan-boats", name: "Swan boats", note: "Pedal in circles", emoji: "🦢", group: "outside", slot: "main", minutes: 60, parts: NOT_LATE, setting: "out", light: "day", cost: 1, energy: 2, find: google("swan pedal boats") },
  { id: "horses", name: "Horseback riding", note: "Your horse knows the way", emoji: "🐴", group: "outside", slot: "main", minutes: 90, parts: DAY, setting: "out", light: "day", cost: 3, energy: 2, find: google("horseback riding") },
  { id: "surf", name: "Surf lesson", note: "Swallow some ocean", emoji: "🏄", group: "outside", slot: "main", minutes: 120, parts: DAY, setting: "out", light: "day", cost: 3, energy: 3, find: google("surf lessons") },
  { id: "pool-day", name: "Pool day", note: "Cannonballs scored out of ten", emoji: "🏊", group: "outside", slot: "main", minutes: 120, parts: AFTERNOON, setting: "out", light: "day", cost: 1, energy: 2, find: google("public swimming pool"), season: ["spring", "summer"] },
  { id: "waterfall", name: "Waterfall", note: "Loud, pretty, slightly damp", emoji: "💦", group: "outside", slot: "main", minutes: 120, parts: DAY, setting: "out", light: "day", cost: 0, energy: 3, find: google("waterfall trail") },
  { id: "sunrise", name: "Sunrise", note: "Coffee is not optional", emoji: "🌄", group: "outside", slot: "extra", minutes: 60, parts: MORNING, setting: "out", light: "sunrise", cost: 0, energy: 1, find: VIEW },
  { id: "walk-a-dog", name: "Walk a dog", note: "Borrow one if you must", emoji: "🐕", group: "outside", slot: "extra", minutes: 45, parts: NOT_LATE, setting: "out", light: "day", cost: 0, energy: 2, find: google("dog park") },
  { id: "kites", name: "Fly a kite", note: "Run, trip, try again", emoji: "🪁", group: "outside", slot: "extra", minutes: 60, parts: DAY, setting: "out", light: "day", cost: 1, energy: 2, find: PARK },
  { id: "tide-pools", name: "Tide pools", note: "Look, don't poke", emoji: "🦀", group: "outside", slot: "extra", minutes: 60, parts: DAY, setting: "out", light: "day", cost: 0, energy: 2, find: google("tide pools") },
  { id: "cloud-watching", name: "Cloud watching", note: "That one is definitely a duck", emoji: "☁️", group: "outside", slot: "extra", minutes: 45, parts: AFTERNOON, setting: "out", light: "day", cost: 0, energy: 1, find: PARK },
  { id: "whales", name: "Whale watching", note: "Everyone gasps at once", emoji: "🐋", group: "outside", slot: "main", minutes: 180, parts: DAY, setting: "out", light: "day", cost: 3, energy: 1, find: google("whale watching tour") },
  { id: "balloon", name: "Hot air balloon", note: "Worth the alarm clock", emoji: "🎈", group: "outside", slot: "main", minutes: 180, parts: MORNING, setting: "out", light: "sunrise", cost: 3, energy: 1, find: google("hot air balloon ride") },
  { id: "berry-picking", name: "Berry picking", note: "One for the basket, two for you", emoji: "🍓", group: "outside", slot: "main", minutes: 75, parts: DAY, setting: "out", light: "day", cost: 1, energy: 2, find: google("strawberry picking farm"), season: ["spring", "summer"] },

  // Shows
  { id: "movie", name: "Movie", note: "Share the popcorn, guard the armrest", emoji: "🍿", group: "shows", slot: "main", minutes: 135, parts: NOT_EARLY, setting: "in", cost: 1, energy: 1, find: google("movie theater") },
  { id: "live-music", name: "Live music", note: "Stand close, sway badly", emoji: "🎵", group: "shows", slot: "main", minutes: 120, parts: LATE, setting: "in", cost: 2, energy: 2, find: google("live music venue"), loud: true },
  { id: "comedy", name: "Comedy show", note: "Second row, not the first", emoji: "😂", group: "shows", slot: "main", minutes: 100, parts: LATE, setting: "in", cost: 2, energy: 1, find: google("comedy club"), loud: true },
  { id: "theater", name: "See a play", note: "Argue about the ending", emoji: "🎭", group: "shows", slot: "main", minutes: 150, parts: LATE, setting: "in", cost: 3, energy: 1, find: google("theater") },
  { id: "jazz", name: "Jazz night", note: "Nod on the wrong beat", emoji: "🎷", group: "shows", slot: "main", minutes: 100, parts: LATE, setting: "in", cost: 2, energy: 1, find: google("jazz club") },
  { id: "outdoor-movie", name: "Outdoor movie", note: "Bring the big blanket", emoji: "🎬", group: "shows", slot: "main", minutes: 150, parts: LATE, setting: "out", light: "dark", cost: 1, energy: 1, find: google("outdoor movie screening"), season: ["spring", "summer", "fall"] },
  { id: "drive-in", name: "Drive-in movie", note: "Your car, your snacks", emoji: "🚙", group: "shows", slot: "main", minutes: 150, parts: NIGHT, setting: "out", light: "dark", cost: 1, energy: 1, find: google("drive-in theater") },
  { id: "ball-game", name: "Ball game", note: "Learn the rules from a stranger", emoji: "⚾", group: "shows", slot: "main", minutes: 180, parts: MIDDAY, setting: "out", cost: 2, energy: 1, find: google("baseball stadium"), season: ["spring", "summer", "fall"], loud: true },
  { id: "magic-show", name: "Magic show", note: "Figure out nothing", emoji: "🎩", group: "shows", slot: "main", minutes: 90, parts: LATE, setting: "in", cost: 2, energy: 1, find: google("magic show") },
  { id: "drag-show", name: "Drag show", note: "Bring cash, bring cheers", emoji: "👠", group: "shows", slot: "main", minutes: 120, parts: LATE, setting: "in", cost: 2, energy: 1, find: google("drag show"), loud: true },
  { id: "go-dancing", name: "Go dancing", note: "Nobody is watching", emoji: "🪩", group: "shows", slot: "main", minutes: 120, parts: NIGHT, setting: "in", cost: 1, energy: 3, find: google("dance club"), loud: true },

  // Stay in
  { id: "cook", name: "Cook together", note: "One chops, one tastes", emoji: "🍳", group: "home", slot: "meal", minutes: 90, parts: MIDDAY, setting: "in", cost: 1, energy: 2, find: HOME },
  { id: "bake", name: "Bake something", note: "Eat the dough, skip the oven", emoji: "🍪", group: "home", slot: "main", minutes: 90, parts: MIDDAY, setting: "in", cost: 1, energy: 2, find: HOME },
  { id: "movie-in", name: "Movie night in", note: "One veto each", emoji: "🛋️", group: "home", slot: "main", minutes: 120, parts: LATE, setting: "in", cost: 0, energy: 1, find: HOME },
  { id: "game-night", name: "Video games in", note: "Couch co-op only", emoji: "🎮", group: "home", slot: "main", minutes: 90, parts: NOT_EARLY, setting: "in", cost: 0, energy: 1, find: HOME },
  { id: "puzzle", name: "A big puzzle", note: "Edges first, obviously", emoji: "🧩", group: "home", slot: "main", minutes: 90, parts: NOT_EARLY, setting: "in", cost: 1, energy: 1, find: HOME },
  { id: "blanket-fort", name: "Blanket fort", note: "Structural integrity: low", emoji: "⛺", group: "home", slot: "main", minutes: 90, parts: LATE, setting: "in", cost: 0, energy: 2, find: HOME },
  { id: "portraits", name: "Paint each other", note: "Be kind. Or don't.", emoji: "🖌️", group: "home", slot: "main", minutes: 60, parts: NOT_EARLY, setting: "in", cost: 1, energy: 1, find: HOME },
  { id: "read-together", name: "Read together", note: "Quiet, but the good kind", emoji: "🛋️", group: "home", slot: "extra", minutes: 60, parts: ANY, setting: "in", cost: 0, energy: 1, find: HOME },
  { id: "playlist-swap", name: "Swap playlists", note: "Explain yourself, song by song", emoji: "📼", group: "home", slot: "extra", minutes: 45, parts: ANY, setting: "in", cost: 0, energy: 1, find: ANYWHERE },
  { id: "spa-night", name: "Spa night in", note: "Face masks, no photos", emoji: "🧖", group: "home", slot: "extra", minutes: 60, parts: LATE, setting: "in", cost: 1, energy: 1, find: HOME },
  { id: "letters", name: "Write each other letters", note: "Open them in a year", emoji: "💌", group: "home", slot: "extra", minutes: 45, parts: ANY, setting: "in", cost: 0, energy: 1, find: ANYWHERE },
  { id: "indoor-picnic", name: "Living room picnic", note: "Rain can't touch you", emoji: "🍕", group: "home", slot: "meal", minutes: 60, parts: MIDDAY, setting: "in", cost: 1, energy: 1, find: HOME },
  { id: "questions", name: "36 questions", note: "The famous ones. Good luck.", emoji: "💬", group: "home", slot: "extra", minutes: 60, parts: ANY, setting: "in", cost: 0, energy: 1, find: ANYWHERE },

  // Feel good
  { id: "yoga", name: "Yoga class", note: "Breathe, wobble, laugh", emoji: "🧘", group: "good", slot: "main", minutes: 60, parts: DAY, setting: "in", cost: 1, energy: 2, find: google("yoga studio") },
  { id: "spa", name: "Spa day", note: "Robes are mandatory", emoji: "🪷", group: "good", slot: "main", minutes: 120, parts: DAY, setting: "in", cost: 3, energy: 1, find: google("day spa") },
  { id: "sauna", name: "Sauna and cold plunge", note: "Regret it, then do it again", emoji: "🧊", group: "good", slot: "main", minutes: 90, parts: ANY, setting: "in", cost: 2, energy: 2, find: google("sauna and cold plunge") },
  { id: "run", name: "Morning run", note: "Talking pace, allegedly", emoji: "👟", group: "good", slot: "extra", minutes: 45, parts: MORNING, setting: "out", light: "day", cost: 0, energy: 3, find: PARK },
  { id: "volunteer", name: "Volunteer together", note: "Do something useful", emoji: "🤝", group: "good", slot: "main", minutes: 120, parts: DAY, setting: "in", cost: 0, energy: 2, find: google("volunteer food bank") },

  // Only at certain times of year
  { id: "christmas-lights", name: "Christmas lights", note: "Rate every house out of ten", emoji: "🎄", group: "outside", slot: "extra", minutes: 60, parts: LATE, setting: "out", light: "dark", cost: 0, energy: 1, find: google("christmas lights display"), season: ["christmas"] },
  { id: "christmas-market", name: "Christmas market", note: "Buy one wooden thing", emoji: "🎁", group: "wander", slot: "main", minutes: 75, parts: NOT_EARLY, setting: "out", cost: 1, energy: 2, find: google("christmas market"), season: ["christmas"] },
  { id: "gingerbread", name: "Gingerbread house", note: "It will collapse", emoji: "🍪", group: "home", slot: "main", minutes: 90, parts: NOT_EARLY, setting: "in", cost: 1, energy: 1, find: HOME, season: ["christmas"] },
  { id: "pick-a-tree", name: "Pick a tree", note: "Measure your ceiling first", emoji: "🌲", group: "outside", slot: "extra", minutes: 60, parts: NOT_LATE, setting: "out", light: "day", cost: 2, energy: 2, find: google("christmas tree farm"), season: ["christmas"] },
  { id: "snow-day", name: "Snow day", note: "Snowballs are legal", emoji: "⛄", group: "outside", slot: "main", minutes: 180, parts: DAY, setting: "out", light: "day", cost: 2, energy: 3, find: google("snow tubing"), season: ["winter", "christmas", "newyear"] },
  { id: "countdown", name: "New Year's countdown", note: "Ten seconds of pressure", emoji: "🎆", group: "shows", slot: "main", minutes: 180, parts: NIGHT, setting: "in", cost: 2, energy: 2, find: google("new year's eve party"), season: ["newyear"], loud: true },
  { id: "haunted-house", name: "Haunted house", note: "Grab an arm, any arm", emoji: "👻", group: "shows", slot: "main", minutes: 60, parts: LATE, setting: "in", cost: 2, energy: 2, find: google("haunted house attraction"), season: ["halloween"], loud: true },
  { id: "pumpkin-patch", name: "Pumpkin patch", note: "Find the ugliest one", emoji: "🎃", group: "outside", slot: "extra", minutes: 60, parts: NOT_LATE, setting: "out", light: "day", cost: 1, energy: 2, find: google("pumpkin patch"), season: ["halloween", "fall"] },
  { id: "carve-pumpkins", name: "Carve pumpkins", note: "Keep the seeds", emoji: "🔪", group: "home", slot: "main", minutes: 75, parts: NOT_EARLY, setting: "in", cost: 1, energy: 2, find: HOME, season: ["halloween"] },
  { id: "friendsgiving", name: "Friendsgiving", note: "Bring the good rolls", emoji: "🦃", group: "home", slot: "meal", minutes: 180, parts: MIDDAY, setting: "in", cost: 1, energy: 1, find: HOME, season: ["thanksgiving"] },
  { id: "pie", name: "Bake a pie", note: "Lattice is a commitment", emoji: "🥧", group: "home", slot: "main", minutes: 120, parts: MIDDAY, setting: "in", cost: 1, energy: 2, find: HOME, season: ["thanksgiving", "fall"] },
  { id: "fall-leaves", name: "Fall leaves walk", note: "Crunch every single one", emoji: "🍁", group: "outside", slot: "extra", minutes: 60, parts: DAY, setting: "out", light: "day", cost: 0, energy: 2, find: PARK, season: ["fall", "thanksgiving", "halloween"] },
  { id: "apple-picking", name: "Apple picking", note: "Eat the evidence", emoji: "🍎", group: "outside", slot: "main", minutes: 90, parts: DAY, setting: "out", light: "day", cost: 1, energy: 2, find: google("apple picking orchard"), season: ["fall", "halloween"] },
  { id: "fireworks", name: "Fireworks", note: "Find a hill early", emoji: "🎇", group: "shows", slot: "extra", minutes: 60, parts: NIGHT, setting: "out", light: "dark", cost: 0, energy: 1, find: VIEW, season: ["summer", "newyear"], loud: true },
  { id: "cherry-blossoms", name: "Cherry blossoms", note: "Stand under, look up", emoji: "🌸", group: "wander", slot: "extra", minutes: 60, parts: DAY, setting: "out", light: "day", cost: 0, energy: 1, find: google("cherry blossom garden"), season: ["spring"] },
  { id: "love-notes", name: "Make valentines", note: "Glue, glitter, feelings", emoji: "💝", group: "home", slot: "extra", minutes: 60, parts: NOT_EARLY, setting: "in", cost: 1, energy: 1, find: HOME, season: ["valentines"] },

  // One of you keeps a secret
  { id: "surprise", name: "Surprise ending", note: "One of you plans it, the other waits", emoji: "✨", group: "play", slot: "extra", minutes: 60, parts: ANY, setting: "out", cost: 1, energy: 1, find: ANYWHERE },
];

const byId = new Map(ACTIVITIES.map((activity) => [activity.id, activity]));
const byName = new Map(ACTIVITIES.map((activity) => [activity.name, activity]));

export function getActivity(id: string): Activity | undefined {
  return byId.get(id);
}

/** Saved plans name their stops ("Mini golf"), so this is how a stop finds its idea. */
export function getActivityByName(name: string): Activity | undefined {
  return byName.get(name);
}

export function isActivityId(value: unknown): value is string {
  return typeof value === "string" && byId.has(value);
}

/**
 * Which seasons a day falls in. Christmas belongs to winter too, so a day can
 * have two. The windows are when people plan these things, not the holiday
 * itself: Christmas lights go up after Thanksgiving.
 */
export function seasonsOn(date: string): Season[] {
  const [, month, day] = date.split("-").map(Number);
  const at = month * 100 + day;
  const seasons: Season[] = [];
  if (at >= 301 && at <= 531) seasons.push("spring");
  if (at >= 601 && at <= 915) seasons.push("summer");
  if (at >= 916 && at <= 1130) seasons.push("fall");
  if (at >= 1201 || at <= 229) seasons.push("winter");
  if (at >= 925 && at <= 1031) seasons.push("halloween");
  if (at >= 1101 && at <= 1130) seasons.push("thanksgiving");
  if (at >= 1125 && at <= 1226) seasons.push("christmas");
  if (at >= 1227 || at <= 101) seasons.push("newyear");
  if (at >= 125 && at <= 214) seasons.push("valentines");
  return seasons;
}

/** Ideas that make sense on at least one of these days. */
export function activitiesOn(dates: readonly string[]): Activity[] {
  const now = new Set(dates.flatMap(seasonsOn));
  return ACTIVITIES.filter(
    (activity) => !activity.season || activity.season.some((season) => now.has(season)),
  );
}

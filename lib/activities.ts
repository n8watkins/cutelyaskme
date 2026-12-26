// Every date idea in the app, in one list. The picture for each one is
// public/art/activities/<id>.webp, and `art` says what to draw: see
// art/STYLE_GUIDE.md. Add an idea here and everything else picks it up: the
// picks deck, the plan maker and the list of pictures still to make.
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
  /** The two of them, as they appear in the picture. */
  art: string;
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
  { id: "taco-truck", name: "Taco truck", note: "Standing up, extra napkins", emoji: "🌮", group: "eat", slot: "meal", minutes: 45, parts: NOT_EARLY, setting: "out", cost: 1, energy: 1, find: google("taco truck"), art: "two crunchy tacos sitting side by side on the counter of a tiny mint green food truck with a striped awning" },
  { id: "ramen", name: "Ramen", note: "Two bowls, foggy glasses", emoji: "🍜", group: "eat", slot: "meal", minutes: 60, parts: NOT_EARLY, setting: "in", cost: 1, energy: 1, find: google("ramen restaurant"), art: "two ramen bowls, one pink and one mint, with noodles, half an egg and steam curling up" },
  { id: "sushi", name: "Sushi", note: "Fight over the last piece", emoji: "🍣", group: "eat", slot: "meal", minutes: 75, parts: NOT_EARLY, setting: "in", cost: 2, energy: 1, find: google("sushi restaurant"), art: "two pieces of salmon nigiri sitting on a small wooden board with one pair of chopsticks" },
  { id: "pizza", name: "Pizza by the slice", note: "Fold it, walk, repeat", emoji: "🍕", group: "eat", slot: "meal", minutes: 45, parts: NOT_EARLY, setting: "in", cost: 1, energy: 1, find: google("pizza by the slice"), art: "two slices of pizza joined by one long string of melted cheese" },
  { id: "korean-bbq", name: "Korean BBQ", note: "You flip, they judge", emoji: "🥩", group: "eat", slot: "meal", minutes: 90, parts: LATE, setting: "in", cost: 2, energy: 1, find: google("korean bbq restaurant"), art: "a pair of silver tongs and a green lettuce wrap beside a round glowing tabletop grill", loud: true },
  { id: "hot-pot", name: "Hot pot", note: "One pot, many opinions", emoji: "🍲", group: "eat", slot: "meal", minutes: 90, parts: LATE, setting: "in", cost: 2, energy: 1, find: google("hot pot restaurant"), art: "a mushroom and a dumpling floating in a round pot split into a red half and a cream half" },
  { id: "dumplings", name: "Dumplings", note: "Burn your tongues together", emoji: "🥟", group: "eat", slot: "meal", minutes: 60, parts: NOT_EARLY, setting: "in", cost: 1, energy: 1, find: google("dumpling restaurant"), art: "two plump dumplings sitting in an open bamboo steamer with steam curling up" },
  { id: "burgers", name: "Burgers and fries", note: "One basket of fries, four hands", emoji: "🍔", group: "eat", slot: "meal", minutes: 60, parts: NOT_EARLY, setting: "in", cost: 1, energy: 1, find: google("burger restaurant"), art: "two small burgers sharing one red basket of fries" },
  { id: "diner", name: "Diner booth", note: "Pancakes at the wrong time of day", emoji: "🥞", group: "eat", slot: "meal", minutes: 60, parts: ANY, setting: "in", cost: 1, energy: 1, find: google("classic diner"), art: "a stack of pancakes with butter on top and a round mug of coffee on a chequered counter" },
  { id: "brunch", name: "Brunch", note: "Eggs first, plans later", emoji: "🍳", group: "eat", slot: "meal", minutes: 75, parts: DAY, setting: "in", cost: 2, energy: 1, find: google("brunch restaurant"), art: "a fried egg and a slice of toast on one plate with a glass of orange juice" },
  { id: "dim-sum", name: "Dim sum", note: "Point at the carts, hope for the best", emoji: "🥠", group: "eat", slot: "meal", minutes: 75, parts: DAY, setting: "in", cost: 1, energy: 1, find: google("dim sum restaurant"), art: "two steamed buns, one pink and one white, peeking out of a bamboo basket on a small silver cart" },
  { id: "pasta", name: "Pasta night", note: "Soft lighting, loud slurping", emoji: "🍝", group: "eat", slot: "meal", minutes: 90, parts: LATE, setting: "in", cost: 2, energy: 1, find: google("italian restaurant"), art: "two forks twirling the same long strand of spaghetti over one plate with a small candle" },
  { id: "small-plates", name: "Small plates", note: "Order six things, share all six", emoji: "🍢", group: "eat", slot: "meal", minutes: 90, parts: LATE, setting: "in", cost: 2, energy: 1, find: google("tapas restaurant"), art: "a green olive and a cube of cheese on toothpicks standing on a wooden board of tiny dishes" },
  { id: "curry", name: "Curry house", note: "Tear the naan down the middle", emoji: "🍛", group: "eat", slot: "meal", minutes: 75, parts: NOT_EARLY, setting: "in", cost: 1, energy: 1, find: google("indian restaurant"), art: "two small copper bowls of curry, one orange and one green, with a big piece of naan behind them" },
  { id: "ethiopian", name: "Ethiopian food", note: "One big plate, no forks", emoji: "🫓", group: "eat", slot: "meal", minutes: 75, parts: NOT_EARLY, setting: "in", cost: 1, energy: 1, find: google("ethiopian restaurant"), art: "two rolls of flatbread sitting on one big round platter of colourful stews" },
  { id: "food-hall", name: "Food hall", note: "Split up, meet back with snacks", emoji: "🍱", group: "eat", slot: "meal", minutes: 75, parts: NOT_LATE, setting: "in", cost: 1, energy: 2, find: google("food hall"), art: "a hot dog and a steamed bao bun standing in front of three tiny striped food stalls" },
  { id: "night-market", name: "Night market", note: "Eat your way down one street", emoji: "🏮", group: "eat", slot: "meal", minutes: 90, parts: LATE, setting: "out", cost: 1, energy: 2, find: google("night market"), art: "two grilled skewers standing in front of a small stall with glowing red lanterns", loud: true },
  { id: "picnic", name: "Park picnic", note: "Blanket, snacks, nowhere to be", emoji: "🧺", group: "eat", slot: "meal", minutes: 90, parts: NOT_LATE, setting: "out", light: "day", cost: 1, energy: 1, find: PARK, art: "a sandwich and a big strawberry sitting on a gingham blanket next to a wicker basket" },
  { id: "fancy-dinner", name: "Fancy dinner", note: "Book it, iron something", emoji: "🍽️", group: "eat", slot: "meal", minutes: 120, parts: LATE, setting: "in", cost: 3, energy: 1, find: google("fine dining restaurant"), art: "two shiny silver dinner domes on a white tablecloth with one candle and a red rose" },

  // Sweets and sips
  { id: "coffee", name: "Coffee", note: "The classic for a reason", emoji: "☕", group: "sips", slot: "treat", minutes: 45, parts: DAY, setting: "in", cost: 1, energy: 1, find: google("coffee shop"), art: "two takeaway coffee cups standing side by side, one pink and one mint, with steam curling up" },
  { id: "tea", name: "Tea stop", note: "Warm cup, soft talking", emoji: "🫖", group: "sips", slot: "treat", minutes: 45, parts: NOT_LATE, setting: "in", cost: 1, energy: 1, find: google("tea room"), art: "two round teacups sitting beside a pink teapot" },
  { id: "boba", name: "Boba", note: "Trade sips, defend your order", emoji: "🧋", group: "sips", slot: "treat", minutes: 30, parts: NOT_EARLY, setting: "in", cost: 1, energy: 1, find: google("boba tea shop"), art: "two boba teas with wide straws, one milk tea and one strawberry" },
  { id: "matcha", name: "Matcha", note: "Green and a little smug", emoji: "🍵", group: "sips", slot: "treat", minutes: 40, parts: DAY, setting: "in", cost: 1, energy: 1, find: google("matcha cafe"), art: "two glasses of iced matcha latte with green and white layers and a small bamboo whisk" },
  { id: "ice-cream", name: "Ice cream", note: "Race the drip", emoji: "🍦", group: "sips", slot: "treat", minutes: 30, parts: NOT_EARLY, setting: "out", cost: 1, energy: 1, find: google("ice cream shop"), art: "two ice cream cones, one strawberry and one mint" },
  { id: "donuts", name: "Donuts", note: "Half of each, that's the rule", emoji: "🍩", group: "sips", slot: "treat", minutes: 30, parts: ANY, setting: "in", cost: 1, energy: 1, find: google("donut shop"), art: "two frosted donuts with sprinkles, one pink and one chocolate" },
  { id: "bakery", name: "Bakery run", note: "Point at the flaky ones", emoji: "🥐", group: "sips", slot: "treat", minutes: 30, parts: MORNING, setting: "in", cost: 1, energy: 1, find: google("bakery"), art: "a croissant and a small round loaf peeking out of one paper bag" },
  { id: "hot-chocolate", name: "Hot chocolate", note: "Extra marshmallows, obviously", emoji: "🍫", group: "sips", slot: "treat", minutes: 30, parts: NOT_EARLY, setting: "in", cost: 1, energy: 1, find: google("hot chocolate cafe"), art: "two big mugs of hot chocolate, one pink and one cream, topped with marshmallows" },
  { id: "dessert", name: "Dessert for dinner", note: "Nobody can stop you", emoji: "🍰", group: "sips", slot: "treat", minutes: 45, parts: LATE, setting: "in", cost: 1, energy: 1, find: google("dessert bar"), art: "a slice of strawberry cake and a small caramel pudding on one cake stand" },
  { id: "chocolate-tasting", name: "Chocolate tasting", note: "Very serious research", emoji: "🍬", group: "sips", slot: "treat", minutes: 45, parts: MIDDAY, setting: "in", cost: 2, energy: 1, find: google("chocolate shop"), art: "two round chocolates, one dark and one white, sitting in an open gold box" },
  { id: "wine-tasting", name: "Wine tasting", note: "Say oaky with confidence", emoji: "🍷", group: "sips", slot: "main", minutes: 75, parts: MIDDAY, setting: "in", cost: 2, energy: 1, find: google("wine tasting room"), art: "a glass of red wine and a glass of white wine with a bunch of purple grapes", drinks: true },
  { id: "drinks", name: "Drinks", note: "Something sparkly or cozy", emoji: "🍹", group: "sips", slot: "treat", minutes: 75, parts: LATE, setting: "in", cost: 2, energy: 1, find: google("cocktail bar"), art: "two cocktails, one pink and one yellow, with tiny paper umbrellas", drinks: true },
  { id: "rooftop", name: "Rooftop bar", note: "The skyline does the work", emoji: "🌃", group: "sips", slot: "treat", minutes: 75, parts: LATE, setting: "out", cost: 2, energy: 1, find: google("rooftop bar"), art: "two tall glasses on a small rooftop table with string lights and a tiny city skyline", drinks: true },
  { id: "brewery", name: "Brewery", note: "Two flights, one favorite", emoji: "🍺", group: "sips", slot: "treat", minutes: 75, parts: NOT_EARLY, setting: "in", cost: 1, energy: 1, find: google("brewery taproom"), art: "two foamy beer mugs with a small green hop flower", drinks: true, loud: true },
  { id: "speakeasy", name: "Speakeasy", note: "Find the door first", emoji: "🥃", group: "sips", slot: "treat", minutes: 75, parts: NIGHT, setting: "in", cost: 3, energy: 1, find: google("speakeasy bar"), art: "a short whisky glass and a martini glass peeking out from behind a secret bookshelf door", drinks: true },
  { id: "mocktails", name: "Mocktails", note: "All of the umbrella, none of the headache", emoji: "🍸", group: "sips", slot: "treat", minutes: 60, parts: LATE, setting: "in", cost: 1, energy: 1, find: google("mocktail bar"), art: "two tall colourful drinks, one orange and one lilac, with fruit slices and striped straws" },

  // Play
  { id: "mini-golf", name: "Mini golf", note: "Loser buys ice cream", emoji: "⛳", group: "play", slot: "main", minutes: 90, parts: ANY, setting: "out", cost: 1, energy: 2, find: google("mini golf course"), art: "two golf balls, one white and one yellow, on a small round green beside a little pink windmill and a flag" },
  { id: "arcade", name: "Arcade", note: "Tiny competition, no mercy", emoji: "🕹️", group: "play", slot: "main", minutes: 90, parts: NOT_EARLY, setting: "in", cost: 1, energy: 2, find: google("arcade"), art: "two chunky arcade machines, one purple and one pink, standing side by side with glowing blank screens", loud: true },
  { id: "bowling", name: "Bowling", note: "Rented shoes, real rivalry", emoji: "🎳", group: "play", slot: "main", minutes: 90, parts: NOT_EARLY, setting: "in", cost: 1, energy: 2, find: google("bowling alley"), art: "two bowling pins standing side by side with one shiny purple bowling ball in front", loud: true },
  { id: "board-games", name: "Board games", note: "Cute rivalry, controlled chaos", emoji: "🎲", group: "play", slot: "main", minutes: 90, parts: NOT_EARLY, setting: "in", cost: 1, energy: 1, find: google("board game cafe"), art: "a red die and a yellow game pawn standing on a small colourful game board" },
  { id: "pool", name: "Shoot pool", note: "Call your shot, miss it anyway", emoji: "🎱", group: "play", slot: "main", minutes: 75, parts: LATE, setting: "in", cost: 1, energy: 2, find: google("pool hall"), art: "a white ball and a yellow ball on a small green pool table with two crossed cues" },
  { id: "ping-pong", name: "Ping pong", note: "First to eleven, again", emoji: "🏓", group: "play", slot: "main", minutes: 60, parts: NOT_EARLY, setting: "in", cost: 1, energy: 3, find: google("ping pong"), art: "two ping pong paddles, one pink and one mint, with one small white ball" },
  { id: "karaoke", name: "Karaoke", note: "Pick each other's song", emoji: "🎤", group: "play", slot: "main", minutes: 90, parts: LATE, setting: "in", cost: 2, energy: 2, find: google("karaoke bar"), art: "two microphones, one pink and one gold, singing with music notes around them", loud: true },
  { id: "trivia", name: "Trivia night", note: "Learn what useless things they know", emoji: "💡", group: "play", slot: "main", minutes: 120, parts: EVENING, setting: "in", cost: 1, energy: 1, find: google("trivia night"), art: "two light bulbs, one glowing yellow and one glowing pink, beside a small gold trophy", loud: true },
  { id: "escape-room", name: "Escape room", note: "See how you both handle a locked door", emoji: "🗝️", group: "play", slot: "main", minutes: 75, parts: NOT_EARLY, setting: "in", cost: 2, energy: 2, find: google("escape room"), art: "an old brass key and a chunky gold padlock" },
  { id: "go-karts", name: "Go-karts", note: "Drive like you mean it", emoji: "🏎️", group: "play", slot: "main", minutes: 60, parts: NOT_EARLY, setting: "in", cost: 2, energy: 2, find: google("go kart racing"), art: "two tiny go-karts, one pink and one mint, side by side at a chequered line", loud: true },
  { id: "trampolines", name: "Trampoline park", note: "Grip socks are the dress code", emoji: "🧦", group: "play", slot: "main", minutes: 60, parts: NOT_LATE, setting: "in", cost: 2, energy: 3, find: google("trampoline park"), art: "two stripy socks, one pink and one yellow, bouncing above a round trampoline", loud: true },
  { id: "claw-machines", name: "Claw machines", note: "Win them something ugly", emoji: "🧸", group: "play", slot: "extra", minutes: 45, parts: NOT_EARLY, setting: "in", cost: 1, energy: 1, find: google("claw machine arcade"), art: "two plush toys, a bear and a bunny, squeezed inside a pink claw machine" },
  { id: "roller-skating", name: "Roller skating", note: "Hold hands or fall down", emoji: "🛼", group: "play", slot: "main", minutes: 90, parts: NOT_EARLY, setting: "in", cost: 1, energy: 3, find: google("roller skating rink"), art: "two retro roller skates, one pink and one yellow", loud: true },
  { id: "ice-skating", name: "Ice skating", note: "Wobble with confidence", emoji: "⛸️", group: "play", slot: "main", minutes: 75, parts: NOT_EARLY, setting: "in", cost: 1, energy: 3, find: google("ice skating rink"), art: "two white ice skates, one with pink laces and one with mint laces, on a small patch of ice" },
  { id: "tennis", name: "Tennis", note: "Love means zero", emoji: "🎾", group: "play", slot: "main", minutes: 60, parts: NOT_LATE, setting: "out", light: "day", cost: 0, energy: 3, find: google("public tennis courts"), art: "two tennis balls leaning on one tennis racket" },
  { id: "pickleball", name: "Pickleball", note: "Everyone's doing it, so find out why", emoji: "🥒", group: "play", slot: "main", minutes: 60, parts: NOT_LATE, setting: "out", light: "day", cost: 0, energy: 3, find: google("pickleball courts"), art: "two pickleball paddles, one purple and one mint, with one yellow ball full of holes" },
  { id: "hoops", name: "Shoot hoops", note: "Winner picks dinner", emoji: "🏀", group: "play", slot: "extra", minutes: 45, parts: NOT_LATE, setting: "out", light: "day", cost: 0, energy: 3, find: google("outdoor basketball court"), art: "a basketball and a small hoop with a white net" },
  { id: "climbing", name: "Climbing gym", note: "Cheer from below", emoji: "🧗", group: "play", slot: "main", minutes: 90, parts: ANY, setting: "in", cost: 2, energy: 3, find: google("climbing gym"), art: "two colourful climbing holds, one pink and one yellow, on a small wall with a looped rope" },
  { id: "archery", name: "Archery", note: "Cupid practice", emoji: "🏹", group: "play", slot: "main", minutes: 60, parts: DAY, setting: "out", light: "day", cost: 2, energy: 2, find: google("archery range"), art: "two arrows with pink feathers stuck side by side in the middle of a round target" },
  { id: "ferris-wheel", name: "Ferris wheel", note: "Stuck at the top, hopefully", emoji: "🎡", group: "play", slot: "extra", minutes: 45, parts: NOT_EARLY, setting: "out", cost: 1, energy: 1, find: google("ferris wheel"), art: "two round gondolas, one pink and one yellow, at the top of a small pastel ferris wheel" },
  { id: "theme-park", name: "Theme park", note: "Scream, then eat something fried", emoji: "🎢", group: "play", slot: "main", minutes: 300, parts: DAY, setting: "out", cost: 3, energy: 3, find: google("theme park"), art: "two roller coaster cars, one pink and one mint, at the top of a small loop of track", loud: true },

  // Make
  { id: "pottery", name: "Pottery class", note: "Yes, like the movie", emoji: "🏺", group: "make", slot: "main", minutes: 120, parts: NOT_LATE, setting: "in", cost: 2, energy: 2, find: google("pottery class"), art: "two lopsided clay mugs, one pink and one mint, on a spinning pottery wheel" },
  { id: "paint-and-sip", name: "Paint and sip", note: "Same picture, two disasters", emoji: "🎨", group: "make", slot: "main", minutes: 120, parts: LATE, setting: "in", cost: 2, energy: 1, find: google("paint and sip studio"), art: "a paintbrush and a glass of pink lemonade beside a small canvas with a painted flower" },
  { id: "candle-making", name: "Candle making", note: "Argue about smells", emoji: "🕯️", group: "make", slot: "main", minutes: 75, parts: MIDDAY, setting: "in", cost: 2, energy: 1, find: google("candle making workshop"), art: "two lit candles in little glass jars, one pink and one yellow" },
  { id: "rings", name: "Make rings", note: "Something small for each other", emoji: "💍", group: "make", slot: "main", minutes: 120, parts: MIDDAY, setting: "in", cost: 3, energy: 1, find: google("ring making class"), art: "two simple gold rings sitting on a small purple velvet cushion" },
  { id: "flowers", name: "Flower arranging", note: "Say it with stems", emoji: "💐", group: "make", slot: "main", minutes: 75, parts: NOT_LATE, setting: "in", cost: 2, energy: 1, find: google("flower arranging class"), art: "a pink tulip and a yellow daisy together in one small vase" },
  { id: "terrarium", name: "Terrarium making", note: "A tiny world you both water", emoji: "🌱", group: "make", slot: "main", minutes: 75, parts: NOT_LATE, setting: "in", cost: 2, energy: 1, find: google("terrarium workshop"), art: "two tiny red mushrooms living in a glass jar with moss and a small fern" },
  { id: "dance-class", name: "Dance class", note: "Step on each other's feet, legally", emoji: "💃", group: "make", slot: "main", minutes: 75, parts: LATE, setting: "in", cost: 1, energy: 3, find: google("salsa dance class"), art: "a red high heel and a black lace-up shoe dancing with swirl marks around them", loud: true },
  { id: "cooking-class", name: "Cooking class", note: "Someone else does the dishes", emoji: "👩‍🍳", group: "make", slot: "main", minutes: 150, parts: MIDDAY, setting: "in", cost: 3, energy: 2, find: google("couples cooking class"), art: "a whisk and a rolling pin, both wearing tiny white chef hats" },
  { id: "photo-booth", name: "Photo booth", note: "Proof that you were cute", emoji: "📸", group: "make", slot: "extra", minutes: 30, parts: NOT_EARLY, setting: "in", cost: 1, energy: 1, find: google("photo booth"), art: "a small round camera and a curly strip of photos in front of a little booth with a striped curtain" },
  { id: "film-camera", name: "Film camera walk", note: "One roll, no deleting", emoji: "🎞️", group: "make", slot: "extra", minutes: 60, parts: NOT_LATE, setting: "out", light: "day", cost: 1, energy: 2, find: ANYWHERE, art: "an old silver film camera and a small yellow film canister" },

  // Wander
  { id: "bookstore", name: "Bookstore", note: "Pick each other a book", emoji: "📚", group: "wander", slot: "extra", minutes: 60, parts: NOT_LATE, setting: "in", cost: 1, energy: 1, find: google("bookstore"), art: "two books, one pink and one mint, leaning together with ribbon bookmarks" },
  { id: "museum", name: "Museum", note: "Quiet wandering, whispered opinions", emoji: "🏛️", group: "wander", slot: "main", minutes: 120, parts: DAY, setting: "in", cost: 1, energy: 2, find: google("museum"), art: "two ancient clay vases, one pink and one mint, standing on a small stone step between two columns" },
  { id: "gallery", name: "Gallery stroll", note: "Nod like you get it", emoji: "🖼️", group: "wander", slot: "main", minutes: 75, parts: NOT_LATE, setting: "in", cost: 0, energy: 2, find: google("art gallery"), art: "two framed colourful abstract paintings hanging side by side on a small piece of wall" },
  { id: "thrift", name: "Thrift browse", note: "Dress each other for ten dollars", emoji: "🧥", group: "wander", slot: "extra", minutes: 60, parts: DAY, setting: "in", cost: 1, energy: 2, find: google("thrift store"), art: "two loud patterned jackets, one pink and one yellow, on one small clothes rack" },
  { id: "records", name: "Record store", note: "Swap an album", emoji: "🎧", group: "wander", slot: "extra", minutes: 45, parts: MIDDAY, setting: "in", cost: 1, energy: 1, find: google("record store"), art: "two vinyl records peeking out of colourful paper sleeves" },
  { id: "plants", name: "Plant shop", note: "Adopt something low effort", emoji: "🪴", group: "wander", slot: "extra", minutes: 45, parts: DAY, setting: "in", cost: 1, energy: 1, find: google("plant nursery"), art: "two potted plants, a round cactus and a leafy monstera" },
  { id: "flea-market", name: "Flea market", note: "Haggle badly", emoji: "🛍️", group: "wander", slot: "main", minutes: 90, parts: DAY, setting: "out", light: "day", cost: 1, energy: 2, find: google("flea market"), art: "an old table lamp and a round teapot on a small market table with a striped cloth" },
  { id: "farmers-market", name: "Farmers market", note: "Buy one weird vegetable", emoji: "🥕", group: "wander", slot: "extra", minutes: 60, parts: MORNING, setting: "out", light: "day", cost: 1, energy: 2, find: google("farmers market"), art: "a carrot and a tomato peeking out of one canvas tote bag with sunflowers" },
  { id: "aquarium", name: "Aquarium", note: "Blue light, slow fish", emoji: "🐠", group: "wander", slot: "main", minutes: 120, parts: DAY, setting: "in", cost: 2, energy: 2, find: google("aquarium"), art: "two round fish, one orange and one blue, nose to nose in a bubble of water with pink coral" },
  { id: "zoo", name: "Zoo", note: "Find each other's spirit animal", emoji: "🦩", group: "wander", slot: "main", minutes: 150, parts: DAY, setting: "out", light: "day", cost: 2, energy: 2, find: google("zoo"), art: "two pink flamingos with their necks curved toward each other in shallow water" },
  { id: "garden", name: "Botanical garden", note: "Read the plant names out loud", emoji: "🌷", group: "wander", slot: "main", minutes: 90, parts: DAY, setting: "out", light: "day", cost: 1, energy: 2, find: google("botanical garden"), art: "a pink rose and a yellow sunflower inside a tiny glass greenhouse" },
  { id: "planetarium", name: "Planetarium", note: "Lean back, look up", emoji: "🪐", group: "wander", slot: "main", minutes: 75, parts: MIDDAY, setting: "in", cost: 1, energy: 1, find: google("planetarium"), art: "two little planets, one pink with rings and one blue, under a small dome with stars" },
  { id: "street-art", name: "Street art walk", note: "Take the photo, skip the caption", emoji: "🎨", group: "wander", slot: "extra", minutes: 60, parts: DAY, setting: "out", light: "day", cost: 0, energy: 2, find: google("street art murals"), art: "two spray paint cans, one pink and one mint, in front of a small brick wall with a painted rainbow" },
  { id: "library", name: "Library date", note: "Whisper only", emoji: "📖", group: "wander", slot: "extra", minutes: 45, parts: DAY, setting: "in", cost: 0, energy: 1, find: google("public library"), art: "an open book and a small green reading lamp" },
  { id: "new-neighborhood", name: "A new neighborhood", note: "Somewhere neither of you knows", emoji: "🗺️", group: "wander", slot: "extra", minutes: 60, parts: NOT_LATE, setting: "out", light: "day", cost: 0, energy: 2, find: ANYWHERE, art: "two map pins, one pink and one yellow, standing on a folded map joined by a dotted path" },
  { id: "open-houses", name: "Open house tour", note: "Pretend you're buying", emoji: "🏡", group: "wander", slot: "extra", minutes: 60, parts: AFTERNOON, setting: "in", light: "day", cost: 0, energy: 2, find: ANYWHERE, art: "two tiny houses, one pink and one yellow, side by side with a little front garden" },
  { id: "shelter-dogs", name: "Meet shelter dogs", note: "Warning: you may leave with one", emoji: "🐶", group: "wander", slot: "extra", minutes: 45, parts: AFTERNOON, setting: "in", cost: 0, energy: 1, find: google("animal shelter"), art: "two puppies peeking out of one cardboard box" },
  { id: "cat-cafe", name: "Cat cafe", note: "Be ignored by cats", emoji: "🐱", group: "wander", slot: "main", minutes: 60, parts: MIDDAY, setting: "in", cost: 2, energy: 1, find: google("cat cafe"), art: "two cats, one cream and one grey, curled around one big coffee cup" },

  // Outside
  { id: "sunset", name: "Sunset view", note: "Show up ten minutes early", emoji: "🌅", group: "outside", slot: "extra", minutes: 45, parts: EVENING, setting: "out", light: "sunset", cost: 0, energy: 1, find: VIEW, art: "a round orange sun and a small fluffy pink cloud touching the top of a green hill" },
  { id: "stargazing", name: "Stargazing", note: "Make up the constellations", emoji: "🌌", group: "outside", slot: "extra", minutes: 60, parts: NIGHT, setting: "out", light: "dark", cost: 0, energy: 1, find: { by: "map", kind: "stargazing" }, art: "two smiling stars, one yellow and one pink, sitting on a small hill next to a purple telescope under a crescent moon" },
  { id: "scenic-drive", name: "Scenic drive", note: "Playlist required", emoji: "🚗", group: "outside", slot: "extra", minutes: 60, parts: NOT_EARLY, setting: "out", light: "day", cost: 0, energy: 1, find: { by: "map", kind: "scenic_drive" }, art: "a little pink convertible car and a tall palm tree on a curve of road" },
  { id: "hike", name: "Hike", note: "Earn the view, then lunch", emoji: "🥾", group: "outside", slot: "main", minutes: 120, parts: DAY, setting: "out", light: "day", cost: 0, energy: 3, find: google("hiking trail"), art: "two hiking boots, one pink and one mint, standing on a small rock in front of a little snowy mountain" },
  { id: "beach", name: "Beach day", note: "Sand gets everywhere, accept it", emoji: "🏖️", group: "outside", slot: "main", minutes: 150, parts: DAY, setting: "out", light: "day", cost: 0, energy: 2, find: google("beach"), art: "two flip flops, one pink and one yellow, on the sand under one striped umbrella" },
  { id: "bonfire", name: "Beach bonfire", note: "Smell like smoke for days", emoji: "🔥", group: "outside", slot: "main", minutes: 90, parts: LATE, setting: "out", light: "dark", cost: 1, energy: 1, find: google("beach fire pits"), art: "two marshmallows on sticks toasting beside a small campfire" },
  { id: "bike-ride", name: "Bike ride", note: "Ring the bell a lot", emoji: "🚲", group: "outside", slot: "main", minutes: 75, parts: NOT_LATE, setting: "out", light: "day", cost: 1, energy: 3, find: google("bike rental"), art: "two bicycles, one pink and one mint, with flower baskets" },
  { id: "kayaking", name: "Kayaking", note: "Same boat, different opinions", emoji: "🛶", group: "outside", slot: "main", minutes: 90, parts: DAY, setting: "out", light: "day", cost: 2, energy: 3, find: google("kayak rental"), art: "two little kayaks, one yellow and one pink, on a small blue wave" },
  { id: "swan-boats", name: "Swan boats", note: "Pedal in circles", emoji: "🦢", group: "outside", slot: "main", minutes: 60, parts: NOT_LATE, setting: "out", light: "day", cost: 1, energy: 2, find: google("swan pedal boats"), art: "two white swans on a small blue pond, one wearing a tiny sailor hat" },
  { id: "horses", name: "Horseback riding", note: "Your horse knows the way", emoji: "🐴", group: "outside", slot: "main", minutes: 90, parts: DAY, setting: "out", light: "day", cost: 3, energy: 2, find: google("horseback riding"), art: "two ponies, one cream and one brown, standing cheek to cheek" },
  { id: "surf", name: "Surf lesson", note: "Swallow some ocean", emoji: "🏄", group: "outside", slot: "main", minutes: 120, parts: DAY, setting: "out", light: "day", cost: 3, energy: 3, find: google("surf lessons"), art: "two surfboards, one pink and one mint, standing in the sand beside a small wave" },
  { id: "pool-day", name: "Pool day", note: "Cannonballs scored out of ten", emoji: "🏊", group: "outside", slot: "main", minutes: 120, parts: AFTERNOON, setting: "out", light: "day", cost: 1, energy: 2, find: google("public swimming pool"), season: ["spring", "summer"], art: "two pool floats, a pink flamingo and a frosted donut, on blue water" },
  { id: "waterfall", name: "Waterfall", note: "Loud, pretty, slightly damp", emoji: "💦", group: "outside", slot: "main", minutes: 120, parts: DAY, setting: "out", light: "day", cost: 0, energy: 3, find: google("waterfall trail"), art: "two green frogs sitting on a rock under a small waterfall" },
  { id: "sunrise", name: "Sunrise", note: "Coffee is not optional", emoji: "🌄", group: "outside", slot: "extra", minutes: 60, parts: MORNING, setting: "out", light: "sunrise", cost: 0, energy: 1, find: VIEW, art: "a pink sun rising out of a blue sea next to a round red thermos" },
  { id: "walk-a-dog", name: "Walk a dog", note: "Borrow one if you must", emoji: "🐕", group: "outside", slot: "extra", minutes: 45, parts: NOT_LATE, setting: "out", light: "day", cost: 0, energy: 2, find: google("dog park"), art: "two dogs, one small and brown and one tall and spotted, sharing one leash" },
  { id: "kites", name: "Fly a kite", note: "Run, trip, try again", emoji: "🪁", group: "outside", slot: "extra", minutes: 60, parts: DAY, setting: "out", light: "day", cost: 1, energy: 2, find: PARK, art: "two kites, one pink and one yellow, with their ribbon tails tangled together" },
  { id: "tide-pools", name: "Tide pools", note: "Look, don't poke", emoji: "🦀", group: "outside", slot: "extra", minutes: 60, parts: DAY, setting: "out", light: "day", cost: 0, energy: 2, find: google("tide pools"), art: "an orange starfish and a small red crab in a round rock pool" },
  { id: "cloud-watching", name: "Cloud watching", note: "That one is definitely a duck", emoji: "☁️", group: "outside", slot: "extra", minutes: 45, parts: AFTERNOON, setting: "out", light: "day", cost: 0, energy: 1, find: PARK, art: "two fluffy white clouds, one round and one shaped like a duck, above a strip of green grass" },
  { id: "whales", name: "Whale watching", note: "Everyone gasps at once", emoji: "🐋", group: "outside", slot: "main", minutes: 180, parts: DAY, setting: "out", light: "day", cost: 3, energy: 1, find: google("whale watching tour"), art: "two blue whales, one big and one small, spouting water" },
  { id: "balloon", name: "Hot air balloon", note: "Worth the alarm clock", emoji: "🎈", group: "outside", slot: "main", minutes: 180, parts: MORNING, setting: "out", light: "sunrise", cost: 3, energy: 1, find: google("hot air balloon ride"), art: "two hot air balloons, one with pink stripes and one with yellow stripes, floating above a cloud" },
  { id: "berry-picking", name: "Berry picking", note: "One for the basket, two for you", emoji: "🍓", group: "outside", slot: "main", minutes: 75, parts: DAY, setting: "out", light: "day", cost: 1, energy: 2, find: google("strawberry picking farm"), season: ["spring", "summer"], art: "two big strawberries in front of a small woven basket" },

  // Shows
  { id: "movie", name: "Movie", note: "Share the popcorn, guard the armrest", emoji: "🍿", group: "shows", slot: "main", minutes: 135, parts: NOT_EARLY, setting: "in", cost: 1, energy: 1, find: google("movie theater"), art: "a striped tub of popcorn and a tall soda cup with a straw" },
  { id: "live-music", name: "Live music", note: "Stand close, sway badly", emoji: "🎵", group: "shows", slot: "main", minutes: 120, parts: LATE, setting: "in", cost: 2, energy: 2, find: google("live music venue"), art: "a pink electric guitar and a round drum on a small stage under two spotlights", loud: true },
  { id: "comedy", name: "Comedy show", note: "Second row, not the first", emoji: "😂", group: "shows", slot: "main", minutes: 100, parts: LATE, setting: "in", cost: 2, energy: 1, find: google("comedy club"), art: "a silver microphone and a wooden stool in front of a small red brick wall", loud: true },
  { id: "theater", name: "See a play", note: "Argue about the ending", emoji: "🎭", group: "shows", slot: "main", minutes: 150, parts: LATE, setting: "in", cost: 3, energy: 1, find: google("theater"), art: "two smiling theatre masks, one gold and one pink, in front of a red curtain" },
  { id: "jazz", name: "Jazz night", note: "Nod on the wrong beat", emoji: "🎷", group: "shows", slot: "main", minutes: 100, parts: LATE, setting: "in", cost: 2, energy: 1, find: google("jazz club"), art: "a golden saxophone and a brown double bass" },
  { id: "outdoor-movie", name: "Outdoor movie", note: "Bring the big blanket", emoji: "🎬", group: "shows", slot: "main", minutes: 150, parts: LATE, setting: "out", light: "dark", cost: 1, energy: 1, find: google("outdoor movie screening"), season: ["spring", "summer", "fall"], art: "two bean bags, one pink and one mint, in front of a small glowing outdoor movie screen" },
  { id: "drive-in", name: "Drive-in movie", note: "Your car, your snacks", emoji: "🚙", group: "shows", slot: "main", minutes: 150, parts: NIGHT, setting: "out", light: "dark", cost: 1, energy: 1, find: google("drive-in theater"), art: "two small vintage cars, one pink and one mint, parked in front of a big glowing screen" },
  { id: "ball-game", name: "Ball game", note: "Learn the rules from a stranger", emoji: "⚾", group: "shows", slot: "main", minutes: 180, parts: MIDDAY, setting: "out", cost: 2, energy: 1, find: google("baseball stadium"), season: ["spring", "summer", "fall"], art: "a white baseball and a hot dog with a small pink pennant flag", loud: true },
  { id: "magic-show", name: "Magic show", note: "Figure out nothing", emoji: "🎩", group: "shows", slot: "main", minutes: 90, parts: LATE, setting: "in", cost: 2, energy: 1, find: google("magic show"), art: "a white rabbit and a black top hat with a magic wand and stars" },
  { id: "drag-show", name: "Drag show", note: "Bring cash, bring cheers", emoji: "👠", group: "shows", slot: "main", minutes: 120, parts: LATE, setting: "in", cost: 2, energy: 1, find: google("drag show"), art: "a sparkling red high heel and a big golden curly wig on a stand", loud: true },
  { id: "go-dancing", name: "Go dancing", note: "Nobody is watching", emoji: "🪩", group: "shows", slot: "main", minutes: 120, parts: NIGHT, setting: "in", cost: 1, energy: 3, find: google("dance club"), art: "two disco balls, one pink and one silver, with little beams of light", loud: true },

  // Stay in
  { id: "cook", name: "Cook together", note: "One chops, one tastes", emoji: "🍳", group: "home", slot: "meal", minutes: 90, parts: MIDDAY, setting: "in", cost: 1, energy: 2, find: HOME, art: "a red cooking pot with steam and a wooden spoon" },
  { id: "bake", name: "Bake something", note: "Eat the dough, skip the oven", emoji: "🍪", group: "home", slot: "main", minutes: 90, parts: MIDDAY, setting: "in", cost: 1, energy: 2, find: HOME, art: "two round chocolate chip cookies on a baking tray beside a mixing bowl" },
  { id: "movie-in", name: "Movie night in", note: "One veto each", emoji: "🛋️", group: "home", slot: "main", minutes: 120, parts: LATE, setting: "in", cost: 0, energy: 1, find: HOME, art: "two bunny slippers in front of a small couch with a bowl of popcorn" },
  { id: "game-night", name: "Video games in", note: "Couch co-op only", emoji: "🎮", group: "home", slot: "main", minutes: 90, parts: NOT_EARLY, setting: "in", cost: 0, energy: 1, find: HOME, art: "two game controllers, one pink and one mint, with their cords tangled together" },
  { id: "puzzle", name: "A big puzzle", note: "Edges first, obviously", emoji: "🧩", group: "home", slot: "main", minutes: 90, parts: NOT_EARLY, setting: "in", cost: 1, energy: 1, find: HOME, art: "two puzzle pieces, one pink and one yellow, fitting together" },
  { id: "blanket-fort", name: "Blanket fort", note: "Structural integrity: low", emoji: "⛺", group: "home", slot: "main", minutes: 90, parts: LATE, setting: "in", cost: 0, energy: 2, find: HOME, art: "two pillows, one pink and one mint, inside a blanket fort with string lights" },
  { id: "portraits", name: "Paint each other", note: "Be kind. Or don't.", emoji: "🖌️", group: "home", slot: "main", minutes: 60, parts: NOT_EARLY, setting: "in", cost: 1, energy: 1, find: HOME, art: "two small canvases on wooden easels turned toward each other" },
  { id: "read-together", name: "Read together", note: "Quiet, but the good kind", emoji: "🛋️", group: "home", slot: "extra", minutes: 60, parts: ANY, setting: "in", cost: 0, energy: 1, find: HOME, art: "a cozy pink armchair and a tall floor lamp with an open book on the seat" },
  { id: "playlist-swap", name: "Swap playlists", note: "Explain yourself, song by song", emoji: "📼", group: "home", slot: "extra", minutes: 45, parts: ANY, setting: "in", cost: 0, energy: 1, find: ANYWHERE, art: "two cassette tapes, one pink and one yellow, joined by a loop of brown tape" },
  { id: "spa-night", name: "Spa night in", note: "Face masks, no photos", emoji: "🧖", group: "home", slot: "extra", minutes: 60, parts: LATE, setting: "in", cost: 1, energy: 1, find: HOME, art: "a rolled white towel and a small lit candle with two cucumber slices" },
  { id: "letters", name: "Write each other letters", note: "Open them in a year", emoji: "💌", group: "home", slot: "extra", minutes: 45, parts: ANY, setting: "in", cost: 0, energy: 1, find: ANYWHERE, art: "two envelopes, one pink and one cream, with red wax seals and a fountain pen" },
  { id: "indoor-picnic", name: "Living room picnic", note: "Rain can't touch you", emoji: "🍕", group: "home", slot: "meal", minutes: 60, parts: MIDDAY, setting: "in", cost: 1, energy: 1, find: HOME, art: "an open pizza box and a pitcher of lemonade on a gingham rug with fairy lights" },
  { id: "questions", name: "36 questions", note: "The famous ones. Good luck.", emoji: "💬", group: "home", slot: "extra", minutes: 60, parts: ANY, setting: "in", cost: 0, energy: 1, find: ANYWHERE, art: "two round speech bubbles, one pink and one yellow, sitting on a deck of cards" },

  // Feel good
  { id: "yoga", name: "Yoga class", note: "Breathe, wobble, laugh", emoji: "🧘", group: "good", slot: "main", minutes: 60, parts: DAY, setting: "in", cost: 1, energy: 2, find: google("yoga studio"), art: "two rolled yoga mats, one lilac and one mint" },
  { id: "spa", name: "Spa day", note: "Robes are mandatory", emoji: "🪷", group: "good", slot: "main", minutes: 120, parts: DAY, setting: "in", cost: 3, energy: 1, find: google("day spa"), art: "two smooth round spa stones with a pink lotus flower and a small towel" },
  { id: "sauna", name: "Sauna and cold plunge", note: "Regret it, then do it again", emoji: "🧊", group: "good", slot: "main", minutes: 90, parts: ANY, setting: "in", cost: 2, energy: 2, find: google("sauna and cold plunge"), art: "a wooden sauna bucket with steam and a blue block of ice" },
  { id: "run", name: "Morning run", note: "Talking pace, allegedly", emoji: "👟", group: "good", slot: "extra", minutes: 45, parts: MORNING, setting: "out", light: "day", cost: 0, energy: 3, find: PARK, art: "two running shoes, one pink and one mint, with little speed lines" },
  { id: "volunteer", name: "Volunteer together", note: "Do something useful", emoji: "🤝", group: "good", slot: "main", minutes: 120, parts: DAY, setting: "in", cost: 0, energy: 2, find: google("volunteer food bank"), art: "a can of soup and a loaf of bread standing in one cardboard box" },

  // Only at certain times of year
  { id: "christmas-lights", name: "Christmas lights", note: "Rate every house out of ten", emoji: "🎄", group: "outside", slot: "extra", minutes: 60, parts: LATE, setting: "out", light: "dark", cost: 0, energy: 1, find: google("christmas lights display"), season: ["christmas"], art: "two little houses covered in colourful string lights with snow on their roofs" },
  { id: "christmas-market", name: "Christmas market", note: "Buy one wooden thing", emoji: "🎁", group: "wander", slot: "main", minutes: 75, parts: NOT_EARLY, setting: "out", cost: 1, energy: 2, find: google("christmas market"), season: ["christmas"], art: "two mugs of hot cider in front of a small wooden market stall with warm lights" },
  { id: "gingerbread", name: "Gingerbread house", note: "It will collapse", emoji: "🍪", group: "home", slot: "main", minutes: 90, parts: NOT_EARLY, setting: "in", cost: 1, energy: 1, find: HOME, season: ["christmas"], art: "two gingerbread cookies in front of a small gingerbread house with white icing" },
  { id: "pick-a-tree", name: "Pick a tree", note: "Measure your ceiling first", emoji: "🌲", group: "outside", slot: "extra", minutes: 60, parts: NOT_LATE, setting: "out", light: "day", cost: 2, energy: 2, find: google("christmas tree farm"), season: ["christmas"], art: "a small red car with a green pine tree tied on its roof" },
  { id: "snow-day", name: "Snow day", note: "Snowballs are legal", emoji: "⛄", group: "outside", slot: "main", minutes: 180, parts: DAY, setting: "out", light: "day", cost: 2, energy: 3, find: google("snow tubing"), season: ["winter", "christmas", "newyear"], art: "two snowmen, one tall and one short, sharing one long striped scarf" },
  { id: "countdown", name: "New Year's countdown", note: "Ten seconds of pressure", emoji: "🎆", group: "shows", slot: "main", minutes: 180, parts: NIGHT, setting: "in", cost: 2, energy: 2, find: google("new year's eve party"), season: ["newyear"], art: "a round gold clock and a party popper bursting with confetti", loud: true },
  { id: "haunted-house", name: "Haunted house", note: "Grab an arm, any arm", emoji: "👻", group: "shows", slot: "main", minutes: 60, parts: LATE, setting: "in", cost: 2, energy: 2, find: google("haunted house attraction"), season: ["halloween"], art: "two little white ghosts in front of a crooked purple house", loud: true },
  { id: "pumpkin-patch", name: "Pumpkin patch", note: "Find the ugliest one", emoji: "🎃", group: "outside", slot: "extra", minutes: 60, parts: NOT_LATE, setting: "out", light: "day", cost: 1, energy: 2, find: google("pumpkin patch"), season: ["halloween", "fall"], art: "two orange pumpkins, one tall and one round, joined by a curly green vine" },
  { id: "carve-pumpkins", name: "Carve pumpkins", note: "Keep the seeds", emoji: "🔪", group: "home", slot: "main", minutes: 75, parts: NOT_EARLY, setting: "in", cost: 1, energy: 2, find: HOME, season: ["halloween"], art: "two carved pumpkins glowing from the inside on a sheet of newspaper" },
  { id: "friendsgiving", name: "Friendsgiving", note: "Bring the good rolls", emoji: "🦃", group: "home", slot: "meal", minutes: 180, parts: MIDDAY, setting: "in", cost: 1, energy: 1, find: HOME, season: ["thanksgiving"], art: "a gravy boat and a golden bread roll on a small table with autumn leaves" },
  { id: "pie", name: "Bake a pie", note: "Lattice is a commitment", emoji: "🥧", group: "home", slot: "main", minutes: 120, parts: MIDDAY, setting: "in", cost: 1, energy: 2, find: HOME, season: ["thanksgiving", "fall"], art: "a round lattice pie and a wooden rolling pin" },
  { id: "fall-leaves", name: "Fall leaves walk", note: "Crunch every single one", emoji: "🍁", group: "outside", slot: "extra", minutes: 60, parts: DAY, setting: "out", light: "day", cost: 0, energy: 2, find: PARK, season: ["fall", "thanksgiving", "halloween"], art: "two maple leaves, one red and one gold" },
  { id: "apple-picking", name: "Apple picking", note: "Eat the evidence", emoji: "🍎", group: "outside", slot: "main", minutes: 90, parts: DAY, setting: "out", light: "day", cost: 1, energy: 2, find: google("apple picking orchard"), season: ["fall", "halloween"], art: "two apples, one red and one green, sitting in a woven basket" },
  { id: "fireworks", name: "Fireworks", note: "Find a hill early", emoji: "🎇", group: "shows", slot: "extra", minutes: 60, parts: NIGHT, setting: "out", light: "dark", cost: 0, energy: 1, find: VIEW, season: ["summer", "newyear"], art: "two firework rockets, one pink and one yellow, with bright bursts behind them", loud: true },
  { id: "cherry-blossoms", name: "Cherry blossoms", note: "Stand under, look up", emoji: "🌸", group: "wander", slot: "extra", minutes: 60, parts: DAY, setting: "out", light: "day", cost: 0, energy: 1, find: google("cherry blossom garden"), season: ["spring"], art: "two small round birds sitting on a branch of pink cherry blossom" },
  { id: "love-notes", name: "Make valentines", note: "Glue, glitter, feelings", emoji: "💝", group: "home", slot: "extra", minutes: 60, parts: NOT_EARLY, setting: "in", cost: 1, energy: 1, find: HOME, season: ["valentines"], art: "a pair of safety scissors and a glue stick cutting out paper hearts" },

  // One of you keeps a secret
  { id: "surprise", name: "Surprise ending", note: "One of you plans it, the other waits", emoji: "✨", group: "play", slot: "extra", minutes: 60, parts: ANY, setting: "out", cost: 1, energy: 1, find: ANYWHERE, art: "two wrapped gift boxes, one pink and one yellow, with their lids lifting and stars popping out" },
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

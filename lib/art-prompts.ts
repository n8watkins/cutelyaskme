// The words to ask ChatGPT for a sticker, and the file names that say which
// sticker it is, for `npm run art:prompts` and `npm run art:import`.
//
// What to draw for an idea is in art/pictures.json, and what the two of them wear
// for a season is in art/seasons.json. The style is in the sentences here. They
// were tried on 40 pictures, so change them with care.

import card from "../art/card.json";
import ideas from "../art/pictures.json";
import seasons from "../art/seasons.json";
import { ACTIVITIES, GROUPS } from "./activities";
import { LOOKS } from "./looks";

const WORDS: Record<string, string> = { ...card, ...ideas };
const OUTFITS: Record<string, string> = seasons;

/** Every picture the app can show, in the app's own groups. */
export const SHELVES = [
  {
    name: "On the card",
    pictures: [
      { id: "ask", name: "The ask" },
      { id: "yes", name: "After a yes" },
    ],
  },
  ...GROUPS.map((group) => ({
    name: group.name,
    pictures: ACTIVITIES.filter((activity) => activity.group === group.id).map(({ id, name }) => ({ id, name })),
  })),
];

const PICTURES = SHELVES.flatMap((shelf) => shelf.pictures);

/** The looks that dress the couple up. The others only change the colors. */
export const DRESSED = LOOKS.filter((look) => look.id in OUTFITS);

const COUPLE =
  "exactly one tiny simple face with two dot eyes, a small smile and pink cheeks. They lean toward each other like a couple on a date, with one small red heart between them.";
const STYLE =
  "Flat vector illustration with bold dark plum outlines of even thickness, solid fills with one simple shadow tone and chunky rounded shapes.";
const FINISH =
  "Colours are raspberry pink, blush, butter yellow, mint green, sky blue, grape purple and cream. Simple, charming, readable at a small size. Centred, front view. No people, no arms or legs, no words and no logos.";

const dressed = (look: string) =>
  `${OUTFITS[look]} Nothing covers a face, the small extras have no face of their own, and all of it stays inside the same white border.`;

/** The prompt for one sticker, in everyday clothes or dressed for a look. */
export function promptFor(id: string, look?: string): string {
  return [
    `A cute die-cut sticker on a plain flat sky blue background. It shows ${WORDS[id]}.`,
    `Each of the two has ${COUPLE}`,
    ...(look ? [dressed(look)] : []),
    STYLE,
    "Everything sits inside one single sticker shape with one thick even white border around all of it, and the blue background around the sticker is completely empty.",
    FINISH,
  ].join(" ");
}

/** The prompt for four stickers at once, in a 2 by 2 grid. */
export function sheetFor(ids: readonly string[], look?: string): string {
  const [first, second, third, fourth] = ids.map((id) => WORDS[id]);
  return [
    "Four separate cute die-cut stickers in a neat 2 by 2 grid on one square, plain flat sky blue background.",
    `Top left: ${first}. Top right: ${second}. Bottom left: ${third}. Bottom right: ${fourth}.`,
    `In every sticker, each of the two has ${COUPLE}`,
    ...(look ? [dressed(look)] : []),
    STYLE,
    "In every sticker, everything sits inside one single sticker shape with one thick even white border around all of it. The four are about the same size and never touch: wide empty blue gaps separate them from each other and from the edges, and the blue background is completely empty.",
    FINISH,
  ].join(" ");
}

/** What to say with a finished sticker attached, to get the same two dressed up. */
export function dressUp(look: string): string {
  return `Draw this sticker again with the same two in the same pose and the same style, now dressed up. ${dressed(look)} Put it on a plain flat sky blue background that is completely empty around the sticker.`;
}

/** What to call a picture so the import knows what it is. */
export function fileFor(ids: readonly string[], look?: string): string {
  const name = ids.length === 1 ? ids[0] : `sheet-${ids.join("-")}`;
  return `${look ? `${look}/` : ""}${name}.png`;
}

/** Which pictures a file in the inbox holds. Null when its name isn't one we know. */
export function readName(file: string): { ids: string[]; look?: string } | null {
  const [name, look, ...deeper] = file.replace(/\.\w+$/, "").toLowerCase().split("/").reverse();
  if (deeper.length > 0 || (look && !(look in OUTFITS))) return null;
  const ids = name.startsWith("sheet-") ? idsIn(name.slice("sheet-".length), 4) : idsIn(name, 1);
  return ids && { ids, look };
}

/** Splits "ice-cream-ramen" into its ids, which can have hyphens of their own. */
function idsIn(name: string, count: number): string[] | null {
  if (count === 0) return name === "" ? [] : null;
  for (const { id } of PICTURES) {
    if (name !== id && !name.startsWith(`${id}-`)) continue;
    const rest = idsIn(name.slice(id.length + 1), count - 1);
    if (rest) return [id, ...rest];
  }
  return null;
}

/** art/PROMPTS.md: every prompt, with a tick for what is already drawn. */
export function promptsPage(drawn: readonly string[]): string {
  const missing = ACTIVITIES.filter((activity) => !drawn.includes(activity.id));
  const sheets = Array.from({ length: Math.floor(missing.length / 4) }, (_, i) => missing.slice(4 * i, 4 * i + 4));

  const block = (title: string, file: string, prompt: string) =>
    `### ${title}\n\nSave it as \`${file}\`\n\n\`\`\`text\n${prompt}\n\`\`\`\n`;
  const fold = (title: string, blocks: readonly string[]) =>
    `<details>\n<summary><b>${title}</b></summary>\n\n${blocks.join("\n")}\n</details>\n`;

  const ofFour = sheets.map((sheet) => {
    const ids = sheet.map((activity) => activity.id);
    return block(sheet.map((activity) => activity.name).join(", "), fileFor(ids), sheetFor(ids));
  });
  const shelves = SHELVES.map(({ name, pictures }) => {
    const done = pictures.filter((picture) => drawn.includes(picture.id));
    const blocks = pictures.map((picture) =>
      block(`${done.includes(picture) ? "✓ " : ""}${picture.name}`, fileFor([picture.id]), promptFor(picture.id)),
    );
    return fold(`${name}: ${done.length} of ${pictures.length} drawn`, blocks);
  });
  const outfits = DRESSED.map((look) => block(look.name, fileFor(["coffee"], look.id), dressUp(look.id)));

  return `# Prompts for the stickers

1. In ChatGPT, attach [reference.png](reference.png) and paste one prompt from this page.
2. Save the picture in \`art/inbox\` under the name above the prompt.
3. Run \`npm run art:import\`, then do the [five checks](STYLE_GUIDE.md#five-checks-before-you-keep-one).

${drawn.length} of ${PICTURES.length} are drawn. This page is written by \`npm run art:prompts\`, so don't edit it. To change what
an idea shows, change its words in [pictures.json](pictures.json) and run that again.

## Four at a time

This is faster, and the four match. These are the ideas without a picture yet.

${fold(`${sheets.length} sheets of four`, ofFour)}
## One at a time

A ✓ means it has a picture.

${shelves.join("\n")}
## Dressed up for a season

Attach the finished sticker from \`public/art/activities\` instead of the reference, and paste the words for the
season. Save it under the same name as the everyday one, in a folder named after the season.

${fold(DRESSED.map((look) => look.name).join(", "), outfits)}`;
}

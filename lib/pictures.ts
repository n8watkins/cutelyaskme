import drawn from "./pictures.json";
import type { LookId } from "./looks";

// Which pictures exist. lib/pictures.json is written by `npm run art:import`,
// so a phone never asks for a drawing that isn't there yet.

const activities = new Set<string>(drawn.activities);
const looks: Partial<Record<string, readonly string[]>> = drawn.looks;

/**
 * The drawing for an idea, dressed for a look when there is one. Null when
 * nobody has drawn it yet. "ask" and "yes" are the couple on the card itself.
 */
export function picturePath(id: string, look?: LookId): string | null {
  if (look && looks[look]?.includes(id)) return `/art/looks/${look}/${id}.webp`;
  return activities.has(id) ? `/art/activities/${id}.webp` : null;
}

/** What a chat shows under a texted link: the ask in its look, or that it's a date. Made by `npm run art:share`. */
export function sharePicture(look: LookId, kind: "ask" | "date"): string {
  return `/art/share/${look}-${kind}.png`;
}

/** What a chat shows under a link to the home page or the demo. */
export const SITE_PICTURE = {
  url: "/art/share/site.png",
  width: 1200,
  height: 630,
  alt: "Will you go on a date with me?",
};

/** Whether an idea has its drawing, to show those first. */
export function isDrawn(id: string): boolean {
  return activities.has(id);
}

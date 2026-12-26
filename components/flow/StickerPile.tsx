import type { LookId } from "@/lib/looks";
import { ideaName } from "@/lib/flow/words";
import { Sticker } from "./Sticker";

const TILTS = ["tilt-a", "tilt-b", "tilt-c", "tilt-d", "tilt-b"] as const;

/** Stickers someone picked, stuck down a little crooked. Only to look at. */
export function StickerPile({ ids, look, small = false }: { ids: readonly string[]; look: LookId; small?: boolean }) {
  return (
    <ul className={`flex flex-wrap ${small ? "gap-1" : "gap-x-3 gap-y-5"}`}>
      {ids.map((id, index) => (
        <li key={id} className={`${TILTS[index % TILTS.length]} ${small ? "w-16" : "w-[6.4rem]"} text-center`}>
          <Sticker id={id} look={look} />
          <span className={small ? "sr-only" : "mt-1 block text-[0.95rem] font-black leading-tight"}>{ideaName(id)}</span>
        </li>
      ))}
    </ul>
  );
}

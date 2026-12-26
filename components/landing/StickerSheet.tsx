import { Icon } from "@/components/flow/icons";
import { Sticker } from "@/components/flow/Sticker";
import { ideaName } from "@/lib/flow/words";
import type { LookId } from "@/lib/looks";

/** Ideas that have a drawing and all go on one evening, in any mix. */
const SHOWN = [
  "ramen",
  "mini-golf",
  "boba",
  "photo-booth",
  "karaoke",
  "ice-cream",
  "taco-truck",
  "arcade",
  "bookstore",
  "bowling",
  "live-music",
  "comedy",
] as const;
const MOST = 5;

/** A corner of the sheet the other person gets. Peel off a few. */
export function StickerSheet({ look, picks, onPicks }: { look: LookId; picks: string[]; onPicks: (picks: string[]) => void }) {
  const full = picks.length >= MOST;
  return (
    <div className="paper mx-auto max-w-[30rem] rounded-[1.6rem] px-4 pb-5 pt-4 sm:px-6">
      <p className="flex items-center justify-between gap-3 font-extrabold">
        <span className="text-[var(--faint)]">Go on, peel off a few</span>
        <span role="status" className="shrink-0">
          {picks.length} of {MOST}
        </span>
      </p>
      <ul className="mt-3 grid grid-cols-3 gap-x-2 gap-y-3 sm:grid-cols-4">
        {SHOWN.map((id) => {
          const on = picks.includes(id);
          return (
            <li key={id}>
              <button
                type="button"
                aria-pressed={on}
                disabled={full && !on}
                onClick={() => onPicks(on ? picks.filter((pick) => pick !== id) : [...picks, id])}
                className={`idea relative block w-full rounded-2xl pb-1 text-center ${on ? "peeled peeled-paper" : ""}`}
              >
                <Sticker id={id} look={look} className="mx-auto max-w-[6.4rem]" />
                {on ? (
                  <span className="absolute inset-x-0 top-[30%] grid place-items-center">
                    <span className="stick grid h-9 w-9 place-items-center rounded-full bg-[var(--main)] text-[var(--on-main)]">
                      <Icon name="check" className="h-5 w-5" />
                    </span>
                  </span>
                ) : null}
                <span className="mt-0.5 block text-[0.92rem] font-black leading-tight">{ideaName(id)}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

import { Middle } from "@/components/flow/Middle";
import { Sticker } from "@/components/flow/Sticker";
import { getActivity } from "@/lib/activities";
import { clock, ideaName } from "@/lib/flow/words";
import type { LookId } from "@/lib/looks";

const EXAMPLE = ["ramen", "photo-booth", "ice-cream"];
const ORDER = { meal: 0, main: 1, extra: 2, treat: 3 } as const;
const STARTS = 18 * 60 + 30;

/** What comes back, made of the stickers they just peeled off. An example, so it names no real place. */
export function PlanNote({ look, them, picks }: { look: LookId; them: string; picks: readonly string[] }) {
  const ideas = (picks.length > 0 ? picks.slice(0, 3) : EXAMPLE).map((id) => getActivity(id)!);
  ideas.sort((a, b) => ORDER[a.slot] - ORDER[b.slot]);
  const starts = ideas.map((_, at) => ideas.slice(0, at).reduce((minute, idea) => minute + idea.minutes + 10, STARTS));

  return (
    <div className="paper tilt-a mx-auto max-w-[24rem] rounded-[1.4rem] px-6 pb-6 pt-5">
      <p className="flow-name text-[1.8rem] leading-[1.05]">Saturday, {clock(STARTS)}</p>
      <p className="mt-1 text-lg font-bold text-[var(--faint)]">Around Koreatown</p>
      <ol className="mt-4 grid gap-2">
        {ideas.map((idea, at) => (
          <li key={idea.id} className="flex items-center gap-3">
            <Sticker id={idea.id} look={look} className="max-w-[4.6rem] shrink-0" />
            <p className="min-w-0">
              <span className="block font-extrabold leading-tight text-[var(--faint)]">{clock(starts[at])}</span>
              <span className="block text-xl font-black leading-tight">{ideaName(idea.id)}</span>
            </p>
          </li>
        ))}
      </ol>
      <div className="perforated mt-5 pt-5">
        <Middle trip={{ asker: 25, asked: 25 }} them={them} />
      </div>
    </div>
  );
}

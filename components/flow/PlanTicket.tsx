import { costUpTo } from "@/lib/flow/plan";
import { dayName, monthDay, splitTime } from "@/lib/flow/times";
import type { Plan } from "@/lib/flow/types";
import { clock, costText, reasonText, stopNames } from "@/lib/flow/words";
import type { LookId } from "@/lib/looks";
import { Icon } from "./icons";
import { Middle } from "./Middle";
import { Sticker } from "./Sticker";

/** One way the date could go, short enough to compare with the other two. */
export function PlanTicket({ plan, them, look, onOpen }: { plan: Plan; them: string; look: LookId; onOpen: () => void }) {
  const { date } = splitTime(plan.time);
  const [why] = plan.why;
  return (
    <button type="button" onClick={onOpen} className="stuck ticket block w-full rounded-[1.4rem] p-5 text-left">
      <span className="flex items-center justify-between gap-3">
        <span className="min-w-0 rounded-full bg-[var(--main)] px-3 py-1 text-[0.9rem] font-extrabold text-[var(--on-main)]">
          {plan.label}
        </span>
        <Icon name="next" className="h-6 w-6" />
      </span>
      <span className="flow-name mt-3 block text-[1.55rem] leading-[1.05]">
        {dayName(date)}, {clock(plan.start)}
      </span>
      <span className="mt-0.5 block font-bold text-[var(--faint)]">
        {monthDay(date)}
        {plan.near ? `, around ${plan.near}` : ""}
      </span>
      <span className="mt-3 flex items-center">
        {plan.stops.map((stop, index) => (
          <span key={stop.id} className={`min-w-0 max-w-[5.4rem] flex-1 ${index > 0 ? "-ml-2.5" : "-ml-1"} ${index % 2 ? "tilt-b" : "tilt-a"}`}>
            <Sticker id={stop.id} look={look} />
          </span>
        ))}
      </span>
      <span className="mt-2 block text-lg font-black leading-snug">{stopNames(plan.stops)}</span>
      {why ? <span className="mt-0.5 block font-bold leading-snug text-[var(--faint)]">{reasonText(why, them)}</span> : null}
      <span className="perforated mt-4 block pt-4">
        {plan.trip ? <Middle trip={plan.trip} them={them} /> : <span className="font-extrabold">At home, so nobody has to park</span>}
        <span className="mt-2.5 block text-[0.95rem] font-bold text-[var(--faint)]">{costText(costUpTo(plan))}</span>
      </span>
    </button>
  );
}

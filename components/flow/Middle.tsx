import type { Trip } from "@/lib/flow/types";
import { tripText } from "@/lib/flow/words";
import { Icon } from "./icons";

/**
 * The two of them and the middle, as a drawing and not a map: the asker is never
 * shown where the other person is, only how long it takes them.
 */
export function Middle({ trip, them }: { trip: Trip; them: string }) {
  return (
    <span className="@container block">
      <span className="sr-only">
        About {trip.asker} minutes for you and {trip.asked} for {them}
      </span>
      {/* With large letters there's no room to draw it. */}
      <span aria-hidden className="block font-extrabold @min-[13rem]:hidden">
        {tripText(trip, them)}
      </span>
      <span aria-hidden className="hidden items-center gap-1.5 text-[0.92rem] font-extrabold @min-[13rem]:flex">
        <span>You</span>
        <Leg minutes={trip.asker} />
        <Icon name="heart" filled className="h-6 w-6 text-[var(--main)]" />
        <Leg minutes={trip.asked} />
        <span className="max-w-[6rem] truncate">{them}</span>
      </span>
    </span>
  );
}

function Leg({ minutes }: { minutes: number }) {
  return (
    <span className="relative flex-1 pb-4 text-center leading-none">
      {minutes} min
      <span className="dashes absolute inset-x-0 bottom-0.5 h-[3px]" />
    </span>
  );
}

/** While we look things up: two envelopes find each other. */
export function Finding({ them }: { them: string }) {
  return (
    <div className="mx-auto flex w-full max-w-[460px] flex-1 flex-col justify-center px-5 pb-24">
      <div aria-hidden className="mb-10 flex items-center justify-center gap-6">
        <Envelope className="from-left" />
        <Icon name="heart" filled className="beat h-12 w-12 text-[var(--main)]" />
        <Envelope className="from-right" />
      </div>
      <h1 role="status" className="flow-title text-center">
        Finding the middle
      </h1>
      <p className="mx-auto mt-3 max-w-[19rem] text-center text-lg font-bold leading-snug text-[var(--soft)]">
        Places you&apos;d both like, a fair trip for you and {them}, and a time that works.
      </p>
    </div>
  );
}

function Envelope({ className }: { className: string }) {
  return (
    <svg viewBox="0 0 84 62" className={`w-[5.2rem] ${className}`}>
      <rect x="5" y="5" width="74" height="52" rx="10" fill="#fff" stroke="#fff" strokeWidth="10" />
      <rect x="6" y="6" width="72" height="50" rx="8" fill="#ffd6e8" stroke="#4a1d3f" strokeWidth="4" />
      <path
        d="M9 10l27 23c4 3 8 3 12 0l27-23"
        fill="none"
        stroke="#4a1d3f"
        strokeWidth="4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="33" cy="43" r="2.6" fill="#4a1d3f" />
      <circle cx="51" cy="43" r="2.6" fill="#4a1d3f" />
      <path d="M38 46.5c2.5 2.4 5.5 2.4 8 0" fill="none" stroke="#4a1d3f" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

"use client";

import { GIFTS, type GiftId } from "@/lib/landing-ideas";
import { field, primary, sheet, title } from "./ui";

export const ENGRAVING_LIMIT = 18;

type KeepsakeProps = {
  gift: GiftId;
  words: string;
  /** What became of a vote for the one on show. */
  vote: "sending" | "saved" | "failed" | null;
  onGift: (id: GiftId) => void;
  onWords: (words: string) => void;
  onVote: (id: GiftId) => void;
};

/** Nothing here is on sale. The vote decides what gets made first. */
export function Keepsake({ gift, words, vote, onGift, onWords, onVote }: KeepsakeProps) {
  const shown = GIFTS.find((one) => one.id === gift)!;
  return (
    <div className="flex flex-1 flex-col justify-end lg:max-w-[31rem] lg:justify-center">
      <h2 id="gift-title" className={`${title} mb-4 text-center [@media(max-height:700px)]:sr-only lg:mb-8 lg:text-left`}>Then hold on to it.</h2>
      <div className={`${sheet} mx-auto w-full max-w-md p-4 lg:mx-0`}>
        <div role="group" aria-label="Keepsake" className="grid grid-cols-3 gap-1 rounded-[22px] bg-petal/60 p-1">
          {GIFTS.map(({ id, short }) => (
            <button
              key={id}
              type="button"
              aria-pressed={gift === id}
              onClick={() => onGift(id)}
              className={`min-h-11 rounded-[18px] text-base font-extrabold outline-none transition focus-visible:ring-4 focus-visible:ring-pink ${gift === id ? "bg-white text-ink shadow-[0_4px_12px_rgba(58,37,48,0.14)]" : "text-[#6b4a59]"}`}
            >
              {short}
            </button>
          ))}
        </div>
        <div className="mt-4 flex items-baseline justify-between gap-3 px-1">
          <h3 className="text-xl font-black tracking-[-0.02em]">{shown.title}</h3>
          <p className="shrink-0 text-lg font-extrabold text-pink-strong">{shown.price}</p>
        </div>
        <p className="px-1 font-semibold leading-snug text-muted">{shown.note}</p>
        <label className="mt-3 block">
          <span className="sr-only">What should it say?</span>
          <input
            value={words}
            onChange={(event) => onWords(event.target.value)}
            maxLength={ENGRAVING_LIMIT}
            autoComplete="off"
            enterKeyHint="done"
            placeholder="What should it say?"
            className={field}
          />
        </label>
        <button type="button" onClick={() => onVote(gift)} aria-pressed={vote === "saved"} className={`${primary} mt-3 w-full px-5`}>
          {vote === "saved" ? "Noted. Thank you!" : vote === "sending" ? "Sending…" : "I'd buy this one"}
        </button>
        <p role="status" className="mt-2.5 text-center text-sm font-bold text-muted">
          {vote === "failed"
            ? "That didn't go through. Tap it again to send it."
            : vote === "saved"
              ? "Got it. This one isn't on sale yet."
              : "Not on sale yet. We're counting votes."}
        </p>
      </div>
    </div>
  );
}

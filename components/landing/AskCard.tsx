"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { EvasiveNoButton } from "@/components/date-planner/EvasiveNoButton";
import { field, primary, quiet, sheet } from "./ui";

type AskCardProps = {
  name: string;
  onName: (name: string) => void;
  onYes: () => void;
  inviteBase: string;
};

/** The product's own ask, with the product's own No button. Nothing is sent. */
export function AskCard({ name, onName, onYes, inviteBase }: AskCardProps) {
  const yes = useRef<HTMLButtonElement>(null);
  const invite = useRef<HTMLAnchorElement>(null);
  const focused = useRef(false);
  const [attempts, setAttempts] = useState(0);
  const [retort, setRetort] = useState("");
  const [saidYes, setSaidYes] = useState(false);
  const who = name.trim();
  // Slugs become names again on the invite: "mary-jane" reads "Mary Jane". Marks and
  // apostrophes stay with their letters, so "प्रिया" and "D’Angelo" come back whole.
  const slug = who.match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}'’]*/gu)?.join("-") ?? "Your-Name";

  function answer(said: boolean) {
    focused.current = document.activeElement !== document.body;
    setSaidYes(said);
  }
  // The button just pressed is gone now, so its keyboard focus goes to the next thing to press.
  useLayoutEffect(() => {
    if (focused.current && document.activeElement === document.body) (saidYes ? invite : yes).current?.focus({ preventScroll: true });
  }, [saidYes]);

  return (
    <figure aria-label="A preview of the ask" data-ask-card className={`${sheet} mx-auto w-full max-w-md p-5 text-center lg:mx-0`}>
      {saidYes ? (
        <div role="status" className="flex min-h-[25rem] flex-col items-center justify-center">
          <h2 id="ask-title" className="max-w-full text-balance text-4xl font-black tracking-[-0.03em] break-words">{who ? `${who} said yes!` : "They said yes!"}</h2>
          <p className="mt-2 max-w-[19rem] text-pretty font-semibold leading-snug text-muted">
            In the real one, they pick the day, the food and the mood next. Then you plan the real spots.
          </p>
          <a ref={invite} href={`${inviteBase}/invite/${encodeURIComponent(slug)}`} target="_blank" className={`${primary} mt-5 px-7`}>
            See the full invite
          </a>
          <button
            type="button"
            className={`${quiet} mt-1 px-4 text-muted`}
            onClick={() => {
              answer(false);
              setAttempts(0);
              setRetort("");
            }}
          >
            Ask again
          </button>
        </div>
      ) : (
        <>
          <h2 id="ask-title" className="mb-3 text-3xl font-black tracking-[-0.03em]">Now ask them.</h2>
          <label className="block text-left">
            <span className="sr-only">Who are you asking?</span>
            <input
              value={name}
              onChange={(event) => onName(event.target.value)}
              maxLength={24}
              autoComplete="off"
              enterKeyHint="done"
              placeholder="Who are you asking?"
              className={`${field} text-center`}
            />
          </label>
          <p className="mt-4 text-balance text-[1.7rem] font-black leading-[1.08] tracking-[-0.02em] break-words">
            {who ? `${who}, will` : "Will"} you go on a date with me?
          </p>
          <div className="relative -mx-3 mt-2 grid min-h-52 place-items-center">
            <button
              ref={yes}
              type="button"
              onClick={() => {
                answer(true);
                onYes();
              }}
              className={`${primary} min-h-16 min-w-32 text-xl`}
            >
              Yes!
            </button>
            <EvasiveNoButton
              attempts={attempts}
              yesButtonRef={yes}
              onAttempt={() => setAttempts((n) => n + 1)}
              onCommentary={setRetort}
              bounded
            />
          </div>
          <p aria-live="polite" className="min-h-6 font-extrabold text-pink-strong">
            {retort ? `“${retort}”` : ""}
          </p>
        </>
      )}
      <figcaption className="mt-1 text-sm font-bold text-muted">
        {!saidYes
          ? "Go on, try to press No."
          : `This opens a sample${who ? " with their name in the link" : ""}. Nobody gets a message.`}
      </figcaption>
    </figure>
  );
}

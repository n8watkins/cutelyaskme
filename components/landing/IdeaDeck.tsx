"use client";

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { IDEAS, type Idea, type IdeaId } from "@/lib/landing-ideas";
import { primary, quiet, secondary } from "./ui";

type Throw = { key: number; idea: Idea; yes: boolean; x: number };

const THROW = 78;

type IdeaDeckProps = {
  art: string;
  loved: readonly IdeaId[];
  passed: readonly IdeaId[];
  still: boolean;
  /** The island is the 3D one, which turns under a finger. Otherwise it's a picture. */
  live: boolean;
  onChoose: (id: IdeaId, yes: boolean) => void;
  onUndo: () => void;
  onRestart: () => void;
  onDone: () => void;
};

/** One idea at a time. Right goes on the island, left goes away. */
export function IdeaDeck({ art, loved, passed, still, live, onChoose, onUndo, onRestart, onDone }: IdeaDeckProps) {
  const deck = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const done = useRef<HTMLButtonElement>(null);
  const focused = useRef(false);
  const drag = useRef<{ id: number; from: number; x: number } | null>(null);
  const [lean, setLean] = useState<"yes" | "no" | null>(null);
  const [thrown, setThrown] = useState<Throw[]>([]);
  const [said, setSaid] = useState("");
  const count = useRef(0);

  const seen = loved.length + passed.length;
  const left = IDEAS.filter((idea) => !loved.includes(idea.id) && !passed.includes(idea.id));
  const top = left[0];

  /** Tells a screen reader what just happened, and remembers whether anything had the focus. */
  function say(words: string) {
    focused.current = document.activeElement !== document.body;
    setSaid(words);
  }
  // If the button just pressed is gone now, its focus goes to what took its place.
  useLayoutEffect(() => {
    if (focused.current && document.activeElement === document.body) (deck.current ?? done.current)?.focus({ preventScroll: true });
  }, [said]);

  function choose(yes: boolean, x = 0) {
    if (!top) return;
    if (!still) setThrown((all) => [...all, { key: (count.current += 1), idea: top, yes, x }]);
    if (yes) navigator.vibrate?.(14);
    setLean(null);
    say(
      `${yes ? `${top.title} is on your island.` : `Skipped ${top.title}.`} ${left[1] ? `Next: ${left[1].title}.` : "That's all of them."}`,
    );
    onChoose(top.id, yes);
  }

  function move(x: number) {
    const node = card.current;
    if (!node) return;
    node.style.transition = "none";
    node.style.transform = `translate(${x}px, ${Math.abs(x) * -0.05}px) rotate(${x * 0.045}deg)`;
    setLean(x > THROW ? "yes" : x < -THROW ? "no" : null);
  }

  function settle() {
    const node = card.current;
    if (!node) return;
    node.style.transition = "";
    node.style.transform = "";
    setLean(null);
  }

  /** The swipe is over. Past the line the card goes, short of it it comes back. */
  function letGo() {
    const held = drag.current;
    drag.current = null;
    if (held && Math.abs(held.x) > THROW) choose(held.x > 0, held.x);
    else settle();
  }

  const down = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    // A second finger is a pinch, not a swipe, so it ends the one under way.
    if (!event.isPrimary) return letGo();
    drag.current = { id: event.pointerId, from: event.clientX, x: 0 };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const slide = (event: PointerEvent<HTMLDivElement>) => {
    if (drag.current?.id !== event.pointerId) return;
    drag.current.x = event.clientX - drag.current.from;
    move(drag.current.x);
  };
  const up = (event: PointerEvent<HTMLDivElement>) => {
    if (drag.current?.id === event.pointerId) letGo();
  };
  const keys = (event: KeyboardEvent) => {
    if (event.key === "ArrowRight") choose(true);
    else if (event.key === "ArrowLeft") choose(false);
    else return;
    event.preventDefault();
  };

  // The next card is the same node, so clear what the last drag left on it.
  useLayoutEffect(settle, [top?.id]);

  return (
    <div className="w-full">
      {/* Every layer is a grid, so the card grows with a visitor's larger text. The keys make the
          last word a new box: Safari would leave the keyboard focus on the old one. */}
      <div className="relative mx-auto grid min-h-[9.25rem] w-full max-w-md lg:mx-0">
        {top ? (
          // The whole deck takes the swipe, so a quick finger that lands behind a card still on its way out counts.
          <div
            key="deck"
            ref={deck}
            data-idea-card
            role="group"
            aria-label="Date ideas. Right arrow to add one, left arrow to skip it."
            tabIndex={0}
            onKeyDown={keys}
            onPointerDown={down}
            onPointerMove={slide}
            onPointerUp={up}
            onPointerCancel={up}
            className="relative grid cursor-grab touch-pan-y touch-pinch-zoom select-none rounded-[30px] outline-none group-data-zoomed:touch-auto focus-visible:ring-4 focus-visible:ring-pink active:cursor-grabbing"
          >
            {left.slice(1, 3).reverse().map((idea) => {
              const depth = left.indexOf(idea);
              return (
                <div
                  key={idea.id}
                  aria-hidden
                  className={`absolute inset-0 rounded-[30px] bg-white shadow-[0_12px_30px_rgba(58,37,48,0.12)] transition duration-300 ${depth === 1 ? "-translate-y-3 scale-[0.94]" : "-translate-y-6 scale-[0.88] opacity-75"}`}
                />
              );
            })}
            <div ref={card} className="relative grid transition-transform duration-300 ease-[cubic-bezier(.2,1.4,.4,1)]">
              <div className={`grid ${seen === 0 ? "motion-safe:animate-[deck-hint_1.5s_ease-in-out_2.6s_2]" : ""}`}>
                <Face idea={top} art={art} lean={lean} />
              </div>
            </div>
          </div>
        ) : (
          <div key="done" className="flex flex-col items-center justify-center rounded-[30px] bg-white/92 px-5 py-4 text-center shadow-[0_18px_44px_rgba(58,37,48,0.16)]">
            <p className="text-2xl font-black tracking-[-0.02em]">
              {loved.length === 0 ? "A very quiet island." : loved.length === IDEAS.length ? "All eight. A full island." : `${loved.length} ${loved.length === 1 ? "place" : "places"} you'd love.`}
            </p>
            {live ? <p className="mt-1 text-balance font-semibold text-muted">Drag the island to look around, or tap a place.</p> : null}
          </div>
        )}
        {thrown.map((one) => (
          <Thrown key={one.key} item={one} art={art} onGone={() => setThrown((all) => all.filter((other) => other.key !== one.key))} />
        ))}
      </div>

      <div className="mx-auto mt-4 grid max-w-md grid-cols-2 gap-3 lg:mx-0">
        {top ? (
          <>
            <button type="button" onClick={() => choose(false)} className={`${secondary} px-3 ${lean === "no" ? "scale-105" : ""}`}>
              Not for me
            </button>
            <button type="button" onClick={() => choose(true)} className={`${primary} px-3 ${lean === "yes" ? "scale-105" : ""}`}>
              I&apos;d love that
            </button>
          </>
        ) : (
          <button ref={done} type="button" onClick={onDone} className={`${primary} col-span-2 px-5`}>
            What does it say about me?
          </button>
        )}
      </div>

      <div className="mx-auto mt-1 flex max-w-md flex-wrap items-center justify-between text-ink lg:mx-0">
        <p className={`px-1 text-sm font-bold text-muted ${top ? "shrink-0" : "flex-1 basis-24"}`}>
          {top ? `${seen + 1} of ${IDEAS.length}` : "Your name is never saved."}
        </p>
        {seen > 0 ? (
          <div className="flex shrink-0">
            {top ? null : (
              <button
                type="button"
                onClick={() => {
                  say(`Starting over. First: ${IDEAS[0].title}.`);
                  onRestart();
                }}
                className={`${quiet} px-2 text-sm`}
              >
                Start over
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                // The cards always come in the same order, so this is the one coming back.
                say(`Back to ${IDEAS[seen - 1].title}.`);
                onUndo();
              }}
              className={`${quiet} px-2 text-sm`}
            >
              Undo
            </button>
          </div>
        ) : (
          <p className="flex min-h-11 flex-1 basis-32 items-center justify-end text-balance text-right text-sm font-bold text-muted">We save your swipes, never your name.</p>
        )}
      </div>
      <p className="sr-only" role="status">{said}</p>
    </div>
  );
}

function Face({ idea, art, lean }: { idea: Idea; art: string; lean: "yes" | "no" | null }) {
  return (
    <div className="grid h-full grid-cols-[8.25rem_1fr] items-center overflow-hidden rounded-[30px] bg-white text-left text-ink shadow-[0_18px_44px_rgba(58,37,48,0.18)]">
      <div className={`flex h-full items-end justify-center transition-colors ${lean === "yes" ? "bg-petal" : lean === "no" ? "bg-[#ece7ea]" : "bg-[#d9f0ff]"}`}>
        {/* eslint-disable-next-line @next/next/no-img-element -- small static art; next/image adds an inline style the CSP blocks */}
        <img src={`${art}${idea.id}.webp`} alt="" width={400} height={400} draggable={false} className="w-full" />
      </div>
      <div className="px-4 sm:px-5">
        <p className="text-balance text-[1.45rem] font-black leading-[1.08] tracking-[-0.02em]">{idea.title}</p>
        <p className="mt-1.5 text-base font-semibold leading-snug text-muted">{idea.line}</p>
      </div>
    </div>
  );
}

/** The card on its way out: up to the island, or off to the side. */
function Thrown({ item, art, onGone }: { item: Throw; art: string; onGone: () => void }) {
  const node = useRef<HTMLDivElement>(null);
  const gone = useRef(onGone);
  useEffect(() => {
    gone.current = onGone;
  }, [onGone]);
  useLayoutEffect(() => {
    const { x, yes } = item;
    const from = `translate(${x}px, 0) rotate(${x * 0.045}deg) scale(1)`;
    const flight = node.current?.animate(
      yes
        ? [{ transform: from, opacity: 1 }, { transform: `translate(${x * 0.4}px, -12vh) rotate(4deg) scale(.7)`, opacity: 1, offset: 0.45 }, { transform: "translate(0, -32vh) rotate(0deg) scale(.08)", opacity: 0 }]
        : [{ transform: from, opacity: 1 }, { transform: `translate(${Math.min(x, 0) - window.innerWidth * 0.8}px, 40px) rotate(-22deg)`, opacity: 0.4 }],
      { duration: yes ? 420 : 320, easing: "cubic-bezier(.5,0,.8,.5)", fill: "forwards" },
    );
    if (!flight) return;
    flight.onfinish = () => gone.current();
    return () => flight.cancel();
  }, [item]);
  return (
    <div ref={node} aria-hidden className="pointer-events-none absolute inset-0 z-10">
      <Face idea={item.idea} art={art} lean={item.yes ? "yes" : "no"} />
    </div>
  );
}

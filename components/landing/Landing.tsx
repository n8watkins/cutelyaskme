"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { useHydratedReducedMotion } from "@/components/date-planner/useHydratedReducedMotion";
import { BUILDER_URL, DEMO_ASK_PATH, PORTFOLIO_URL, WAITLIST_URL } from "@/lib/landing";
import {
  BEST_PARTS, DEFAULT_NIGHT, IDEAS, planNight, readDateType,
  type BestPartId, type GiftId, type IdeaId,
} from "@/lib/landing-ideas";
import { NOTE_LIMIT } from "@/lib/wishes";
import { AskCard } from "./AskCard";
import { Booth } from "./Booth";
import { IdeaDeck } from "./IdeaDeck";
import { Keepsake } from "./Keepsake";
import { Night } from "./Night";
import { developFrame, framesFromArt, type FilterId } from "./photos";
import { chip, display, field, flight, half, lastPanel, lead, panel, primary, quiet, scene, secondary, sheet, title } from "./ui";
import { useScrollWorld } from "./useScrollWorld";
import type { ScrollState, World } from "./world/world";

export type LandingProps = {
  /** Folder of the pictures made by scripts/landing-art.mjs. */
  art?: string;
  /** Put in front of links into the app. */
  site?: string;
  /** Where picks are sent. Null keeps them on the page. */
  wishes?: string | null;
};

const BOOTH = 4;
const toneOf = ({ index, t, local }: ScrollState) =>
  (index === 3 && (local > 0.34 || t > 0)) || index === BOOTH || (index === 5 && t < 0.62) ? "night" : "day";

/**
 * The landing page: one date, from first idea to keepsake, on one small island.
 * The visitor builds it by swiping, scrolling plays the evening, and what they
 * chose is what we learn (POST /api/wishes).
 */
export function Landing({ art = "/assets/landing/", site = "", wishes = "/api/wishes" }: LandingProps) {
  const still = useHydratedReducedMotion();
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const world = useRef<World | null>(null);
  const [stage, setStage] = useState<"waiting" | "live" | "flat">("waiting");
  const [run, setRun] = useState(0);

  const [picks, setPicks] = useState<{ id: IdeaId; yes: boolean }[]>([]);
  const [bestPart, setBestPart] = useState<BestPartId | null>(null);
  const [draft, setDraft] = useState("");
  const [note, setNote] = useState("");
  const [savedNote, setSavedNote] = useState("");
  const [failed, setFailed] = useState(false);
  const [name, setName] = useState("");
  const [stop, setStop] = useState(0);
  const [near, setNear] = useState(0);
  const [film, setFilm] = useState<FilterId>("disposable");
  const [taken, setTaken] = useState<{ night: string; frames: HTMLCanvasElement[] } | null>(null);
  const [own, setOwn] = useState<HTMLCanvasElement[] | null>(null);
  const [gift, setGift] = useState<GiftId>("locket");
  const [words, setWords] = useState("");
  const [vote, setVote] = useState<GiftId | null>(null);
  const [keep, setKeep] = useState<string | null>(null);
  const [font, setFont] = useState("sans-serif");

  const loved = useMemo(() => picks.filter((pick) => pick.yes).map((pick) => pick.id), [picks]);
  const passed = useMemo(() => picks.filter((pick) => !pick.yes).map((pick) => pick.id), [picks]);
  const night = useMemo(() => planNight(loved), [loved]);
  const type = readDateType(loved);
  const who = name.trim();
  const nightKey = night.join();
  const frames = own ?? taken?.frames ?? null;

  // ——— The island ———

  const onMove = useCallback((state: ScrollState) => {
    if (root.current) root.current.dataset.tone = toneOf(state);
    setStop(state.index < 3 ? 0 : state.index > 3 || state.t > 0 ? 2 : state.local < 0.3 ? 0 : state.local < 0.7 ? 1 : 2);
    setNear(state.index + (state.t > 0.55 ? 1 : 0));
  }, []);
  const scroll = useScrollWorld(root, still, onMove);

  useEffect(() => {
    let live = true;
    const node = canvas.current;
    if (!node) return;
    const family = getComputedStyle(document.body).fontFamily;
    const watcher = new ResizeObserver(() => world.current?.resize());
    // A phone can take its graphics memory back while the page is in the
    // background. Start again on a new canvas.
    const lost = () => {
      setStage("waiting");
      setRun((n) => n + 1);
    };
    node.addEventListener("webglcontextlost", lost);
    (async () => {
      try {
        if (document.hidden) await new Promise((seen) => document.addEventListener("visibilitychange", seen, { once: true }));
        // Asked for up front, so a browser without it never downloads the 3D.
        if (run > 3 || !document.createElement("canvas").getContext("webgl2")) throw new Error("No WebGL");
        const [{ World }] = await Promise.all([import("./world/world"), document.fonts.load(`800 40px ${family}`).catch(() => [])]);
        if (!live) return;
        const made = new World(node, () => scroll.current, matchMedia("(prefers-reduced-motion: reduce)").matches, family);
        world.current = made;
        made.start();
        watcher.observe(node);
        setFont(family);
        setStage("live");
      } catch {
        // No WebGL, or none that lasts: the still island and the same words.
        if (live) setStage("flat");
      }
    })();
    return () => {
      live = false;
      node.removeEventListener("webglcontextlost", lost);
      watcher.disconnect();
      world.current?.dispose();
      world.current = null;
    };
  }, [scroll, run]);

  useEffect(() => world.current?.setReduced(still), [still, stage]);

  // On the island: what they love, plus whatever the night had to fill in,
  // once they've moved on from choosing.
  const chosen = near >= 2 ? [...new Set([...loved, ...night])].join() : loved.join();
  const latest = picks.at(-1);
  useEffect(() => {
    const ids = (chosen ? chosen.split(",") : []) as IdeaId[];
    world.current?.setPlaces(ids, near === 0 && latest?.yes ? latest.id : undefined);
  }, [chosen, latest, near, stage]);
  useEffect(() => world.current?.setStops((nightKey || DEFAULT_NIGHT.join()).split(",") as IdeaId[]), [nightKey, stage]);
  useEffect(() => world.current?.setGift(gift), [gift, stage]);
  useEffect(() => world.current?.setEngraving(words), [words, stage]);
  useEffect(() => {
    if (frames) world.current?.setPhoto(developFrame(frames[own ? 0 : 3], film, 3));
  }, [frames, film, own, stage]);

  // The booth takes its pictures on the walk over.
  useEffect(() => {
    if (near < 3 || stage === "waiting" || taken?.night === nightKey) return;
    let live = true;
    const wait = window.setTimeout(async () => {
      const shots = world.current?.takePhotos() ?? (await framesFromArt([...night, "island"].map((id) => `${art}${id}.webp`)));
      if (live) setTaken({ night: nightKey, frames: shots });
    }, 700);
    return () => {
      live = false;
      window.clearTimeout(wait);
    };
  }, [near, stage, taken, night, nightKey, art]);

  // ——— What people want ———

  const wish = useRef({ id: "", body: "", sent: "", swipes: 0 });
  const send = useCallback(async () => {
    const { body, sent } = wish.current;
    if (!wishes || !body || body === sent) return;
    wish.current.sent = body;
    // keepalive lets the last one finish while the page is closing.
    const ok = await fetch(wishes, { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true })
      .then((answer) => answer.ok, () => false);
    setFailed(!ok);
    if (ok) {
      const words = (JSON.parse(body) as { note: string | null }).note ?? "";
      setSavedNote(words);
      setDraft((now) => (now.trim() === words ? "" : now));
    } else if (wish.current.sent === body) {
      // The next answer, or leaving the page, tries again.
      wish.current.sent = "";
    }
  }, [wishes]);
  useEffect(() => {
    if (picks.length === 0 && !bestPart && !vote && !note) return;
    const held = wish.current;
    held.id ||= crypto.randomUUID();
    held.body = JSON.stringify({ id: held.id, loved, passed, bestPart, gift: vote, note: note || null });
    // Halfway through the deck there's more to come. An answer goes right away.
    const swiping = held.swipes !== picks.length && picks.length < IDEAS.length;
    held.swipes = picks.length;
    const wait = window.setTimeout(send, swiping ? 8000 : 250);
    return () => window.clearTimeout(wait);
  }, [picks, loved, passed, bestPart, vote, note, send]);
  useEffect(() => {
    const leave = () => {
      if (document.hidden) send();
    };
    document.addEventListener("visibilitychange", leave);
    return () => document.removeEventListener("visibilitychange", leave);
  }, [send]);

  // ——— Turning the island by hand ———

  const hold = useRef<{ id: number; x: number; y: number; from: number; far: boolean } | null>(null);
  const onControl = (target: EventTarget) => (target as Element).closest("a, button, input, textarea, label, figure, [data-idea-card], [data-sheet]");
  const grab = (event: PointerEvent) => {
    if (event.button === 0 && !onControl(event.target)) hold.current = { id: event.pointerId, x: event.clientX, y: event.clientY, from: event.clientX, far: false };
  };
  const turn = (event: PointerEvent) => {
    const held = hold.current;
    if (held?.id !== event.pointerId) return;
    if (Math.abs(event.clientX - held.from) > 8) held.far = true;
    if (held.far) world.current?.spin((held.x - event.clientX) * 0.009);
    held.x = event.clientX;
  };
  const letGo = (event: PointerEvent) => {
    const held = hold.current;
    hold.current = null;
    if (event.type === "pointerup" && held?.id === event.pointerId && !held.far && Math.abs(event.clientY - held.y) < 8) {
      if (world.current?.tap(event.clientX, event.clientY)) navigator.vibrate?.(10);
    }
  };

  const goTo = (id: string, share = 0) => {
    const node = document.getElementById(id);
    if (!node) return;
    const top = node.getBoundingClientRect().top + window.scrollY;
    window.scrollTo({ top: top + share * (node.offsetHeight - window.innerHeight), behavior: still ? "auto" : "smooth" });
  };

  /**
   * A phone shares it, a computer downloads it. Where neither works, such as
   * inside Instagram's own browser, it opens large enough to press and hold.
   */
  async function save(picture: HTMLCanvasElement, file: string) {
    const byHand = () => setKeep(picture.toDataURL("image/png"));
    const blob = wishes ? await new Promise<Blob | null>((done) => picture.toBlob(done, "image/png")) : null;
    if (!blob) return byHand();
    if (matchMedia("(pointer: coarse)").matches) {
      const asFile = new File([blob], file, { type: "image/png" });
      if (!navigator.canShare?.({ files: [asFile] })) return byHand();
      // Closing the share sheet is an answer too.
      const settled = await navigator.share({ files: [asFile] }).then(() => true, (error: Error) => error.name === "AbortError");
      if (!settled) byHand();
      return;
    }
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = file;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(link.href), 4000);
  }

  const tip = BEST_PARTS.find((part) => part.id === bestPart)?.tip;

  return (
    <div ref={root} data-tone="day" className="group relative overflow-x-clip text-ink">
      <div aria-hidden className="fixed inset-x-0 top-0 -z-10 h-lvh bg-[linear-gradient(#a9dcff,#dff1ff_52%,#fff3f7)] transition-colors duration-700 group-data-[tone=night]:bg-[linear-gradient(#141b4d,#2c2f78_52%,#5a4796)]">
        <canvas key={run} ref={canvas} className={`block size-full transition-opacity duration-700 ${stage === "live" ? "opacity-100" : "opacity-0"}`} />
        {stage === "flat" ? (
          // eslint-disable-next-line @next/next/no-img-element -- static art; next/image adds an inline style the CSP blocks
          <img src={`${art}island.webp`} alt="" width={1000} height={1000} className={`absolute left-1/2 top-[42%] w-[min(94vw,34rem)] -translate-x-1/2 -translate-y-1/2 transition-opacity duration-500 lg:left-[70%] ${near === 5 ? "opacity-0" : ""}`} />
        ) : null}
      </div>

      <header className="fixed inset-x-0 top-0 z-30 flex items-center justify-between px-5 pt-[max(0.5rem,env(safe-area-inset-top))] transition-colors duration-500 group-data-[tone=night]:text-white sm:px-8 lg:px-[6vw] lg:pt-4">
        {/* Keeps the name readable over whatever the island is doing behind it. */}
        <span aria-hidden className="absolute inset-x-0 top-0 -z-10 h-24 bg-linear-to-b from-white/60 to-transparent transition-opacity duration-500 group-data-[tone=night]:opacity-0" />
        <span aria-hidden className="absolute inset-x-0 top-0 -z-10 h-24 bg-linear-to-b from-[#141b4d]/75 to-transparent opacity-0 transition-opacity duration-500 group-data-[tone=night]:opacity-100" />
        <a href="#build" className="flex min-h-11 items-center text-lg font-black tracking-[-0.02em] outline-none focus-visible:underline">
          Cutely Ask Me
        </a>
        <nav aria-label="Main" className="flex items-center gap-1">
          <a href={`${site}/dashboard`} className={`${quiet} px-2`}>Sign in</a>
        </nav>
      </header>

      <main id="main" onPointerDown={grab} onPointerMove={turn} onPointerUp={letGo} onPointerCancel={letGo} className="touch-pan-y">
        <section id="build" data-scene aria-labelledby="build-title" className={`${scene} ${flight}`}>
          <div data-panel className={`${panel} justify-between lg:max-w-[33rem] lg:justify-center lg:gap-10`}>
            <div className="text-center lg:text-left">
              <h1 id="build-title" className={display}>Build your perfect date.</h1>
              <p className={`${lead} mx-auto mt-3 max-w-[21rem] lg:mx-0 lg:max-w-md`}>Swipe the ideas you love. Each one lands on your island.</p>
            </div>
            <IdeaDeck
              art={art}
              loved={loved}
              passed={passed}
              still={still}
              onChoose={(id, yes) => setPicks((all) => [...all, { id, yes }])}
              onUndo={() => setPicks((all) => all.slice(0, -1))}
              onRestart={() => setPicks([])}
              onDone={() => goTo("reflect")}
            />
          </div>
        </section>

        <section id="reflect" data-scene aria-label="What your picks say" className={`${scene} ${flight}`}>
          <div data-panel className={`${panel} justify-end lg:ml-auto lg:max-w-[33rem] lg:justify-center`}>
            <div className="pb-[9svh] text-center lg:pb-0 lg:text-left">
              <h2 className={title}>{picks.length ? type.title : "Every pick says something."}</h2>
              <p className={`${lead} mx-auto mt-4 max-w-[22rem] lg:mx-0 lg:max-w-md`}>
                {picks.length ? type.body : "Go back up and swipe a few. The island will tell you what kind of date you like."}
              </p>
            </div>
          </div>
          <div data-panel className={`${panel} justify-end lg:ml-auto lg:max-w-[33rem] lg:justify-center`}>
            <div data-sheet className={`${sheet} mx-auto w-full max-w-md p-5 text-center lg:max-w-none lg:p-7 lg:text-left`}>
              <h2 className="text-balance text-3xl font-black leading-[1.05] tracking-[-0.03em] lg:text-4xl">What made your best date so good?</h2>
              <div role="group" aria-label="What made it good" className="mt-4 flex flex-wrap justify-center gap-2 lg:justify-start">
                {BEST_PARTS.map((part) => (
                  <button
                    key={part.id}
                    type="button"
                    aria-pressed={bestPart === part.id}
                    onClick={() => {
                      setBestPart(part.id);
                      world.current?.releaseLantern();
                    }}
                    className={`${chip} px-2.5 text-[0.9rem] max-[379px]:text-[0.83rem] sm:px-4 sm:text-base ${bestPart === part.id ? "bg-pink-strong text-white" : "bg-petal/60 text-ink hover:bg-petal"}`}
                  >
                    {part.label}
                  </button>
                ))}
              </div>
              <p role="status" className="mt-3 flex min-h-13 items-center justify-center text-balance text-lg font-extrabold leading-snug text-pink-strong lg:justify-start">
                {tip ?? ""}
              </p>
              <form
                className="mt-1"
                onSubmit={(event) => {
                  event.preventDefault();
                  const words = draft.trim();
                  if (!words) return;
                  setFailed(false);
                  setNote(words);
                  if (words === note) send();
                  if (!wishes) setDraft("");
                  world.current?.releaseLantern();
                }}
              >
                <label htmlFor="missing" className="block font-extrabold">What&apos;s missing from the island?</label>
                <div className="mt-2 grid grid-cols-[1fr_auto] gap-2">
                  <input id="missing" value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={NOTE_LIMIT} autoComplete="off" enterKeyHint="send" placeholder="Roller skating…" className={`${field} min-w-0`} />
                  <button type="submit" className={`${primary} px-5`}>Send</button>
                </div>
                <p role="status" className="mt-2 min-h-5 text-sm font-bold text-muted">
                  {!note
                    ? "We read these. Leave names out of it."
                    : !wishes
                      ? "Thank you. This preview doesn't save it."
                      : savedNote === note
                        ? `Thank you. “${note}” is on our list.`
                        : failed
                          ? "That didn't go through. Press Send to try again."
                          : "Sending…"}
                </p>
              </form>
            </div>
          </div>
        </section>

        <section id="ask" data-scene aria-labelledby="ask-title" className={`${scene} ${flight}`}>
          <div data-panel className={`${panel} justify-end lg:max-w-[33rem] lg:justify-center`}>
            <AskCard name={name} onName={setName} onYes={() => world.current?.celebrate()} inviteBase={site} />
          </div>
        </section>

        <section id="night" data-scene aria-labelledby="night-title" className={`${scene} ${flight} h-[430svh]`}>
          <div className={`${panel} sticky top-0 h-svh min-h-0 justify-between lg:max-w-[33rem] lg:justify-center lg:gap-8`}>
            <h2 id="night-title" className={`${title} text-center transition-colors duration-500 group-data-[tone=night]:text-white lg:text-left`}>
              {who ? `Your night with ${who}.` : "Here's your night."}
            </h2>
            <Night stops={night} loved={loved} active={stop} onGo={(i) => goTo("night", [0.06, 0.5, 0.94][i])} />
          </div>
        </section>

        <section id="booth" data-scene aria-labelledby="booth-title" className={`${scene} ${flight} text-white`}>
          <div data-panel className={`${panel} lg:max-w-[33rem]`}>
            <Booth
              frames={frames}
              here={near >= BOOTH}
              caption={who ? `me + ${who}` : "you + me"}
              fontFamily={font}
              filter={film}
              onFilter={setFilm}
              onOwnPhotos={setOwn}
              onSave={save}
            />
          </div>
        </section>

        <section id="gift" data-scene aria-labelledby="gift-title" className={`${scene} ${flight} text-white`}>
          <div data-panel className={panel}>
            <Keepsake
              gift={gift}
              words={words}
              vote={vote}
              onGift={setGift}
              onWords={setWords}
              onVote={(id) => {
                setVote(id);
                navigator.vibrate?.(14);
              }}
            />
          </div>
        </section>

        <section id="close" data-scene aria-labelledby="close-title" className={scene}>
          <div data-panel className={`${lastPanel} text-center lg:max-w-[33rem] lg:justify-center lg:text-left`}>
            <h2 id="close-title" className={display}>{who ? `Take ${who} for real.` : "So, who are you taking?"}</h2>
            <p className={`${lead} mx-auto mt-3 max-w-[23rem] lg:mx-0 lg:max-w-md`}>
              You ask, they pick the mood, and you plan it together with real places near you.
            </p>
            <div className="mx-auto mt-6 grid w-full max-w-sm gap-3 lg:mx-0">
              <a href={WAITLIST_URL} className={primary}>Join the waitlist</a>
              <div className="grid grid-cols-2 gap-3">
                <a href={`${site}${DEMO_ASK_PATH}`} className={half}>Try the demo</a>
                <button type="button" disabled={stage !== "live"} onClick={() => world.current && save(world.current.takeIsland(), "my-date-island.png")} className={half}>
                  Save my island
                </button>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="relative bg-white/92 px-5 py-6 text-center text-sm font-semibold text-muted sm:px-8 lg:px-[6vw]">
        <div className="flex flex-col items-center gap-2 sm:flex-row sm:justify-between">
          <p>
            A small project by <a href={BUILDER_URL} className="font-extrabold text-ink underline-offset-4 hover:underline">n8builds.dev</a>.{" "}
            <a href={PORTFOLIO_URL} className="font-extrabold text-ink underline-offset-4 hover:underline">Portfolio</a>
          </p>
          <p>We only email you about launch.</p>
        </div>
      </footer>

      {keep ? (
        <dialog
          ref={(node) => {
            if (node && !node.open) node.showModal();
          }}
          aria-label="Your picture"
          className="fixed inset-0 m-0 flex h-dvh max-h-none w-screen max-w-none flex-col items-center justify-center gap-4 bg-ink/85 p-6 text-white backdrop:bg-transparent"
          onClose={() => setKeep(null)}
          onClick={(event) => {
            if (!(event.target instanceof HTMLImageElement)) setKeep(null);
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- a picture made on this page */}
          <img src={keep} alt="Your picture" className="max-h-[70dvh] rounded-lg" />
          <p className="text-center font-bold">
            <span className="pointer-fine:hidden">Press and hold the picture to save it.</span>
            <span className="hidden pointer-fine:inline">Right-click the picture to save it.</span>
          </p>
          <button type="button" autoFocus className={secondary}>Close</button>
        </dialog>
      ) : null}
    </div>
  );
}

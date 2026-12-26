"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { nowIn } from "@/lib/flow/times";

export type Now = { today: string; minute: number };

export function deviceZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

function everyMinute(changed: () => void) {
  const timer = setInterval(changed, 20_000);
  document.addEventListener("visibilitychange", changed);
  return () => {
    clearInterval(timer);
    document.removeEventListener("visibilitychange", changed);
  };
}

/**
 * The day and minute it is in a time zone. The server's guess is used until the
 * page is live, so both render the same thing first.
 */
export function useNow(timeZone: string | null, guess: Now): Now {
  const read = useCallback(() => {
    const now = nowIn(timeZone ?? deviceZone());
    return `${now.today}|${now.minute}`;
  }, [timeZone]);
  const text = useSyncExternalStore(everyMinute, read, () => `${guess.today}|${guess.minute}`);
  return useMemo(() => {
    const [today, minute] = text.split("|");
    return { today, minute: Number(minute) };
  }, [text]);
}

const listeners = new Set<() => void>();
/** For the demo, and for browsers that refuse storage, like some private windows. */
const spare = new Map<string, string>();
/** What's written in the demo lasts as long as the tab, so it never mixes with something real. */
const isDemo = (key: string) => key.startsWith("demo:");

function listen(changed: () => void) {
  listeners.add(changed);
  // Another tab, with the same card or the same answer.
  window.addEventListener("storage", changed);
  return () => {
    listeners.delete(changed);
    window.removeEventListener("storage", changed);
  };
}

function load(key: string): string | null {
  if (isDemo(key)) return spare.get(key) ?? null;
  try {
    return localStorage.getItem(key) ?? spare.get(key) ?? null;
  } catch {
    return spare.get(key) ?? null;
  }
}

function keepHere(key: string, text: string | null) {
  if (text === null) spare.delete(key);
  else spare.set(key, text);
}

function save(key: string, text: string | null) {
  try {
    if (isDemo(key)) keepHere(key, text);
    else {
      if (text === null) localStorage.removeItem(key);
      else localStorage.setItem(key, text);
      spare.delete(key);
    }
  } catch {
    keepHere(key, text);
  }
  listeners.forEach((changed) => changed());
}

/** True once for every key on this phone. */
export function firstTime(key: string): boolean {
  if (load(key) !== null) return false;
  save(key, "1");
  return true;
}

/** What's saved under a key right now, or null. For code outside a screen. */
export function readDraft<T>(key: string, check: (saved: unknown) => T): T | null {
  const text = load(key);
  if (text === null) return null;
  try {
    return check(JSON.parse(text));
  } catch {
    return null;
  }
}

export function keepDraft(key: string, draft: unknown) {
  save(key, JSON.stringify(draft));
}

/**
 * Answers that survive a reload, a phone call and signing in. They stay on this
 * device. Without a key they last as long as the screen.
 *
 * `check` turns whatever was saved back into something safe to use. To change part of
 * it, set it with a function, so two changes at once don't undo each other.
 */
export function useDraft<T>(key: string | null, initial: T, check: (saved: unknown) => T) {
  const text = useSyncExternalStore(
    listen,
    () => (key ? load(key) : null),
    () => null,
  );
  const [held, setHeld] = useState(initial);
  const saved = useMemo(() => {
    if (text === null) return null;
    try {
      return check(JSON.parse(text));
    } catch {
      return null;
    }
  }, [check, text]);
  const value = key ? (saved ?? initial) : held;

  const set = useCallback(
    (next: T | ((latest: T) => T)) => {
      const after = (latest: T) => (next instanceof Function ? next(latest) : next);
      if (key) keepDraft(key, after(readDraft(key, check) ?? initial));
      else setHeld(after);
    },
    [check, initial, key],
  );
  const clear = useCallback(() => {
    if (key) save(key, null);
  }, [key]);
  return [value, set, clear] as const;
}

const moves = new Set<() => void>();

function onMove(changed: () => void) {
  moves.add(changed);
  window.addEventListener("popstate", changed);
  window.addEventListener("hashchange", changed);
  return () => {
    moves.delete(changed);
    window.removeEventListener("popstate", changed);
    window.removeEventListener("hashchange", changed);
  };
}

const moved = () => moves.forEach((changed) => changed());

type Entry = { key: string; url: string | null };
/** The browser's own list of pages. Safari only has it since 26.2. */
type WithPages = {
  navigation?: {
    currentEntry: { index: number } | null;
    entries(): Entry[];
    traverseTo(key: string): { committed: Promise<unknown>; finished: Promise<unknown> };
  };
};

/** The steps of this same page before this one, the last one first. Null when the browser can't tell. */
function stepsBefore(): Entry[] | null {
  const { navigation } = window as WithPages;
  if (!navigation?.currentEntry) return null;
  const found: Entry[] = [];
  for (const entry of navigation.entries().slice(0, navigation.currentEntry.index).reverse()) {
    if (!entry.url || new URL(entry.url).pathname !== window.location.pathname) break;
    found.push(entry);
  }
  return found;
}

/** How many there are, for browsers that can't tell. It's gone once Next refreshes the page. */
const depth = (): number => window.history.state?.steps ?? 0;

function rename(address: string) {
  window.history.replaceState({ steps: depth() }, "", address);
  moved();
}

function goBackTo({ key }: Entry, then = () => {}) {
  const arrived = () => {
    then();
    // The browser scrolls to where that step was left. What they're looking at starts at the top.
    requestAnimationFrame(() => window.scrollTo(0, 0));
  };
  window.addEventListener("popstate", arrived, { once: true });
  const { committed, finished } = (window as WithPages).navigation!.traverseTo(key);
  // They can go somewhere else before it's there.
  for (const way of [committed, finished]) way.catch(() => window.removeEventListener("popstate", arrived));
}

/** Makes the address say which screen this is: back to where that screen was, or else in place of what it says now. */
function settle(step: string) {
  const { href } = new URL(`#${step}`, window.location.href);
  const there = stepsBefore()?.find(({ url }) => url === href);
  if (there) goBackTo(there);
  else rename(`#${step}`);
}

const asTrail = <S extends string>(saved: unknown) => saved as readonly S[];

/**
 * Which screen of a flow is showing. On a real page each screen gets its own
 * step in the browser's history, so the phone's back gesture goes one screen
 * back instead of leaving. The demo has two phones on one page, so there it
 * stays out of the address, and is kept with the draft.
 */
export function useSteps<S extends string>(
  steps: readonly [S, ...S[]],
  {
    fits,
    before = {},
    home = steps[0],
    inAddress,
    draftKey,
  }: {
    /** The screen they can be on, with what's filled in so far. */
    fits: (wanted: S) => S;
    /** What comes before a screen, when that isn't the one before it in the list. */
    before?: Partial<Record<S, S>>;
    /** The screen the bare address opens on. */
    home?: S;
    inAddress: boolean;
    draftKey: string | null;
  },
) {
  const hash = useSyncExternalStore(
    onMove,
    () => window.location.hash.slice(1),
    () => "",
  );
  const [start] = useState<readonly S[]>([home]);
  const [trail, setTrail] = useDraft<readonly S[]>(inAddress ? null : draftKey && `${draftKey}:trail`, start, asTrail);
  const wanted = inAddress ? (steps.find((name) => name === hash) ?? home) : trail[trail.length - 1];
  const step = fits(wanted);

  // Otherwise the next letter they type could take them to the screen that's still in the address.
  useEffect(() => {
    if (step === wanted) return;
    if (inAddress) settle(step);
    else setTrail((now) => [...now.slice(0, now.includes(step) ? now.lastIndexOf(step) : -1), step]);
  }, [inAddress, setTrail, step, wanted]);

  const go = (next: S) => {
    if (!inAddress) return setTrail((now) => [...now, next]);
    // The bare address can open on another screen next time, so this one gets its name first.
    if (!window.location.hash) rename(`#${step}`);
    window.history.pushState({ steps: depth() + 1 }, "", `#${next}`);
    moved();
  };

  const back = () => {
    const previous = before[step] ?? steps[Math.max(0, steps.indexOf(step) - 1)];
    if (!inAddress) return setTrail((now) => (now.length > 1 ? now.slice(0, -1) : [previous]));
    if ((stepsBefore()?.length ?? depth()) > 0) window.history.back();
    // They opened the page here, so there's nothing of ours to go back to.
    else settle(previous);
  };

  return { step, go, back };
}

/** For a page that has no steps, or none anymore: takes them out of the address, so going back leaves the page. */
export function useNoSteps(none: boolean) {
  const hash = useSyncExternalStore(onMove, () => window.location.hash, () => "");
  useEffect(() => {
    if (!none || !hash) return;
    const clean = () => rename(window.location.pathname + window.location.search);
    const first = stepsBefore()?.at(-1);
    if (first) goBackTo(first, clean);
    else clean();
  }, [hash, none]);
}

/** What went wrong on this screen. It doesn't follow them to the next one. */
export function useTrouble(screen: string) {
  const [trouble, setTrouble] = useState<{ on: string; text: string } | null>(null);
  if (trouble && trouble.on !== screen) setTrouble(null);
  const tell = (text: string | null) => setTrouble(text === null ? null : { on: screen, text });
  return [trouble?.on === screen ? trouble.text : null, tell] as const;
}

const never = () => () => {};

/** A page of ours in full, for a text or a calendar. Only the browser knows which site it's on. */
export function useAddress(path: string): string {
  return useSyncExternalStore(never, () => new URL(path, window.location.origin).href, () => path);
}

const LOOK_AGAIN_AFTER = 60_000;

/**
 * Asks the server for news while they wait: when they come back to the page, and once a
 * minute. When something was done here that the page hasn't heard back about, it starts
 * right away and slows down from there. One look isn't enough for that: Next drops it
 * when the address changes before the answer is in.
 */
export function useFresh(waiting: boolean, behind = false) {
  const router = useRouter();
  useEffect(() => {
    if (!waiting && !behind) return;
    const look = () => {
      // Without a connection Next loads the page again, and that's the browser's page about being offline.
      if (document.visibilityState === "visible" && navigator.onLine) router.refresh();
    };
    let pause = behind ? 300 : LOOK_AGAIN_AFTER;
    let timer: ReturnType<typeof setTimeout>;
    const later = () => {
      timer = setTimeout(() => {
        look();
        pause = Math.min(pause * 2, LOOK_AGAIN_AFTER);
        later();
      }, pause);
    };
    later();
    document.addEventListener("visibilitychange", look);
    return () => {
      document.removeEventListener("visibilitychange", look);
      clearTimeout(timer);
    };
  }, [behind, router, waiting]);
}

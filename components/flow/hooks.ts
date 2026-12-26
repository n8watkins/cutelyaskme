"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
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
/** For browsers that refuse storage, like some private windows. */
const spare = new Map<string, string>();

function listen(changed: () => void) {
  listeners.add(changed);
  return () => {
    listeners.delete(changed);
  };
}

function load(key: string): string | null {
  try {
    return localStorage.getItem(key) ?? spare.get(key) ?? null;
  } catch {
    return spare.get(key) ?? null;
  }
}

function save(key: string, text: string | null) {
  try {
    if (text === null) localStorage.removeItem(key);
    else localStorage.setItem(key, text);
    spare.delete(key);
  } catch {
    if (text === null) spare.delete(key);
    else spare.set(key, text);
  }
  listeners.forEach((changed) => changed());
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
 * device. Without a key they last as long as the screen, which is what the demo
 * wants.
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

/**
 * Which screen of a flow is showing. On a real page each screen gets its own
 * step in the browser's history, so the phone's back gesture goes one screen
 * back instead of leaving. The demo has two phones on one page, so there it
 * stays out of the address.
 *
 * `home` is the screen the bare address opens on.
 */
export function useSteps<S extends string>(steps: readonly [S, ...S[]], inAddress: boolean, home: S = steps[0]) {
  const hash = useSyncExternalStore(
    onMove,
    () => window.location.hash.slice(1),
    () => "",
  );
  const [trail, setTrail] = useState<readonly S[]>([home]);
  const pushed = useRef(0);
  const step = inAddress ? (steps.find((name) => name === hash) ?? home) : trail[trail.length - 1];
  const address = useCallback((to: S) => (to === home ? window.location.pathname : `#${to}`), [home]);

  const go = useCallback(
    (next: S) => {
      if (!inAddress) {
        setTrail((now) => [...now, next]);
        return;
      }
      window.history.pushState(null, "", address(next));
      pushed.current += 1;
      moves.forEach((changed) => changed());
    },
    [address, inAddress],
  );

  const back = useCallback(() => {
    // They opened the page here, so there's nothing of ours to go back to.
    const before = steps[Math.max(0, steps.indexOf(step) - 1)];
    if (!inAddress) {
      setTrail((now) => (now.length > 1 ? now.slice(0, -1) : [before]));
    } else if (pushed.current > 0) {
      pushed.current -= 1;
      window.history.back();
    } else {
      window.history.replaceState(null, "", address(before));
      moves.forEach((changed) => changed());
    }
  }, [address, inAddress, step, steps]);

  return { step, go, back };
}

const never = () => () => {};

/** A page of ours in full, for a text or a calendar. Only the browser knows which site it's on. */
export function useAddress(path: string): string {
  return useSyncExternalStore(never, () => new URL(path, window.location.origin).href, () => path);
}

const LOOK_AGAIN_AFTER = 60_000;

/** Asks the server for news while they wait: when they come back to the page, and once a minute. */
export function useFresh(waiting: boolean) {
  const router = useRouter();
  useEffect(() => {
    if (!waiting) return;
    const look = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    document.addEventListener("visibilitychange", look);
    const timer = setInterval(look, LOOK_AGAIN_AFTER);
    return () => {
      document.removeEventListener("visibilitychange", look);
      clearInterval(timer);
    };
  }, [router, waiting]);
}

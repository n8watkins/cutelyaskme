"use client";

import { useEffect, useId, useRef, useState } from "react";
import { findAreas, type Area } from "@/lib/areas";
import { REACHES, type Reach } from "@/lib/flow/types";
import { REACH_NAMES } from "@/lib/flow/words";
import type { LatLng } from "@/lib/geo";
import { Icon } from "./icons";
import { Pick, Radio } from "./ui";

/** Finds areas that aren't on our own list. Left out in the demo. */
export type AreaSearch = (query: { typed: string } | LatLng) => Promise<Area[]>;

const LOOK_UP_AFTER = 350;

/** Which part of town someone is coming from. A neighborhood is as precise as it gets. */
export function AreaPicker({
  label,
  value,
  onChange,
  search,
  locate,
}: {
  label: string;
  value: Area | null;
  onChange: (area: Area | null) => void;
  search?: AreaSearch;
  /** Turns where the phone is into an area. Left out where there's no way to ask. */
  locate?: (point: LatLng) => Promise<Area | null>;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [typed, setTyped] = useState("");
  const [elsewhere, setElsewhere] = useState<{ typed: string; areas: Area[] } | null>(null);
  const [state, setState] = useState<"" | "locating" | "refused">("");
  const words = typed.trim();
  const known = findAreas(words);

  // Our own list answers right away. Only ask the server about places it doesn't have.
  const ask = search && words.length >= 3 && known.length === 0 ? words : null;
  useEffect(() => {
    if (!ask || !search) return;
    let current = true;
    const timer = setTimeout(async () => {
      const areas = await search({ typed: ask }).catch(() => []);
      if (current) setElsewhere({ typed: ask, areas });
    }, LOOK_UP_AFTER);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [ask, search]);
  const found = known.length > 0 ? known : elsewhere && elsewhere.typed === ask ? elsewhere.areas : null;

  if (value) {
    return (
      <div className="paper flex min-h-14 items-center gap-3 rounded-lg py-2 pl-4 pr-2">
        <Icon name="pin" className="h-6 w-6 text-[var(--main)]" />
        <span className="min-w-0 flex-1">
          <span className="sr-only">{label}: </span>
          <span className="block truncate text-lg font-black">{value.label}</span>
        </span>
        <Pick
          on={false}
          onClick={() => {
            onChange(null);
            requestAnimationFrame(() => input.current?.focus());
          }}
        >
          Change
        </Pick>
      </div>
    );
  }

  const choose = (area: Area) => {
    setTyped("");
    setState("");
    onChange(area);
  };

  return (
    <div>
      <div className="relative">
        <label htmlFor={id} className="sr-only">
          {label}
        </label>
        <Icon name="pin" className="pointer-events-none absolute left-4 top-1/2 h-6 w-6 -translate-y-1/2 text-[var(--faint)]" />
        <input
          ref={input}
          id={id}
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && found?.[0]) choose(found[0]);
          }}
          placeholder="Neighborhood or city"
          autoComplete="off"
          autoCapitalize="words"
          spellCheck={false}
          enterKeyHint="done"
          maxLength={60}
          className="field paper h-14 w-full rounded-full pl-13 pr-4 text-lg font-bold"
        />
      </div>

      <div aria-live="polite">
        {words && found?.length === 0 ? (
          <p className="mt-3 font-bold text-[var(--soft)]">We don&apos;t know that one. Try the nearest bigger place.</p>
        ) : null}
        {state === "refused" ? (
          <p className="mt-3 font-bold text-[var(--soft)]">Your phone didn&apos;t share where you are. Typing it works too.</p>
        ) : null}
      </div>
      {found && found.length > 0 ? (
        <ul className="mt-4 flex flex-wrap gap-3">
          {found.map((area) => (
            <li key={`${area.label}${area.lat}`}>
              <Pick on={false} onClick={() => choose(area)}>
                {area.label}
              </Pick>
            </li>
          ))}
        </ul>
      ) : !words && locate ? (
        <Pick
          on={false}
          className="mt-4"
          disabled={state === "locating"}
          onClick={() => {
            setState("locating");
            navigator.geolocation.getCurrentPosition(
              async ({ coords }) => {
                const area = await locate({ lat: coords.latitude, lng: coords.longitude }).catch(() => null);
                if (area) choose(area);
                else setState("refused");
              },
              () => setState("refused"),
              { maximumAge: 600_000, timeout: 10_000 },
            );
          }}
        >
          <Icon name="here" className="h-5 w-5" />
          {state === "locating" ? "Finding you" : "Use where I am"}
        </Pick>
      ) : null}
    </div>
  );
}

/** How long a trip is still fine. */
export function ReachPicker({ value, onChange }: { value: Reach; onChange: (reach: Reach) => void }) {
  const name = useId();
  return (
    <fieldset className="mt-8">
      <legend className="text-xl font-black">How far would you go?</legend>
      <div className="mt-3 grid grid-cols-4 gap-2.5">
        {REACHES.map((reach) => (
          <Radio
            key={reach}
            name={name}
            on={reach === value}
            onPick={() => onChange(reach)}
            className="grid min-h-12 place-items-center rounded-full px-1 text-[0.98rem] font-extrabold"
          >
            {REACH_NAMES[reach]}
          </Radio>
        ))}
      </div>
    </fieldset>
  );
}

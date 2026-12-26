"use client";

import { useId, useRef, useState } from "react";
import { findAreas, isAroundLosAngeles, type Area } from "@/lib/areas";
import { REACHES, type Reach } from "@/lib/flow/types";
import { REACH_NAMES } from "@/lib/flow/words";
import { haversineMiles, type LatLng } from "@/lib/geo";
import { Icon } from "./icons";
import { Pick, QuietButton, Radio } from "./ui";

/** Finds areas that aren't on our own list. Left out in the demo. */
export type AreaSearch = (query: { typed: string } | LatLng) => Promise<Area[]>;

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : "That didn't work. Try again in a moment.";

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
  const [looking, setLooking] = useState<string | null>(null);
  const [lookedUp, setLookedUp] = useState<{ typed: string; areas: Area[] } | null>(null);
  const [locating, setLocating] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  if (value) {
    const [name, ...city] = value.label.split(", ");
    const around = isAroundLosAngeles(value) ? "Los Angeles area" : city.join(", ");
    return (
      <div className="paper flex min-h-14 items-center gap-3 rounded-lg py-2 pl-4 pr-2">
        <Icon name="pin" className="h-6 w-6 text-[var(--main)]" />
        <span className="min-w-0 flex-1">
          <span className="sr-only">{label}: </span>
          <span className="block truncate text-lg font-black leading-tight">{name}</span>
          {around ? <span className="block truncate text-sm font-bold text-[var(--faint)]">{around}</span> : null}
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

  const words = typed.trim();
  // Our own list is around Los Angeles and answers with every letter. The free map
  // behind `search` doesn't allow that, so anywhere else is looked up when they say
  // so. That's always on offer: there's a Fairfax and a Glendale in other states too.
  const near = findAreas(words);
  const answer = lookedUp?.typed === words ? lookedUp.areas : null;
  const elsewhere = answer?.filter((area) => near.every((known) => haversineMiles(known, area) > 3)) ?? [];
  const enough = words.length >= 3;
  const canLookUp = search && enough && !answer;
  const nothing = enough && !canLookUp && elsewhere.length === 0 && (answer || near.length === 0);

  const choose = (area: Area) => {
    setTyped("");
    setNote(null);
    onChange(area);
  };
  const lookUp = async () => {
    if (!search || looking === words) return;
    setLooking(words);
    setNote(null);
    try {
      setLookedUp({ typed: words, areas: await search({ typed: words }) });
    } catch (error) {
      setNote(messageOf(error));
    }
    setLooking(null);
  };
  const locateMe = (whereabouts: (point: LatLng) => Promise<Area | null>) => {
    setLocating(true);
    setNote(null);
    navigator.geolocation.getCurrentPosition(
      async ({ coords }) => {
        try {
          const area = await whereabouts({ lat: coords.latitude, lng: coords.longitude });
          if (area) choose(area);
          else setNote("We don't have a name for around there. Typing it works too.");
        } catch (error) {
          setNote(messageOf(error));
        }
        setLocating(false);
      },
      () => {
        setNote("Your phone didn't share where you are. Typing it works too.");
        setLocating(false);
      },
      { maximumAge: 600_000, timeout: 10_000 },
    );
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
          onChange={(event) => {
            setTyped(event.target.value);
            setNote(null);
          }}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            const [first] = [...near, ...elsewhere];
            if (first) choose(first);
            else if (canLookUp) lookUp();
          }}
          placeholder="Neighborhood or city"
          autoComplete="off"
          autoCapitalize="words"
          spellCheck={false}
          enterKeyHint="search"
          maxLength={60}
          className="field paper h-14 w-full rounded-full pl-13 pr-4 text-lg font-bold"
        />
      </div>

      <Names title={search ? "Around Los Angeles" : null} areas={near} onPick={choose} />
      <Names title={near.length > 0 ? "Somewhere else" : null} areas={elsewhere} onPick={choose} />
      {canLookUp && near.length > 0 ? (
        <div className="-ml-4 mt-2 w-fit">
          <QuietButton disabled={looking === words} onClick={lookUp}>
            {looking === words ? "Looking it up" : "Somewhere else? Look it up"}
          </QuietButton>
        </div>
      ) : canLookUp ? (
        <Pick on={false} className="mt-4 max-w-full" disabled={looking === words} onClick={lookUp}>
          <span className="truncate">{looking === words ? "Looking it up" : `Look up ${words}`}</span>
        </Pick>
      ) : !words && locate ? (
        <Pick on={false} className="mt-4" disabled={locating} onClick={() => locateMe(locate)}>
          <Icon name="here" className="h-5 w-5" />
          {locating ? "Finding you" : "Use where I am"}
        </Pick>
      ) : null}
      <p aria-live="polite" className="mt-3 font-bold text-[var(--soft)] empty:mt-0">
        {note ??
          (nothing
            ? `We don't know ${near.length > 0 ? "another" : "that"} one. Try the nearest bigger place.`
            : null)}
      </p>
    </div>
  );
}

/** Areas to choose from, with a title when there are two kinds. */
function Names({ title, areas, onPick }: { title: string | null; areas: Area[]; onPick: (area: Area) => void }) {
  if (areas.length === 0) return null;
  return (
    <div className="mt-4">
      {title ? <h2 className="mb-2 font-black">{title}</h2> : null}
      <ul className="flex flex-wrap gap-3">
        {areas.map((area) => (
          <li key={`${area.label}${area.lat}`}>
            <Pick on={false} onClick={() => onPick(area)}>
              {area.label}
            </Pick>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** How long a trip is still fine. */
export function ReachPicker({ value, onChange }: { value: Reach; onChange: (reach: Reach) => void }) {
  const name = useId();
  return (
    <fieldset className="mt-8">
      <legend className="text-xl font-black">How far would you go?</legend>
      <div className="mt-3 grid grid-cols-4 gap-2.5 max-[350px]:grid-cols-2">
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

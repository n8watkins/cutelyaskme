"use client";

import { useId } from "react";
import { looksFor, type LookId } from "@/lib/looks";
import { Sticker } from "./Sticker";
import { Radio } from "./ui";

/** Every look as a round sticker of its own desk. Picking one dresses the whole ask. */
export function LookPicker({ today, value, onChange }: { today: string; value: LookId; onChange: (look: LookId) => void }) {
  const name = useId();
  // min-w-0: a fieldset is as wide as what's in it unless told otherwise, and this row scrolls.
  return (
    <fieldset className="min-w-0">
      <legend className="sr-only">Pick a look</legend>
      <div className="no-scrollbar -mx-5 flex gap-3.5 overflow-x-auto px-5 pb-3 pt-1.5">
        {looksFor(today).map((look) => (
          <Radio
            key={look.id}
            name={name}
            on={look.id === value}
            onPick={() => onChange(look.id)}
            className="look grid h-15 w-15 shrink-0 place-items-center rounded-full"
          >
            <span className="sr-only">{look.name}</span>
            <span data-look={look.id} className="swatch grid h-full w-full place-items-center rounded-full bg-[var(--desk)]">
              <Sticker id="ask" look={look.id} className="max-w-[3.1rem]" />
            </span>
          </Radio>
        ))}
      </div>
    </fieldset>
  );
}

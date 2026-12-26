"use client";

import { useEffectEvent, useId, useLayoutEffect, type ReactNode, type RefObject } from "react";
import { getLook, type LookId } from "@/lib/looks";
import { Sticker } from "./Sticker";

function Card({ look, top, bottom }: { look: LookId; top: ReactNode; bottom: ReactNode }) {
  return (
    <div className="scallop-shadow mx-auto w-full max-w-[380px]">
      <div className="scallop px-7 pb-8 pt-7 text-center">
        {top}
        <Sticker id="ask" look={look} className="mx-auto -my-5 max-w-[215px]" />
        <p className="flow-name text-balance text-[1.95rem] leading-[1.06]">{getLook(look).question}</p>
        {bottom}
      </div>
    </div>
  );
}

const line = "flow-name flex items-baseline justify-center gap-2 text-2xl";

/** The ask, the way the person who gets it sees it. */
export function AskCard({ look, to, from }: { look: LookId; to: string; from: string }) {
  return (
    <Card
      look={look}
      top={<p className={line}>{to},</p>}
      bottom={<p className="mt-4 text-lg font-extrabold text-[var(--faint)]">from {from}</p>}
    />
  );
}

/** The same card while it's being written. The two names are the only blanks. */
export function AskForm({
  look,
  to,
  from,
  onTo,
  onFrom,
  toRef,
  fromRef,
}: {
  look: LookId;
  to: string;
  from: string;
  onTo: (name: string) => void;
  onFrom: (name: string) => void;
  toRef: RefObject<HTMLInputElement | null>;
  fromRef: RefObject<HTMLInputElement | null>;
}) {
  return (
    <Card
      look={look}
      top={<Blank label="To" hint="their name" value={to} onChange={onTo} inputRef={toRef} next={fromRef} />}
      bottom={
        <div className="mt-4">
          <Blank label="From" hint="your name" value={from} onChange={onFrom} inputRef={fromRef} own />
        </div>
      }
    />
  );
}

function Blank({
  label,
  hint,
  value,
  onChange,
  inputRef,
  next,
  own = false,
}: {
  label: string;
  hint: string;
  value: string;
  onChange: (name: string) => void;
  inputRef: RefObject<HTMLInputElement | null>;
  next?: RefObject<HTMLInputElement | null>;
  own?: boolean;
}) {
  const id = useId();
  // On a slow connection someone can write a name before the page is live. Keep it.
  const takeOver = useEffectEvent(() => {
    const written = inputRef.current?.value;
    if (written && written !== value) onChange(written);
  });
  useLayoutEffect(() => takeOver(), []);

  return (
    <div className={line}>
      <label htmlFor={id} className="text-xl text-[var(--faint)]">
        {label}
      </label>
      <input
        ref={inputRef}
        id={id}
        value={value}
        placeholder={hint}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Enter") return;
          event.preventDefault();
          if (next) next.current?.focus();
          else event.currentTarget.blur();
        }}
        maxLength={40}
        autoComplete={own ? "given-name" : "off"}
        autoCapitalize="words"
        enterKeyHint={next ? "next" : "done"}
        spellCheck={false}
        dir="auto"
        className={`write-in min-h-11 min-w-0 px-1 text-center ${value.length > 11 ? "w-56 text-lg" : "w-40 text-2xl"}`}
      />
    </div>
  );
}

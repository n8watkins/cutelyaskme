"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { FILTERS, SHEET, developFrames, printSheet, squareFrom, type FilterId } from "./photos";
import { chip, legible, primary, quiet, title } from "./ui";

type BoothProps = {
  /** Four frames of the night they planned, once the island has taken them. */
  frames: readonly HTMLCanvasElement[] | null;
  /** Set while the booth is on screen. */
  here: boolean;
  caption: string;
  fontFamily: string;
  filter: FilterId;
  onFilter: (id: FilterId) => void;
  /** How many of the frames are the visitor's own photos. */
  own: number;
  onOwnPhotos: (added: HTMLCanvasElement[]) => void;
  onClear: () => void;
  onSave: (picture: HTMLCanvasElement, name: string) => void;
};

export function Booth({ frames, here, caption, fontFamily, filter, onFilter, own, onOwnPhotos, onClear, onSave }: BoothProps) {
  const sheet = useRef<HTMLCanvasElement>(null);
  const chooser = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState("");
  const [printed, setPrinted] = useState(false);
  // Goes up when the photos come out, so one that is still opening then stays out too.
  const cleared = useRef(0);

  // Kept apart from the printing, so a name being typed doesn't develop the film again for every letter.
  const developed = useMemo(() => frames && developFrames(frames, filter), [frames, filter]);
  useEffect(() => {
    if (developed && sheet.current) printSheet(sheet.current, developed, filter, caption, fontFamily);
  }, [developed, filter, caption, fontFamily]);

  // Prints once, the first time the booth is in view.
  const ready = Boolean(frames) && (here || printed);
  if (ready && !printed) setPrinted(true);

  async function add(files: FileList | null) {
    if (!files?.length) return;
    const before = cleared.current;
    try {
      const added = await Promise.all([...files].slice(0, 4).map(squareFrom));
      if (cleared.current !== before) return;
      onOwnPhotos(added);
      setProblem("");
    } catch {
      if (cleared.current === before) setProblem("That file didn't open. Try a JPEG or PNG.");
    }
  }

  return (
    <div className="flex flex-1 flex-col lg:justify-center lg:gap-8">
      <h2 id="booth-title" className={`${title} ${legible} text-center lg:text-left`}>Keep the proof.</h2>
      <div className="min-h-[22svh] flex-1 lg:hidden" />
      <div className="relative mx-auto h-[36svh] max-h-[30rem] min-h-[224px] w-fit lg:mx-0 lg:h-[42svh]">
        <div aria-hidden className="absolute inset-x-[-8px] top-0 z-10 h-2.5 rounded-full bg-[#3a1530] shadow-[0_2px_0_rgba(255,255,255,0.18)]" />
        <div className="h-full px-3 pb-4 [clip-path:inset(4px_-80px_-80px_-80px)]">
          <canvas
            ref={sheet}
            role="img"
            aria-label={`Four photo booth frames from your night, captioned ${caption}`}
            width={SHEET.width}
            height={SHEET.height}
            className={`h-full w-auto rounded-[6px] shadow-[0_18px_40px_rgba(10,5,30,0.45)] transition-transform duration-[1900ms] ease-[steps(14,end)] ${ready ? "translate-y-0" : "-translate-y-[104%]"}`}
          />
        </div>
      </div>
      <div className="mt-3 lg:mt-0">
        <div role="group" aria-label="Film" className="-mx-5 flex snap-x gap-2 overflow-x-auto px-5 py-1.5 [scrollbar-width:none] sm:justify-center lg:mx-0 lg:flex-wrap lg:justify-start lg:px-0">
          {FILTERS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              aria-pressed={filter === id}
              onClick={() => onFilter(id)}
              className={`${chip} shrink-0 snap-center px-4 ${filter === id ? "bg-white text-ink" : "bg-[#3b3a7d] text-white hover:bg-[#4c4b95]"}`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="mx-auto mt-3 grid max-w-md grid-cols-2 gap-3 lg:mx-0">
          <button
            type="button"
            disabled={!frames}
            onClick={() => sheet.current && onSave(sheet.current, "our-night.png")}
            className={`${primary} px-4 max-[359px]:text-base`}
          >
            Save print
          </button>
          <label className="inline-flex min-h-14 cursor-pointer items-center justify-center rounded-full bg-white px-2 text-lg font-extrabold text-ink max-[359px]:text-base transition active:scale-[0.97] has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-pink">
            Use my photos
            <input
              ref={chooser}
              type="file"
              accept="image/*"
              multiple
              className="sr-only"
              onChange={(event) => {
                add(event.target.files);
                // So the same photo can be chosen again.
                event.target.value = "";
              }}
            />
          </label>
        </div>
        <div className="mt-1 flex min-h-11 flex-wrap items-center justify-center gap-x-3 text-center text-sm font-bold text-white/85 lg:justify-start">
          <p role="status">{problem || (own ? `${own} of 4 ${own === 1 ? "is" : "are"} yours.` : "Up to four. They stay on this device.")}</p>
          {own ? (
            <button
              type="button"
              onClick={() => {
                cleared.current += 1;
                setProblem("");
                onClear();
                // This button goes away now, so its focus goes back to choosing.
                chooser.current?.focus({ preventScroll: true });
              }}
              className={`${quiet} px-2 text-white`}
            >
              Remove my photos
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

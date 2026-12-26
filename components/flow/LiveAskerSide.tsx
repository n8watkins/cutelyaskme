"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { callOff, lookUpAreas, makePlans, Refused, setDate } from "@/lib/flow/api";
import type { AskerView } from "@/lib/flow/views";
import type { LatLng } from "@/lib/geo";
import { AskerSide } from "./AskerSide";
import { useAddress, useFresh, type Now } from "./hooks";

/** /ask/[id]: the ask, on the phone of whoever sent it. */
export function LiveAskerSide({ view, guess }: { view: AskerView; guess: Now }) {
  const router = useRouter();
  const link = useAddress(`/invite/${view.token}`);
  /** The last thing done here: plans made, and when that was, or the date set or called off. */
  const [did, setDid] = useState<{ plans: string } | "set" | "off" | null>(null);
  const behind =
    did === "off"
      ? view.state !== "off"
      : view.state === "yes" && (did === "set" || (did !== null && (view.made?.at ?? "") < did.plans));
  // "Their answer shows up right here."
  useFresh(view.state === "waiting", behind);

  const ask = async <T,>(answer: Promise<T>): Promise<T> => {
    try {
      return await answer;
    } catch (error) {
      if (error instanceof Refused) {
        // Signed out in the meantime: loading the page again has them sign in, and keeps what's filled in.
        if (error.status === 401) window.location.reload();
        // It's further along than this screen: by another tab, or by a tap whose answer got lost.
        if (error.status === 409) router.refresh();
      }
      throw error;
    }
  };

  return (
    <AskerSide
      view={view}
      guess={guess}
      link={link}
      draftKey={`cutely:half:${view.id}`}
      inAddress
      api={{
        plan: async (half) => {
          const made = await ask(makePlans(view.id, half));
          setDid({ plans: made.at });
          return made;
        },
        set: async (choice, mode) => {
          await ask(setDate(view.id, choice, mode));
          setDid("set");
        },
        callOff: async () => {
          await ask(callOff(view.planId!));
          setDid("off");
        },
        search: (query) => lookUpAreas(query),
        locate: async (point: LatLng) => (await lookUpAreas(point))[0] ?? null,
      }}
    />
  );
}

"use client";

import { useRouter } from "next/navigation";
import { callOff, lookUpAreas, makePlans, Refused, setDate } from "@/lib/flow/api";
import type { AskerView } from "@/lib/flow/views";
import type { LatLng } from "@/lib/geo";
import { AskerSide } from "./AskerSide";
import { useAddress, useFresh, type Now } from "./hooks";

/** /ask/[id]: the ask, on the phone of whoever sent it. */
export function LiveAskerSide({ view, guess }: { view: AskerView; guess: Now }) {
  const router = useRouter();
  const link = useAddress(`/invite/${view.token}`);
  // "Their answer shows up right here."
  useFresh(view.state === "waiting");
  return (
    <AskerSide
      view={view}
      guess={guess}
      link={link}
      draftKey={`cutely:half:${view.id}`}
      inAddress
      api={{
        plan: (half) => signedIn(makePlans(view.id, half)),
        set: async (choice, mode) => {
          await signedIn(setDate(view.id, choice, mode));
          router.refresh();
        },
        callOff: async () => {
          await signedIn(callOff(view.planId!));
          router.refresh();
        },
        search: (query) => lookUpAreas(query),
        locate: async (point: LatLng) => (await lookUpAreas(point))[0] ?? null,
      }}
    />
  );
}

/** Signed out in the meantime: loading the page again has them sign in, and keeps what's filled in. */
async function signedIn<T>(answer: Promise<T>): Promise<T> {
  try {
    return await answer;
  } catch (error) {
    if (error instanceof Refused && error.status === 401) window.location.reload();
    throw error;
  }
}

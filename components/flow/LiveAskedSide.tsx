"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { lookUpAreas, Refused, sendNo, sendYes } from "@/lib/flow/api";
import type { AskedView } from "@/lib/flow/views";
import type { LatLng } from "@/lib/geo";
import { AskedSide } from "./AskedSide";
import { useAddress, useFresh, type Now } from "./hooks";

/** /invite/[token]: the link, for whoever was asked. */
export function LiveAskedSide({ view, guess }: { view: AskedView; guess: Now }) {
  const router = useRouter();
  const link = useAddress(`/invite/${view.token}`);
  const [answered, setAnswered] = useState(false);
  // "The plan shows up right here", and so does calling it off.
  useFresh(view.state === "sent" || view.state === "set", answered && view.state === "open");

  const send = async (reply: Promise<unknown>) => {
    try {
      await reply;
      setAnswered(true);
    } catch (error) {
      // Answered already, on another phone or with a second tap: show where it is now.
      if (error instanceof Refused && error.status === 409) router.refresh();
      throw error;
    }
  };

  return (
    <AskedSide
      view={view}
      guess={guess}
      link={link}
      draftKey={`cutely:reply:${view.token}`}
      inAddress
      keepHref={`/api/invites/redeem?token=${view.token}`}
      api={{
        reply: (answer) => send(sendYes(view.token, answer)),
        decline: (note) => send(sendNo(view.token, note)),
        search: (query) => lookUpAreas(query, view.token),
        locate: async (point: LatLng) => (await lookUpAreas(point, view.token))[0] ?? null,
      }}
    />
  );
}

import type { Area } from "../areas";
import type { LatLng } from "../geo";
import type { Choice } from "./plan";
import type { Answer, Ask, AskerHalf, LeftOut, Plan } from "./types";
import type { DateMode } from "./views";

// The screens' way to the server. What each route takes and gives is in
// docs/ask-flow.md.

/** A no from the server, in words made for the person. 0 is no answer at all. */
export class Refused extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function post<T>(path: string, body: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Refused("No connection right now. Everything you filled in is still here.", 0);
  }
  const answer: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const { message } = (answer ?? {}) as { message?: unknown };
    throw new Refused(
      typeof message === "string" && message ? message : "That didn't work. Try again in a moment.",
      response.status,
    );
  }
  return answer as T;
}

export function sendAsk(ask: Ask, timeZone: string) {
  return post<{ id: string; token: string }>("/api/asks", { ask, timeZone });
}

export function sendYes(token: string, answer: Answer) {
  return post<{ ok: true }>("/api/asks/reply", { token, answer });
}

export function sendNo(token: string, note: string) {
  return post<{ ok: true }>("/api/asks/reply", { token, decline: true, note });
}

export function makePlans(id: string, half: AskerHalf) {
  return post<{ plans: Plan[]; leftOut: LeftOut[] }>(`/api/asks/${encodeURIComponent(id)}/plans`, { half });
}

export function setDate(id: string, choice: Choice, mode: DateMode) {
  return post<{ planId: string }>(`/api/asks/${encodeURIComponent(id)}/date`, { choice, mode });
}

/** For good: a date that's off can't be turned back on. */
export function callOff(planId: string) {
  return post<{ ok: true }>(`/api/plans/${encodeURIComponent(planId)}/cancel`, {});
}

/** Areas by name, or the one around a point. The token lets someone without an account look too. */
export async function lookUpAreas(where: { typed: string } | LatLng, token?: string): Promise<Area[]> {
  const query = "typed" in where ? { q: where.typed } : { lat: where.lat, lng: where.lng };
  const { areas } = await post<{ areas: Area[] }>("/api/areas", { ...query, token });
  return areas;
}

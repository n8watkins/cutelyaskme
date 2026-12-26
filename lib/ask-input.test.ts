import { describe, expect, it } from "vitest";
import {
  parseDateChoice,
  parseHalf,
  parseNewAsk,
  parseReply,
  parseToken,
  readBody,
} from "./ask-input";

const TODAY = "2027-01-01";
/** Eleven at night on New Year's Eve in Los Angeles, already the new year in UTC. */
const NOW = new Date("2027-01-01T07:00:00Z");

const ask = {
  to: "Sam",
  from: "Alex",
  look: "bubblegum",
  times: ["2027-01-02/evening", "2027-01-02/morning"],
};
const half = {
  picks: ["coffee", "hike"],
  times: ["2027-01-02/evening"],
  area: { label: "Silver Lake", lat: 34.0869, lng: -118.2702 },
  reach: 30,
};
const answer = { ...half, needs: ["vegan", "quiet"], note: "I'm shy at first." };
const choice = { id: "plan-1", start: 1110, stops: [{ id: "coffee", place: "place-1" }, { id: "hike", place: null }] };

function post(body: BodyInit): Request {
  return new Request("https://example.com/api", { method: "POST", body });
}

describe("readBody", () => {
  it("reads JSON", async () => {
    expect(await readBody(post('{"note":"café"}'))).toEqual({ note: "café" });
  });

  it("gives up on anything that isn't JSON, or on no body at all", async () => {
    expect(await readBody(post("{"))).toBeNull();
    expect(await readBody(post(""))).toBeNull();
    expect(await readBody(new Request("https://example.com/api"))).toBeNull();
  });

  it("stops reading a body that is far too big", async () => {
    let sent = 0;
    const endless = new ReadableStream<Uint8Array>({
      pull(controller) {
        sent += 1;
        controller.enqueue(new Uint8Array(1024).fill(32));
      },
    });
    const request = new Request("https://example.com/api", {
      method: "POST",
      body: endless,
      duplex: "half",
    } as RequestInit);
    expect(await readBody(request)).toBeNull();
    expect(sent).toBeLessThan(15);
  });
});

describe("parseNewAsk", () => {
  const parse = (changes: object = {}, timeZone: unknown = "America/Los_Angeles") =>
    parseNewAsk({ ask: { ...ask, ...changes }, timeZone }, NOW);

  it("tidies the names and puts the times in order", () => {
    expect(parse({ to: "  Sam\n\t Smith ", from: "Al\u0000ex", secret: "dropped" })).toEqual({
      ask: {
        to: "Sam Smith",
        from: "Al ex",
        look: "bubblegum",
        times: ["2027-01-02/morning", "2027-01-02/evening"],
      },
      timeZone: "America/Los_Angeles",
    });
  });

  it("needs both names, and not too long", () => {
    expect(parse({ to: " " })).toBeNull();
    expect(parse({ from: undefined })).toBeNull();
    expect(parse({ to: 7 })).toBeNull();
    expect(parse({ to: "a".repeat(40) })?.ask.to).toHaveLength(40);
    expect(parse({ to: "a".repeat(41) })).toBeNull();
  });

  it("needs a look and a time zone we know", () => {
    expect(parse({ look: "plaid" })).toBeNull();
    expect(parse({}, "Moon/Sea_of_Tranquility")).toBeNull();
    expect(parse({}, null)).toBeNull();
  });

  it("takes the card's own id, when it's one a browser makes", () => {
    const withId = (id: unknown) => parseNewAsk({ ask, timeZone: "America/Los_Angeles", id }, NOW);
    const id = crypto.randomUUID();
    expect(withId(id)?.id).toBe(id);
    expect(withId(undefined)).not.toBeNull();
    for (const bad of ["", "plan-1", id.toUpperCase(), `${id}0`, 7, null]) expect(withId(bad), String(bad)).toBeNull();
  });

  it("goes by the day it is in their time zone", () => {
    const newYearsEve = { times: ["2026-12-31/night"] };
    expect(parse(newYearsEve)).not.toBeNull();
    expect(parse(newYearsEve, "UTC")).toBeNull();
  });

  it("takes times up to sixty days ahead, each once, and at most three full weeks", () => {
    expect(parse({ times: ["2027-03-01/evening"] })).not.toBeNull();
    expect(parse({ times: ["2027-03-02/evening"] })).toBeNull();
    expect(parse({ times: [] })).toBeNull();
    expect(parse({ times: ["2027-01-02/evening", "2027-01-02/evening"] })).toBeNull();
    expect(parse({ times: ["2027-01-02/brunch"] })).toBeNull();
    expect(parse({ times: ["2027-02-30/evening"] })).toBeNull();
    expect(parse({ times: "2027-01-02/evening" })).toBeNull();
    const weeks = Array.from({ length: 22 * 4 }, (_, index) => {
      const day = String(Math.floor(index / 4) + 2).padStart(2, "0");
      return `2027-01-${day}/${["morning", "afternoon", "evening", "night"][index % 4]}`;
    });
    expect(parse({ times: weeks.slice(0, 84) })?.ask.times).toHaveLength(84);
    expect(parse({ times: weeks.slice(0, 85) })).toBeNull();
  });

  it("refuses anything that isn't an ask", () => {
    for (const body of [null, undefined, "ask", 3, [], {}, { ask: null, timeZone: "UTC" }]) {
      expect(parseNewAsk(body, NOW)).toBeNull();
    }
  });
});

describe("parseToken", () => {
  it("reads the end of the link", () => {
    expect(parseToken({ token: "abc" })).toBe("abc");
    expect(parseToken({ token: 7 })).toBeNull();
    expect(parseToken(null)).toBeNull();
  });
});

describe("parseReply", () => {
  const parse = (changes: object = {}) => parseReply({ token: "abc", answer: { ...answer, ...changes } }, TODAY);

  it("reads an answer and keeps only what we asked for", () => {
    expect(parse({ email: "sam@example.com" })).toEqual({
      answer: { ...answer, area: { label: "Silver Lake", lat: 34.1, lng: -118.25 } },
    });
  });

  it("needs one to five ideas we know, each once", () => {
    expect(parse({ picks: [] })).toBeNull();
    expect(parse({ picks: ["time-travel"] })).toBeNull();
    expect(parse({ picks: ["coffee", "coffee"] })).toBeNull();
    expect(parse({ picks: ["coffee", "hike", "bookstore", "museum", "picnic"] })).not.toBeNull();
    expect(parse({ picks: ["coffee", "hike", "bookstore", "museum", "picnic", "bowling"] })).toBeNull();
  });

  it("needs a place that can exist, named in eighty characters", () => {
    const area = answer.area;
    expect(parse({ area: null })).toBeNull();
    expect(parse({ area: { ...area, label: "" } })).toBeNull();
    expect(parse({ area: { ...area, label: "a".repeat(81) } })).toBeNull();
    expect(parse({ area: { ...area, lat: 91 } })).toBeNull();
    expect(parse({ area: { ...area, lng: -181 } })).toBeNull();
    expect(parse({ area: { ...area, lat: "34" } })).toBeNull();
    expect(parse({ area: { ...area, lat: Infinity } })).toBeNull();
  });

  it("takes reach and needs from their lists", () => {
    expect(parse({ reach: 20 })).toBeNull();
    expect(parse({ reach: "30" })).toBeNull();
    expect(parse({ needs: [] })).not.toBeNull();
    expect(parse({ needs: ["champagne"] })).toBeNull();
    expect(parse({ needs: ["vegan", "vegan"] })).toBeNull();
    expect(parse({ needs: undefined })).toBeNull();
  });

  it("takes a note of up to 280 characters, line breaks and all", () => {
    const note = (value: unknown) => {
      const reply = parse({ note: value });
      return reply && "answer" in reply ? reply.answer.note : null;
    };
    expect(note("  one\r\ntwo\u0007 ")).toBe("one\ntwo");
    expect(note("")).toBe("");
    expect(note(undefined)).toBe("");
    expect(note("a".repeat(280))).toHaveLength(280);
    expect(note("a".repeat(281))).toBeNull();
    expect(note(["a"])).toBeNull();
  });

  it("reads a no, with or without a few words", () => {
    expect(parseReply({ token: "abc", decline: true, note: " Not right now. " }, TODAY)).toEqual({
      decline: true,
      note: "Not right now.",
    });
    expect(parseReply({ token: "abc", decline: true }, TODAY)).toEqual({ decline: true, note: "" });
    expect(parseReply({ decline: true, note: "a".repeat(281) }, TODAY)).toBeNull();
  });

  it("refuses a reply that says both, or neither", () => {
    expect(parseReply({ decline: true, answer }, TODAY)).toBeNull();
    expect(parseReply({ decline: false, answer }, TODAY)).toBeNull();
    expect(parseReply({ decline: "yes" }, TODAY)).toBeNull();
    expect(parseReply({ token: "abc" }, TODAY)).toBeNull();
  });
});

describe("parseHalf", () => {
  it("reads the asker's half", () => {
    expect(parseHalf({ half: { ...half, needs: ["vegan"] } }, TODAY)).toEqual({
      ...half,
      area: { label: "Silver Lake", lat: 34.09, lng: -118.27 },
    });
  });

  it("leaves the ideas to the other one when there are none", () => {
    expect(parseHalf({ half: { ...half, picks: [] } }, TODAY)?.picks).toEqual([]);
  });

  it("refuses days that are over", () => {
    expect(parseHalf({ half: { ...half, times: ["2027-01-01/morning"] } }, TODAY)).not.toBeNull();
    expect(parseHalf({ half: { ...half, times: ["2026-12-31/night"] } }, TODAY)).toBeNull();
    expect(parseHalf({ half: null }, TODAY)).toBeNull();
    expect(parseHalf(half, TODAY)).toBeNull();
  });

  it("only leaves out a day that is over when others are left", () => {
    const times = ["2027-01-02/evening", "2026-12-31/night", "2027-01-01/morning"];
    expect(parseHalf({ half: { ...half, times } }, TODAY)?.times).toEqual(["2027-01-01/morning", "2027-01-02/evening"]);
  });
});

describe("parseDateChoice", () => {
  const parse = (changes: object = {}, mode: unknown = "share") =>
    parseDateChoice({ choice: { ...choice, ...changes }, mode });

  it("reads which plan, when, where and how it is shown", () => {
    expect(parse({ label: "Best match" })).toEqual({ choice, mode: "share" });
    expect(parse({}, "surprise")?.mode).toBe("surprise");
  });

  it("refuses anything out of shape", () => {
    expect(parse({}, "loud")).toBeNull();
    expect(parse({}, null)).toBeNull();
    expect(parse({ id: 1 })).toBeNull();
    expect(parse({ start: 1110.5 })).toBeNull();
    expect(parse({ start: "1110" })).toBeNull();
    expect(parse({ stops: null })).toBeNull();
    expect(parse({ stops: [{ id: "time-travel", place: null }] })).toBeNull();
    expect(parse({ stops: [{ id: "coffee" }] })).toBeNull();
    expect(parse({ stops: [null] })).toBeNull();
    expect(parseDateChoice(null)).toBeNull();
  });
});

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULT_LOOK, getLook, isLookId, LOOKS, looksFor } from "./looks";

describe("looks", () => {
  it("put the one that suits the day first", () => {
    expect(looksFor("2026-12-20")[0].id).toBe("christmas");
    expect(looksFor("2026-12-30")[0].id).toBe("newyear");
    expect(looksFor("2027-02-10")[0].id).toBe("valentines");
    expect(looksFor("2027-04-10")[0].id).toBe(DEFAULT_LOOK);
    expect(looksFor("2027-04-10")).toHaveLength(LOOKS.length);
  });

  it("fall back to the default for an id they don't know", () => {
    expect(getLook("made-up").id).toBe(DEFAULT_LOOK);
    expect(isLookId("made-up")).toBe(false);
    expect(isLookId("christmas")).toBe(true);
  });
});

// Every look has to work in the sun on a cheap phone, whatever it's dressed as.
describe("the colors of every look", () => {
  const css = readFileSync(join(__dirname, "../components/flow/flow.css"), "utf8");

  /** The variables one block sets. */
  function colors(selector: string): Record<string, string> {
    const start = css.indexOf(`\n${selector} {`);
    if (start < 0) return {};
    const block = css.slice(start, css.indexOf("}", start));
    return Object.fromEntries([...block.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})\b/gi)].map(([, name, hex]) => [name, hex]));
  }

  function brightness(hex: string): number {
    const [red, green, blue] = [1, 3, 5].map((at) => {
      const part = parseInt(hex.slice(at, at + 2), 16) / 255;
      return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  }

  function contrast(one: string, other: string): number {
    const [dark, light] = [brightness(one), brightness(other)].sort((a, b) => a - b);
    return (light + 0.05) / (dark + 0.05);
  }

  const shared = colors(".flow");

  it.each(LOOKS.map((look) => look.id))("%s can be read", (id) => {
    const look = colors(`[data-look="${id}"]`);
    // [text, what's behind it, how much they have to differ]
    const pairs: [string, string, string, number][] = [
      ["the title on the desk", look["on-desk"], look.desk, 4.5],
      ["the title on the pattern", look["on-desk"], look["desk-2"], 4.5],
      ["small text on the desk", look.soft, look.desk, 4.5],
      ["small text on the pattern", look.soft, look["desk-2"], 4.5],
      ["the main button", look["on-main"], look.main, 4.5],
      ["text on paper", shared.ink, look.paper, 4.5],
      ["small text on paper", shared.faint, look.paper, 4.5],
      ["a heart on paper", look.main, look.paper, 1.6],
    ];
    for (const [what, text, behind, least] of pairs) {
      expect(text, `${id} has no color for ${what}`).toBeDefined();
      expect(behind, `${id} has nothing behind ${what}`).toBeDefined();
      expect(contrast(text, behind), `${what} in ${id}`).toBeGreaterThanOrEqual(least);
    }
    // A pattern drawn as a picture can't read the variable, so it repeats the color.
    const [, pattern = ""] = css.split(`.swatch[data-look="${id}"] {`);
    for (const [, hex] of pattern.slice(0, pattern.indexOf("\n}")).matchAll(/fill='%23([0-9a-f]{6})'/gi)) {
      expect(`#${hex}`).toBe(look["desk-2"]);
    }
  });
});

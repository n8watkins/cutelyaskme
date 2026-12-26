import { existsSync, readdirSync } from "node:fs";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import outfits from "../art/outfits.json";
import { ACTIVITIES } from "./activities";
import { DRESSED, dressUp, fileFor, promptFor, promptsPage, readName, sheetFor, SHELVES } from "./art-prompts";
import { LOOKS } from "./looks";
import { sharePicture, SITE_PICTURE } from "./pictures";
import drawn from "./pictures.json";

const IDS = SHELVES.flatMap((shelf) => shelf.pictures.map((picture) => picture.id));

describe("the prompts", () => {
  it("cover every idea in the app and the two pictures on the card", () => {
    expect([...IDS].sort()).toEqual(["ask", "yes", ...ACTIVITIES.map((activity) => activity.id)].sort());
    for (const id of IDS) expect(promptFor(id), id).not.toContain("undefined");
  });

  it("keep the style that was tried", () => {
    const prompt = promptFor("coffee");
    expect(prompt).toMatch(/^A cute die-cut sticker on a plain flat sky blue background\. It shows two takeaway coffee cups/);
    expect(prompt).toContain("Each of the two has exactly one tiny simple face with two dot eyes, a small smile and pink cheeks.");
    expect(prompt).toContain("one single sticker shape with one thick even white border around all of it");
  });

  it("dress the same two up for a look, without covering a face", () => {
    expect(DRESSED.map((look) => look.id).sort()).toEqual(Object.keys(outfits).sort());
    for (const { id } of DRESSED) {
      const outfit = outfits[id as keyof typeof outfits];
      for (const prompt of [promptFor("coffee", id), sheetFor(IDS.slice(0, 4), id), dressUp(id)]) {
        expect(prompt).toContain(`${outfit} Nothing covers a face`);
      }
    }
  });

  it("put four ideas on a sheet in reading order", () => {
    expect(sheetFor(["coffee", "ramen", "tea", "ice-cream"])).toMatch(
      /Top left: two takeaway coffee.+Top right: two ramen.+Bottom left: two round teacups.+Bottom right: two ice cream/,
    );
  });
});

describe("file names", () => {
  it("are read back the way they are given out", () => {
    for (const [i, id] of IDS.entries()) {
      const four = [0, 1, 2, 3].map((next) => IDS[(i + next) % IDS.length]);
      for (const look of [undefined, "christmas"]) {
        expect(readName(fileFor([id], look)), id).toEqual({ ids: [id], look });
        expect(readName(fileFor(four, look)), four.join()).toEqual({ ids: four, look });
      }
    }
  });

  it("can have capitals and any ending", () => {
    expect(readName("Christmas/Ice-Cream.JPG")).toEqual({ ids: ["ice-cream"], look: "christmas" });
  });

  it.each([
    "ChatGPT Image Dec 1, 2026.png",
    "coffee (1).png",
    "sheet-coffee-ramen.png",
    "sheet-coffee-ramen-tea-boba-matcha.png",
    "bubblegum/coffee.png",
    "looks/christmas/coffee.png",
  ])("aren't guessed: %s", (file) => {
    expect(readName(file)).toBeNull();
  });
});

describe("the page with every prompt", () => {
  it("ticks what is drawn and puts the rest on sheets", () => {
    const page = promptsPage(["coffee"]);
    const [sheets, singles] = page.split("## One at a time");
    expect(singles).toContain("### ✓ Coffee");
    expect(singles).toContain("Sweets and sips: 1 of 16 drawn");
    expect(sheets).toContain("`sheet-taco-truck-ramen-sushi-pizza.png`");
    expect(sheets).not.toContain("coffee cups");
  });
});

describe("the app's list of pictures", () => {
  const files = (folder: string) =>
    existsSync(folder) ? readdirSync(folder).map((file) => file.replace(".webp", "")).sort() : [];

  it("has exactly the ones in public/art", () => {
    expect(files("public/art/activities")).toEqual(drawn.activities);
    const looks: Record<string, string[]> = drawn.looks;
    for (const { id } of DRESSED) expect(files(`public/art/looks/${id}`), id).toEqual(looks[id] ?? []);
    for (const id of drawn.activities) expect(IDS).toContain(id);
  });

  it("has a picture for a texted link in every look, and for the site", async () => {
    const pictures = [SITE_PICTURE.url, ...LOOKS.flatMap(({ id }) => [sharePicture(id, "ask"), sharePicture(id, "date")])];
    expect(readdirSync("public/art/share").map((file) => `/art/share/${file}`).sort()).toEqual(pictures.sort());
    for (const picture of pictures) {
      const { format, width, height } = await sharp(`public${picture}`).metadata();
      expect({ picture, format, width, height }).toEqual({ picture, format: "png", width: 1200, height: 630 });
    }
  });
});

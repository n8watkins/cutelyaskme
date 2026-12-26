import { describe, expect, it } from "vitest";
import { stickersIn, type Picture } from "./art-cutout";

const BLUE = [124, 200, 245, 255];
const SHADOW = [87, 140, 172, 255];
const HALF_WHITE = [190, 228, 250, 255];
const WHITE = [255, 255, 255, 255];
const PLUM = [74, 29, 63, 255];
const PINK = [229, 72, 125, 255];
const YELLOW = [255, 223, 126, 255];
const CLEAR = [0, 0, 0, 0];

type Box = [x: number, y: number, width: number, height: number, color: number[]];

/** A square picture with boxes painted on it, the last one on top. */
function draw(side: number, background: number[], boxes: Box[]): Picture {
  const data = new Uint8Array(side * side * 4);
  for (const [left, top, width, height, color] of [[0, 0, side, side, background] as Box, ...boxes]) {
    for (let y = top; y < top + height; y += 1) {
      for (let x = left; x < left + width; x += 1) data.set(color, (y * side + x) * 4);
    }
  }
  return { width: side, height: side, data };
}

/** A square sticker: a white border, a dark outline and a color inside. */
const sticker = (x: number, y: number, side: number, color = PINK): Box[] => [
  [x, y, side, side, WHITE],
  [x + 4, y + 4, side - 8, side - 8, PLUM],
  [x + 6, y + 6, side - 12, side - 12, color],
];

const pixel = ({ width, data }: Picture, x: number, y: number) =>
  Array.from(data.subarray((y * width + x) * 4, (y * width + x) * 4 + 4));

/** The one sticker in a picture. */
function cut(picture: Picture): Picture {
  const stickers = stickersIn(picture, 1);
  expect(stickers).toHaveLength(1);
  return stickers![0].picture;
}

describe("cutting a sticker out", () => {
  it("drops the background and the shadow, right up to the white border", () => {
    const shadow: Box = [12, 12, 60, 60, SHADOW];
    const result = cut(draw(80, BLUE, [shadow, ...sticker(20, 20, 40)]));

    expect([result.width, result.height]).toEqual([40, 40]);
    expect(pixel(result, 0, 0)).toEqual(WHITE);
    expect(pixel(result, 39, 39)).toEqual(WHITE);
    expect(pixel(result, 20, 20)).toEqual(PINK);
  });

  it("turns the pale blue of a soft edge into see-through white", () => {
    const soft: Box = [19, 19, 42, 42, HALF_WHITE];
    const result = cut(draw(80, BLUE, [soft, ...sticker(20, 20, 40)]));

    expect([result.width, result.height]).toEqual([42, 42]);
    const [red, green, blue, alpha] = pixel(result, 0, 20);
    expect([red, green, blue]).toEqual([255, 255, 255]);
    expect(alpha).toBeGreaterThan(100);
    expect(alpha).toBeLessThan(155);
  });

  it("clears a gap in the sticker, but never blue that is drawn", () => {
    const gap: Box = [24, 60, 10, 10, BLUE];
    const drawn: Box[] = [
      [50, 50, 14, 14, PLUM],
      [52, 52, 10, 10, BLUE],
    ];
    const result = cut(draw(100, BLUE, [[20, 20, 60, 60, WHITE], ...drawn, gap]));

    expect(pixel(result, 8, 44)[3]).toBe(0);
    expect(pixel(result, 36, 36)).toEqual(BLUE);
  });

  it("closes a gap that is only a scratch", () => {
    const result = cut(draw(300, BLUE, [...sticker(50, 50, 200), [51, 100, 1, 60, BLUE]]));
    expect(pixel(result, 1, 80)).toEqual(WHITE);
  });

  it("takes a picture that is already see-through", () => {
    const soft: Box = [19, 19, 42, 42, [255, 255, 255, 128]];
    const shadow: Box = [26, 26, 40, 40, [0, 0, 0, 60]];
    const result = cut(draw(80, CLEAR, [shadow, soft, ...sticker(20, 20, 40)]));

    expect([result.width, result.height]).toEqual([42, 42]);
    expect(pixel(result, 0, 20)[3]).toBeLessThanOrEqual(128);
    expect(pixel(result, 21, 21)).toEqual(PINK);
  });

  it("can't cut on a background that isn't blue", () => {
    expect(stickersIn(draw(80, WHITE, sticker(20, 20, 40)), 1)).toBeNull();
    expect(stickersIn(draw(80, YELLOW, sticker(20, 20, 40)), 1)).toBeNull();
  });

  it("finds nothing on an empty picture", () => {
    expect(stickersIn(draw(80, BLUE, []), 1)).toEqual([]);
  });
});

describe("a sheet of four", () => {
  const colors = [PINK, YELLOW, PLUM, WHITE];
  const crooked = [
    [16, 28],
    [120, 12],
    [22, 124],
    [128, 118],
  ].map(([x, y], i) => sticker(x, y, 50, colors[i]));

  it("comes apart in reading order, also when the grid is crooked", () => {
    const stickers = stickersIn(draw(200, BLUE, crooked.flat()), 4)!;
    expect(stickers.map(({ picture }) => pixel(picture, 25, 25))).toEqual(colors);
  });

  it("comes back short when one is missing or two are stuck together", () => {
    expect(stickersIn(draw(200, BLUE, crooked.slice(1).flat()), 4)).toHaveLength(3);
    const bridge: Box = [60, 40, 70, 8, WHITE];
    expect(stickersIn(draw(200, BLUE, [...crooked.flat(), bridge]), 4)).toHaveLength(3);
  });
});

describe("what looks wrong", () => {
  const doubts = (boxes: Box[], background = BLUE) => stickersIn(draw(400, background, boxes), 1)![0].doubts;

  it("has nothing to say about a good one", () => {
    expect(doubts(sticker(25, 25, 350))).toEqual([]);
  });

  it("notices a background that isn't even", () => {
    expect(doubts([[0, 0, 400, 100, [90, 180, 230, 255]], ...sticker(25, 25, 350)])).toEqual(["uneven"]);
  });

  it("notices a sticker that runs off the picture", () => {
    expect(doubts(sticker(0, 25, 350))).toContain("edge");
  });

  it("notices two stickers, but not a speck of dust", () => {
    const small = sticker(345, 25, 40);
    expect(doubts([...sticker(10, 25, 330), ...small])).toContain("several");
    expect(doubts([...sticker(10, 25, 350), [380, 30, 4, 4, WHITE]])).toEqual([]);
  });

  it("notices a sticker that is drawn small", () => {
    expect(doubts(sticker(100, 100, 200))).toEqual(["small"]);
  });

  it("notices a drawing without its white border", () => {
    expect(doubts([[25, 25, 350, 350, PLUM]])).toEqual(["no-border"]);
  });
});

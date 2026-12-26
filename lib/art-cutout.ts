// Cuts stickers out of the sky blue they were drawn on, for `npm run art:import`.
//
// The background, the shadow on it and the soft edge where it meets the white
// border are all one blue, only darker or paler. So the blue is found by its hue,
// and how pale a pixel is says how much of the white border is in it.

/** Red, green, blue and alpha of every pixel, row by row. */
export type Picture = { width: number; height: number; data: Uint8Array };

/** What can look wrong. The words for it are in scripts/art.mjs. */
export type Doubt = "uneven" | "no-border" | "edge" | "several" | "small";

export type Sticker = { picture: Picture; doubts: Doubt[] };

/** The blue in art/STYLE_GUIDE.md. A picture that is already see-through is laid on it. */
const SKY = [124, 200, 245];

/** A sticker smaller than this, in pixels, turns blurry at the size we save. */
const SMALL = 340;

/**
 * The stickers in a picture, cut out and cropped: the only one, or the four of a
 * sheet in reading order. Fewer when some are missing or run into each other, and
 * null when the background isn't blue, so nothing can be cut.
 */
export function stickersIn(picture: Picture, count: 1 | 4): Sticker[] | null {
  const cut = cutOut(picture);
  if (!cut) return null;
  const { width, height } = picture;
  const places = new Map<number, Piece[]>();
  for (const piece of piecesOf(cut.picture)) {
    const right = piece.left + piece.right > width;
    const below = piece.top + piece.bottom > height;
    const place = count === 1 ? 0 : Number(right) + 2 * Number(below);
    places.set(place, [...(places.get(place) ?? []), piece]);
  }
  return [...places.keys()].sort().map((place) => {
    const pieces = places.get(place)!;
    const sticker = pick(cut.picture, pieces);
    const doubts = [...cut.doubts];
    if (pieces.some((it) => !it.left || !it.top || it.right === width - 1 || it.bottom === height - 1)) {
      doubts.push("edge");
    }
    if (pieces.length > 1) doubts.push("several");
    if (Math.max(sticker.width, sticker.height) < SMALL) doubts.push("small");
    return { picture: sticker, doubts };
  });
}

/** The same picture with the blue around the stickers gone. */
function cutOut(picture: Picture): { picture: Picture; doubts: Doubt[] } | null {
  const { width, height, data } = picture;
  const laid = onSky(data);
  const edge = edgeOf(picture);
  const middle = (channel: number) =>
    edge.map((at) => laid[at * 4 + channel]).sort((a, b) => a - b)[edge.length >> 1];
  const [red, green, blue] = [middle(0), middle(1), middle(2)];
  if (blue - red < 35 || green < red || green > blue) return null;

  const blues = new Uint8Array(width * height);
  for (let at = 0; at < blues.length; at += 1) {
    const [r, g, b] = laid.subarray(at * 4, at * 4 + 3);
    const depth = b - r;
    const off = Math.abs(g - r - (depth * (green - red)) / (blue - red));
    if (depth >= 12 && b > blue / 2 && off <= Math.max(10, 0.35 * depth)) blues[at] = 1;
  }
  /** How much of the white border is in a pixel, from 0 to 1. */
  const white = (at: number) => (laid[at * 4] - red) / (255 - red);
  const isWhite = (at: number) => laid.subarray(at * 4, at * 4 + 3).every((value) => value > 215);

  const cut = new Uint8Array(data);
  const onEdge = new Set(edge);
  let rims = 0;
  let borders = 0;
  for (const patch of patchesOf(picture, blues)) {
    const rim = rimOf(picture, patch, blues);
    const border = rim.filter(isWhite);
    const outside = patch.some((at) => onEdge.has(at));
    if (outside) {
      rims += rim.length;
      borders += border.length;
    } else {
      // A gap in the sticker has only the white border around it, and the blue of
      // the background in it. Blue in the drawing has a dark outline.
      if (border.length < 0.9 * rim.length || !patch.some((at) => white(at) < 0.3)) continue;
    }
    // Cut out, a very thin gap looks like a scratch, so the white closes over it.
    const scratch = !outside && (2 * patch.length) / rim.length < width / 150;
    for (const at of patch) cut.set([255, 255, 255, scratch ? 255 : 0], at * 4);
    for (const at of border) cut.fill(255, at * 4, at * 4 + 3);
    // On the soft edge a pixel is as solid as it is paler than the blue close by,
    // which can be darker than elsewhere from a shadow, or paler from a glow.
    for (const at of new Set(border.flatMap((next) => near(picture, next, 2)))) {
      if (cut[at * 4 + 3] > 0) continue;
      const blueNearby = Math.min(...near(picture, at, 4).filter((next) => blues[next]).map(white));
      const solid = ((white(at) - blueNearby) / (1 - blueNearby) - 0.08) / 0.84;
      cut[at * 4 + 3] = Math.min(data[at * 4 + 3], 255 * Math.min(1, Math.max(0, solid)));
    }
  }

  const doubts: Doubt[] = [];
  const even = edge.filter((at) => Math.abs(laid[at * 4] - red) + Math.abs(laid[at * 4 + 2] - blue) < 40);
  if (even.length < 0.95 * edge.length) doubts.push("uneven");
  if (borders < 0.9 * rims) doubts.push("no-border");
  return { picture: { width, height, data: cut }, doubts };
}

function onSky(data: Uint8Array): Uint8Array {
  return data.map((value, i) => {
    const alpha = data[i - (i % 4) + 3] / 255;
    return i % 4 === 3 ? 255 : Math.round(value * alpha + SKY[i % 4] * (1 - alpha));
  });
}

type Piece = { pixels: number[]; left: number; top: number; right: number; bottom: number };

/** Everything that is left in one piece after the cut, without the dust. */
function piecesOf(picture: Picture): Piece[] {
  const { width, height, data } = picture;
  const left = new Uint8Array(width * height);
  for (let at = 0; at < left.length; at += 1) left[at] = data[at * 4 + 3] > 0 ? 1 : 0;
  return patchesOf(picture, left)
    .filter((pixels) => pixels.length > (width * height) / 5000)
    .map((pixels) => {
      const piece = { pixels, left: width, top: height, right: 0, bottom: 0 };
      for (const at of pixels) {
        const x = at % width;
        const y = (at - x) / width;
        piece.left = Math.min(piece.left, x);
        piece.right = Math.max(piece.right, x);
        piece.top = Math.min(piece.top, y);
        piece.bottom = Math.max(piece.bottom, y);
      }
      return piece;
    });
}

/** Only these pieces, in a picture that fits right around them. */
function pick({ width, data }: Picture, pieces: readonly Piece[]): Picture {
  const left = Math.min(...pieces.map((piece) => piece.left));
  const top = Math.min(...pieces.map((piece) => piece.top));
  const across = Math.max(...pieces.map((piece) => piece.right)) - left + 1;
  const down = Math.max(...pieces.map((piece) => piece.bottom)) - top + 1;
  const picked = new Uint8Array(across * down * 4);
  for (const { pixels } of pieces) {
    for (const at of pixels) {
      const x = at % width;
      const y = (at - x) / width;
      picked.set(data.subarray(at * 4, at * 4 + 4), ((y - top) * across + x - left) * 4);
    }
  }
  return { width: across, height: down, data: picked };
}

/** The pixels that touch each other and are marked in the mask, patch by patch. */
function patchesOf(picture: Picture, mask: Uint8Array): number[][] {
  const waiting = new Uint8Array(mask);
  const patches: number[][] = [];
  for (let first = 0; first < waiting.length; first += 1) {
    if (!waiting[first]) continue;
    waiting[first] = 0;
    const patch = [first];
    // The patch grows while we walk it.
    for (const at of patch) {
      for (const next of near(picture, at, 1)) {
        if (!waiting[next]) continue;
        waiting[next] = 0;
        patch.push(next);
      }
    }
    patches.push(patch);
  }
  return patches;
}

/** The pixels right around a patch. */
function rimOf(picture: Picture, patch: readonly number[], mask: Uint8Array): number[] {
  const rim = new Set<number>();
  for (const at of patch) for (const next of near(picture, at, 1)) if (!mask[next]) rim.add(next);
  return [...rim];
}

/** The square of pixels around one, without what falls off the picture. */
function near({ width, height }: Picture, at: number, reach: number): number[] {
  const x = at % width;
  const y = (at - x) / width;
  const square: number[] = [];
  for (let down = Math.max(0, y - reach); down <= Math.min(height - 1, y + reach); down += 1) {
    for (let across = Math.max(0, x - reach); across <= Math.min(width - 1, x + reach); across += 1) {
      square.push(down * width + across);
    }
  }
  return square;
}

function edgeOf({ width, height }: Picture): number[] {
  const edge: number[] = [];
  for (let x = 0; x < width; x += 1) edge.push(x, (height - 1) * width + x);
  for (let y = 1; y < height - 1; y += 1) edge.push(y * width, y * width + width - 1);
  return edge;
}

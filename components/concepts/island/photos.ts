// The photo booth's darkroom. Everything here happens on the visitor's own
// device: a picture they add is drawn to a canvas and never sent anywhere.

export const FILTERS = [
  { id: "clean", label: "Just us" },
  { id: "disposable", label: "Disposable" },
  { id: "golden", label: "Golden hour" },
  { id: "booth", label: "Booth, 1964" },
  { id: "daydream", label: "Daydream" },
] as const;
export type FilterId = (typeof FILTERS)[number]["id"];

const FRAME = 420;
const GAP = 22;
const FOOT = 118;
export const SHEET = { width: FRAME * 2 + GAP * 3, height: FRAME * 2 + GAP * 3 + FOOT };

const canvasOf = (width: number, height: number) => {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
};

type Look = {
  /** Straight multipliers and lifts per channel, 0 to 255. */
  gain: [number, number, number];
  lift: [number, number, number];
  contrast: number;
  saturation: number;
  grain: number;
  vignette: number;
  paper: string;
  ink: string;
};

const LOOKS: Record<FilterId, Look> = {
  clean: { gain: [1, 1, 1], lift: [0, 0, 0], contrast: 1, saturation: 1, grain: 0, vignette: 0, paper: "#fffdfa", ink: "#3a2530" },
  disposable: { gain: [1.1, 1.0, 0.86], lift: [12, 6, 14], contrast: 1.16, saturation: 0.92, grain: 26, vignette: 0.42, paper: "#fffdfa", ink: "#b5432f" },
  golden: { gain: [1.16, 1.02, 0.76], lift: [22, 8, 0], contrast: 0.96, saturation: 1.12, grain: 8, vignette: 0.18, paper: "#fff3dc", ink: "#7a4a1c" },
  booth: { gain: [1.06, 1.04, 0.98], lift: [8, 6, 0], contrast: 1.34, saturation: 0, grain: 30, vignette: 0.5, paper: "#f6f1e6", ink: "#2a2526" },
  daydream: { gain: [1.02, 0.94, 1.08], lift: [34, 18, 34], contrast: 0.84, saturation: 0.86, grain: 5, vignette: 0, paper: "#ffeaf3", ink: "#a02c5a" },
};

function grade(source: CanvasImageSource, look: Look): HTMLCanvasElement {
  const canvas = canvasOf(FRAME, FRAME);
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(source, 0, 0, FRAME, FRAME);
  const image = ctx.getImageData(0, 0, FRAME, FRAME);
  const { data } = image;
  let seed = 7;
  for (let i = 0; i < data.length; i += 4) {
    const x = (i / 4) % FRAME;
    const y = Math.floor(i / 4 / FRAME);
    const dx = x / FRAME - 0.5;
    const dy = y / FRAME - 0.5;
    const shade = 1 - look.vignette * Math.min(1, (dx * dx + dy * dy) * 1.9);
    seed = (seed * 16807) % 2147483647;
    const noise = (seed / 2147483647 - 0.5) * look.grain;
    const grey = data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11;
    for (let c = 0; c < 3; c += 1) {
      let v = grey + (data[i + c] - grey) * look.saturation;
      v = (v * look.gain[c] - 128) * look.contrast + 128 + look.lift[c];
      data[i + c] = v * shade + noise;
    }
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

/** Light that only some films have: a leak, a flare, a bloom. */
function glow(canvas: HTMLCanvasElement, id: FilterId, frame: number) {
  const ctx = canvas.getContext("2d")!;
  ctx.globalCompositeOperation = "screen";
  if (id === "disposable" && frame === 1) {
    const leak = ctx.createLinearGradient(FRAME, 0, FRAME * 0.55, FRAME * 0.5);
    leak.addColorStop(0, "rgba(255,110,40,.85)");
    leak.addColorStop(1, "rgba(255,110,40,0)");
    ctx.fillStyle = leak;
    ctx.fillRect(0, 0, FRAME, FRAME);
  }
  if (id === "golden") {
    const sun = ctx.createRadialGradient(FRAME * 0.88, FRAME * 0.06, 0, FRAME * 0.88, FRAME * 0.06, FRAME * 0.95);
    sun.addColorStop(0, "rgba(255,206,120,.8)");
    sun.addColorStop(1, "rgba(255,170,90,0)");
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, FRAME, FRAME);
  }
  if (id === "daydream") {
    // A small copy blown back up is a blur every browser can do.
    const small = canvasOf(26, 26);
    small.getContext("2d")!.drawImage(canvas, 0, 0, 26, 26);
    ctx.globalAlpha = 0.5;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(small, 0, 0, FRAME, FRAME);
    ctx.globalAlpha = 1;
  }
  ctx.globalCompositeOperation = "source-over";
}

function stamp(canvas: HTMLCanvasElement, date: Date) {
  const ctx = canvas.getContext("2d")!;
  const two = (n: number) => String(n).padStart(2, "0");
  ctx.font = "600 27px ui-monospace, Menlo, Consolas, monospace";
  ctx.textAlign = "right";
  ctx.shadowColor = "rgba(255,90,20,.8)";
  ctx.shadowBlur = 7;
  ctx.fillStyle = "#ffb067";
  ctx.fillText(`'${two(date.getFullYear() % 100)} ${date.getMonth() + 1} ${date.getDate()}`, FRAME - 20, FRAME - 20);
  ctx.shadowBlur = 0;
}

export function developFrame(source: CanvasImageSource, id: FilterId, frame = 0): HTMLCanvasElement {
  const canvas = grade(source, LOOKS[id]);
  glow(canvas, id, frame);
  return canvas;
}

/** Up to four frames, each on its film. The slow half, so only when a picture or the film changes. */
export function developFrames(frames: readonly CanvasImageSource[], id: FilterId): HTMLCanvasElement[] {
  return frames.slice(0, 4).map((source, i) => {
    const canvas = developFrame(source, id, i);
    if (id === "disposable" && i === 3) stamp(canvas, new Date());
    return canvas;
  });
}

/** Developed frames, one print. Draws into `sheet` so the picture on screen is the one that saves. */
export function printSheet(sheet: HTMLCanvasElement, developed: readonly HTMLCanvasElement[], id: FilterId, caption: string, fontFamily: string) {
  sheet.width = SHEET.width;
  sheet.height = SHEET.height;
  const ctx = sheet.getContext("2d")!;
  const look = LOOKS[id];
  ctx.fillStyle = look.paper;
  ctx.fillRect(0, 0, SHEET.width, SHEET.height);
  developed.forEach((frame, i) => ctx.drawImage(frame, GAP + (i % 2) * (FRAME + GAP), GAP + Math.floor(i / 2) * (FRAME + GAP)));
  ctx.fillStyle = look.ink;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  let size = 50;
  do {
    ctx.font = `800 ${size}px ${fontFamily}`;
    size -= 3;
  } while (ctx.measureText(caption).width > SHEET.width - 80 && size > 18);
  ctx.fillText(caption, SHEET.width / 2, SHEET.height - FOOT / 2 - 6);
}

/** The middle square of a picture from the visitor's own camera roll. */
export async function squareFrom(file: File): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(file);
  try {
    // An image element turns a sideways phone photo the right way up by itself.
    const image = new Image();
    image.src = url;
    await image.decode();
    const { naturalWidth: width, naturalHeight: height } = image;
    const side = Math.min(width, height);
    const canvas = canvasOf(FRAME, FRAME);
    // A touch above centre, where faces usually are.
    canvas.getContext("2d")!.drawImage(image, (width - side) / 2, (height - side) * 0.38, side, side, 0, 0, FRAME, FRAME);
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Stand-in frames for browsers that can't draw the island. */
export async function framesFromArt(urls: readonly string[]): Promise<HTMLCanvasElement[]> {
  const skies = [["#cfe8ff", "#fff3f7"], ["#ffc9a9", "#ffe7b0"], ["#4b4a9a", "#ff9a94"], ["#141b4d", "#5a4796"]];
  return Promise.all(
    urls.map(async (url, i) => {
      const image = new Image();
      image.src = url;
      await image.decode().catch(() => undefined);
      const canvas = canvasOf(FRAME, FRAME);
      const ctx = canvas.getContext("2d")!;
      const sky = ctx.createLinearGradient(0, 0, 0, FRAME);
      sky.addColorStop(0, skies[i % 4][0]);
      sky.addColorStop(1, skies[i % 4][1]);
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, FRAME, FRAME);
      if (image.naturalWidth) ctx.drawImage(image, 30, 40, 360, 360);
      return canvas;
    }),
  );
}

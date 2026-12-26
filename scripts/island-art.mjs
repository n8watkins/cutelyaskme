// Redraws the island concept's still pictures from the same 3D models the page
// uses: one per date idea for the swipe cards, and the island for browsers
// without WebGL. Run it after changing components/concepts/island/world:
//   node scripts/island-art.mjs
// CHROMIUM_PATH points it at a browser other than Playwright's own.

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "@playwright/test";
import { build } from "esbuild";

const root = path.resolve(import.meta.dirname, "..");
const out = path.join(root, "public/assets/island");

const { outputFiles } = await build({
  stdin: {
    contents: `
      import { ALL_PLACES, drawIsland, drawPlace } from "./components/concepts/island/world/world";
      window.art = async () => {
        const picture = (canvas) => canvas.toDataURL("image/webp", 0.88);
        const pictures = Object.fromEntries(ALL_PLACES.map((id) => [id, picture(drawPlace(id, 400))]));
        pictures.island = picture(await drawIsland(1000, ["picnic", "tacos", "stars", "pier", "movie", "books"]));
        return pictures;
      };`,
    resolveDir: root,
    loader: "ts",
  },
  bundle: true,
  write: false,
  alias: { "@": root },
  logLevel: "error",
});

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({ viewport: { width: 1000, height: 1000 } });
  page.on("pageerror", (error) => console.error(error.message));
  await page.setContent("<!doctype html><body>");
  await page.addScriptTag({ content: outputFiles[0].text });
  const pictures = await page.evaluate(() => window.art());
  await mkdir(out, { recursive: true });
  for (const [name, url] of Object.entries(pictures)) {
    const file = Buffer.from(url.split(",")[1], "base64");
    await writeFile(path.join(out, `${name}.webp`), file);
    console.log(`${name}.webp  ${(file.length / 1024).toFixed(1)} kB`);
  }
} finally {
  await browser.close();
}

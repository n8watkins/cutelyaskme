// The art kit: from an idea to its sticker in the app. How to use it is in
// art/STYLE_GUIDE.md.
//   npm run art:prompts                      writes art/PROMPTS.md
//   npm run art:prompts -- coffee            prints one prompt
//   npm run art:prompts -- coffee christmas  prints it dressed up for a season
//   npm run art:prompts -- tea pie zoo cook  prints one for a sheet of four
//   npm run art:import                       cuts out the pictures in art/inbox
//   npm run art:status                       shows what is drawn and what is missing
//   npm run art:status -- christmas          lists what is missing for a season

import { mkdir, readdir, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { build } from "esbuild";
import sharp from "sharp";

const root = path.resolve(import.meta.dirname, "..");
const inbox = path.join(root, "art/inbox");
const shown = path.join(root, "public/art");

const { outputFiles } = await build({
  stdin: {
    contents: `export * from "./lib/art-cutout"; export * from "./lib/art-prompts";`,
    resolveDir: root,
  },
  bundle: true,
  write: false,
  format: "esm",
  logLevel: "error",
});
const { DRESSED, SHELVES, fileFor, promptFor, promptsPage, readName, sheetFor, stickersIn } = await import(
  `data:text/javascript,${encodeURIComponent(outputFiles[0].text)}`
);

/** What to say about each way a picture can look wrong. */
const DOUBTS = {
  uneven: "the blue behind it isn't even, so bits of it can be left around the sticker.",
  "no-border": "the white border is missing in places, so the cut may have gone into the drawing.",
  edge: "it runs off the picture, so a piece is missing. Ask for empty blue all around it.",
  several: "it came out in more than one piece. Ask for everything inside one shared white border.",
  small: "it's drawn small, so it can look blurry. Ask for a bigger one.",
};

const [command, ...names] = process.argv.slice(2).map((word) => word.toLowerCase());
if (command === "prompts") await prompts(names);
else if (command === "import") await importPictures();
else if (command === "status") await status(names[0]);
else {
  console.error("Use one of: npm run art:prompts, npm run art:import, npm run art:status");
  process.exitCode = 1;
}

async function prompts(names) {
  if (names.length === 0) {
    await refresh();
    console.log("Wrote art/PROMPTS.md");
    return;
  }
  const look = DRESSED.find(({ id }) => id === names.at(-1))?.id;
  const asked = readName(fileFor(look ? names.slice(0, -1) : names, look));
  if (!asked) {
    console.log("That isn't an idea in the app. Give one idea or four, and a season if you like:");
    console.log("  npm run art:prompts -- coffee christmas");
    console.log(`The ideas are in art/PROMPTS.md. The seasons are ${DRESSED.map(({ id }) => id).join(", ")}.`);
    return;
  }
  const { ids } = asked;
  console.log(ids.length === 1 ? promptFor(ids[0], look) : sheetFor(ids, look));
  console.log(`\nSave the picture as art/inbox/${fileFor(ids, look)}`);
}

async function importPictures() {
  const files = (await readdir(inbox, { recursive: true, withFileTypes: true }))
    .filter((entry) => entry.isFile() && !entry.name.startsWith("."))
    .map((entry) => path.relative(inbox, path.join(entry.parentPath, entry.name)).split(path.sep).join("/"))
    .filter((file) => !file.startsWith("done/"))
    .sort();
  let added = 0;
  for (const file of files) {
    const trouble = await importPicture(file);
    if (trouble) console.log(`${file}\n  Not used: ${trouble}`);
    else added += 1;
  }
  const { activities } = await refresh();
  if (files.length === 0) console.log("There is nothing in art/inbox. Put a picture there, like coffee.png");
  if (added > 0) console.log(`\nThe originals are in art/inbox/done. ${activities.length} everyday stickers so far.`);
}

/** Puts one picture in the app. Says what is wrong when it can't. */
async function importPicture(file) {
  const holds = readName(file);
  if (!holds) return "the app doesn't know its name. The names are in art/PROMPTS.md, like coffee.png or christmas/coffee.png.";
  const { ids, look } = holds;

  const opened = await sharp(path.join(inbox, file))
    .toColourspace("srgb")
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
    .catch(() => null);
  if (!opened) return "it couldn't be opened. Save it as a PNG and try again.";

  const { width, height } = opened.info;
  const stickers = stickersIn({ width, height, data: opened.data }, ids.length);
  if (!stickers) return "the background isn't sky blue. Ask for the same sticker on a plain flat sky blue background.";
  if (stickers.length < ids.length) {
    if (ids.length === 1) return "there is no sticker on it.";
    return `it should hold four stickers and only ${stickers.length} could be told apart. Ask for wider empty gaps between them.`;
  }

  for (const [i, id] of ids.entries()) {
    const to = `${look ? `looks/${look}` : "activities"}/${id}.webp`;
    const size = await save(stickers[i].picture, path.join(shown, to));
    console.log(`${id}  public/art/${to}  ${Math.round(size / 1024)} KB`);
    for (const doubt of stickers[i].doubts) console.log(`  Look closely: ${DOUBTS[doubt]}`);
  }
  const done = path.join(inbox, "done", file);
  await mkdir(path.dirname(done), { recursive: true });
  await rename(path.join(inbox, file), done);
}

/** A square with the sticker as big as fits, and light enough for a phone. */
async function save({ width, height, data }, file) {
  const side = 512;
  const margin = 12;
  const clear = { r: 255, g: 255, b: 255, alpha: 0 };
  const square = await sharp(data, { raw: { width, height, channels: 4 } })
    .resize(side - 2 * margin, side - 2 * margin, { fit: "contain", background: clear })
    .extend({ top: margin, bottom: margin, left: margin, right: margin, background: clear })
    .png()
    .toBuffer();
  let webp;
  for (const quality of [90, 85, 80, 75, 70]) {
    webp = await sharp(square).webp({ quality, smartSubsample: true, effort: 5 }).toBuffer();
    if (webp.length <= 30 * 1024) break;
  }
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, webp);
  return webp.length;
}

async function status(season) {
  const { activities, looks } = await drawnPictures();
  const columns = [["everyday", activities], ...DRESSED.map(({ id }) => [id, looks[id] ?? []])];
  const row = (name, cells) => {
    console.log(name.padEnd(16) + cells.map((cell, i) => cell.padStart(columns[i][0].length + 1)).join(""));
  };
  row("", columns.map(([name]) => name));
  const all = { name: "All of them", pictures: SHELVES.flatMap((shelf) => shelf.pictures) };
  for (const { name, pictures } of [...SHELVES, all]) {
    row(name, columns.map(([, drawn]) => `${pictures.filter(({ id }) => drawn.includes(id)).length}/${pictures.length}`));
  }

  const [name, drawn] = columns.find(([name]) => name === season) ?? columns[0];
  console.log(`\nStill to draw, ${name}`);
  for (const shelf of SHELVES) {
    const missing = shelf.pictures.filter(({ id }) => !drawn.includes(id)).map(({ id }) => id);
    if (missing.length > 0) console.log(`  ${shelf.name}: ${missing.join(", ")}`);
  }
}

/** Tells the app which pictures there are, and ticks them off in art/PROMPTS.md. */
async function refresh() {
  const drawn = await drawnPictures();
  await writeFile(path.join(root, "lib/pictures.json"), `${JSON.stringify(drawn, null, 2)}\n`);
  await writeFile(path.join(root, "art/PROMPTS.md"), promptsPage(drawn.activities));
  return drawn;
}

async function drawnPictures() {
  const idsIn = async (folder) => {
    const files = await readdir(path.join(shown, folder)).catch(() => []);
    return files.filter((file) => file.endsWith(".webp")).map((file) => path.basename(file, ".webp")).sort();
  };
  const looks = {};
  for (const { id } of DRESSED) {
    const ids = await idsIn(`looks/${id}`);
    if (ids.length > 0) looks[id] = ids;
  }
  return { activities: await idsIn("activities"), looks };
}

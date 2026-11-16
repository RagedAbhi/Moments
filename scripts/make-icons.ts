// Draws every app icon from src/app/icon.svg (spec 0008). Run `pnpm icons:build` after the artwork changes,
// then commit the files it writes. Needs the dev dependencies `sharp` and `png-to-ico`.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import pngToIco from "png-to-ico";
import sharp from "sharp";

const root = process.cwd();
const svg = readFileSync(path.join(root, "src/app/icon.svg"));
const BACKGROUND = "#171220";

/** The artwork on its own square, scaled to `size`. Artwork sits in the middle 70 percent already. */
function png(size: number) {
  return sharp(svg, { density: 384 }).resize(size, size).png().toBuffer();
}

/** Same artwork shrunk to `inner` percent of the square on a solid background, for the maskable icon. */
async function maskable(size: number, inner: number) {
  const art = await sharp(svg, { density: 384 })
    .resize(Math.round(size * inner), Math.round(size * inner))
    .png()
    .toBuffer();
  return sharp({
    create: { width: size, height: size, channels: 4, background: BACKGROUND },
  })
    .composite([{ input: art, gravity: "centre" }])
    .png()
    .toBuffer();
}

async function main() {
  mkdirSync(path.join(root, "public/icons"), { recursive: true });
  writeFileSync(path.join(root, "src/app/apple-icon.png"), await png(180));
  writeFileSync(path.join(root, "public/icons/icon-192.png"), await png(192));
  writeFileSync(path.join(root, "public/icons/icon-512.png"), await png(512));
  // The artwork fills about the middle two thirds of the square, inside the 80 percent maskable safe zone,
  // and the background fills the whole square, so a round or rounded mask never shows an edge.
  writeFileSync(
    path.join(root, "public/icons/icon-maskable-512.png"),
    await maskable(512, 1),
  );
  writeFileSync(
    path.join(root, "src/app/favicon.ico"),
    await pngToIco([await png(16), await png(32), await png(48)]),
  );
  console.log("Icons written.");
}

main();

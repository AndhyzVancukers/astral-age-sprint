// Astral Age Sprint — entry program.
//
// The video itself was made before entry, on my own machine, by the two
// generator scripts in this repository (render-frames.mjs draws every pixel
// of the 45 s vertical video, render-audio.mjs synthesises its soundtrack),
// then assembled with ffmpeg into video.mp4. The sheet keyframes.jpg was
// made from that video with the exact commands in the kit's RULES.txt.
//
// This program is what the grader runs: it only hands the judge the sheet.
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const sheet = join(here, "keyframes.jpg");
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";
const out = join(outDir, "entry.png");

if (!existsSync(sheet)) {
  throw new Error("keyframes.jpg is missing from the repository");
}
mkdirSync(outDir, { recursive: true });
copyFileSync(sheet, out);
console.log(out);

/*
  Two folders of screenshots, file by file: how many pixels differ, by how
  much at most, and where — and how many pure-black pixels each has.

  usage: node diff.mjs <beforeDir> <afterDir>
*/
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { PNG } from "./png.mjs";

const [a, b] = process.argv.slice(2);
let worst = 0;
for (const f of readdirSync(b).filter((x) => x.endsWith(".png")).sort()) {
  const A = PNG.decode(readFileSync(join(a, f)));
  const B = PNG.decode(readFileSync(join(b, f)));
  if (A.width !== B.width || A.height !== B.height) {
    console.log(`${f}: sizes differ ${A.width}×${A.height} / ${B.width}×${B.height}`);
    continue;
  }
  let n = 0;
  let max = 0;
  const box = [Infinity, Infinity, -1, -1];
  for (let y = 0; y < A.height; y++) {
    for (let x = 0; x < A.width; x++) {
      const i = (y * A.width + x) * A.ch;
      const j = (y * B.width + x) * B.ch;
      const d = Math.max(Math.abs(A.data[i] - B.data[j]), Math.abs(A.data[i + 1] - B.data[j + 1]), Math.abs(A.data[i + 2] - B.data[j + 2]));
      if (d > 0) {
        n++;
        max = Math.max(max, d);
        box[0] = Math.min(box[0], x);
        box[1] = Math.min(box[1], y);
        box[2] = Math.max(box[2], x);
        box[3] = Math.max(box[3], y);
      }
    }
  }
  worst = Math.max(worst, max);
  const black = PNG.blackBox(readFileSync(join(b, f))).count;
  console.log(`${f}: ${n} px differ${n ? `, at most ${max} levels, in ${box.join(",")}` : ""}; ${black} pure-black px`);
}
console.log(`largest difference anywhere: ${worst} levels`);

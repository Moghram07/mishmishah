/*
  The camera a photo was taken with, fitted to the cloth's own print and the
  rulers in it (2026-12-20): for a photo where no single card can be trusted
  for the whole of it.

  Why: a phone held a little off flat makes the cloth's scale change across
  the photo. A card's four corners correct that near the card, but 40 cm
  away a tilt of a degree or two, and a card printed off 100%, leave errors
  of several per cent. In IMG_2610 (the yellow floral, 2026-12-20) the scale
  grew 7% from the photo's top to its bottom; one card was printed at 95%
  and the other lay at the board's edge, not flat.

  How: the print repeats exactly, so its repeat measured all over the photo
  shows how the photo's scale changes from place to place. The repeat is
  found window by window (the same cloth one repeat across, and one repeat
  down). A pinhole camera (its focal length from the photo's EXIF) over a
  flat cloth is fitted to all of it at once: its tilt, its height, its turn
  and the repeat in cm. The rulers' millimetre ticks (`tapeTicks`) give the
  absolute scale. Each card is fitted too, with its print scale left free,
  so a card printed off 100% shows as such instead of skewing the rest.
  With no ruler, the cards set the scale (taken as printed at 100%).

  usage: node tools/fabric-import/camera.mjs <photo, under fabric-photos/>
           --across dx,dy --along dx,dy    the repeat's two steps in photo px, roughly (±12%)
           [--ruler x0,y0,x1,y1]...         two points on a clear ruler's tick edge, photo px
           [--card x,y,x,y,x,y,x,y]...      clicks near a card's four corner squares
           [--not x0,y0,x1,y1]...           photo rectangles that are not cloth (cards, rulers, cloth off the board)
           [--scale px]                     about how many px a cm, to read the rulers (default: from the card)
           [--f px]                         the focal length in px (default: from the EXIF)
  It prints the fit and the record's fields: `homography` (cloth cm, the
  tile's axes, to photo px), `orient` "along", `notCloth`, `camera`. Then
  `repeat.mjs` finds the repeat on the straightened cloth, and `oblong.mjs`
  cuts the tile, as with a card.
*/
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { loadPhoto } from "./core.mjs";
import { cardPx, fitCamera, readRulers, repeatWindows } from "./cameraFit.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

/* ------------------------------------------------------------- arguments */

const [photo, ...rest] = process.argv.slice(2);
const many = (name) => {
  const out = [];
  for (let i = rest.indexOf(name); i >= 0; i = rest.indexOf(name)) {
    const v = rest.splice(i, 2)[1].split(",").map(Number);
    if (v.some((n) => !Number.isFinite(n))) throw new Error(`${name} takes numbers, comma separated`);
    out.push(v);
  }
  return out;
};
if (!photo) {
  console.log("usage: node tools/fabric-import/camera.mjs <photo> --across dx,dy --along dx,dy [--ruler x0,y0,x1,y1]... [--card x,y,...]... [--not x0,y0,x1,y1]... [--scale px] [--f px]");
  process.exit(1);
}
const [across0] = many("--across"), [along0] = many("--along");
const rulerLines = many("--ruler"), cardClicks = many("--card"), notCloth = many("--not");
const [[scaleArg] = []] = many("--scale"), [[fArg] = []] = many("--f");
if (!across0 || !along0) throw new Error("say roughly where the print repeats: --across dx,dy and --along dx,dy, in photo px");
if (!rulerLines.length && !cardClicks.length) throw new Error("a ruler or a card is needed for the scale");

const file = join(ROOT, "fabric-photos", photo);
const img = await loadPhoto(file);

/** The focal length in px, from the EXIF's 35 mm equivalent (the 36 × 24 mm frame's diagonal, 43.27 mm). */
async function focalPx() {
  const { exif } = await sharp(file).metadata();
  if (!exif) return null;
  const o = 6, le = exif.toString("latin1", o, o + 2) === "II";
  const u16 = (p) => (le ? exif.readUInt16LE(o + p) : exif.readUInt16BE(o + p));
  const u32 = (p) => (le ? exif.readUInt32LE(o + p) : exif.readUInt32BE(o + p));
  const ifd = (p) => {
    const t = {};
    for (let i = 0, n = u16(p); i < n; i++) { const e = p + 2 + 12 * i; t[u16(e)] = { val: u32(e + 8), short: u16(e + 8) }; }
    return t;
  };
  const sub = ifd(u32(4))[0x8769];
  const f35 = sub && ifd(sub.val)[0xa405]?.short;
  return f35 ? (f35 * Math.hypot(img.w, img.h)) / 43.27 : null;
}
const f = fArg ?? (await focalPx());
if (!f) throw new Error("no focal length in the photo's EXIF: give it with --f");

/* ------------------------------------------ the repeat, the rulers, the cards */

const { windows: found, win } = repeatWindows(img, { across0, along0, notCloth });
const cards = cardClicks.map((c) => cardPx(img, [[c[0], c[1]], [c[2], c[3]], [c[4], c[5]], [c[6], c[7]]]));
const scale0 = scaleArg ?? (cards.length ? Math.hypot(cards[0][1][0] - cards[0][0][0], cards[0][1][1] - cards[0][0][1]) / 10 : null);
if (!scale0) throw new Error("say about how many px a cm with --scale, to read the rulers");
const rulers = readRulers(img, rulerLines, scale0);

/* ------------------------------------------------------------- the camera */

const { p, M, windows, dropped, cut, camera, pxPerCmAtCentre } = fitCamera(img, { windows: found, across0, along0, rulers, rulerCount: rulerLines.length, cards, f, scale0 });

/* ------------------------------------------------------------- the report */

const { rulers: rulerFit, alongByEachRuler: alone, cards: cardReport } = camera;
console.log(`${photo}: ${windows.length} windows of ${win} px (${camera.windows.across.n} across, ${camera.windows.along.n} along); f ${f.toFixed(0)} px`);
if (dropped.length) console.log(`left out: ${dropped.length} window(s) that matched the wrong place, missing the first fit by ${dropped.map((q) => Math.round(q.miss)).join(", ")} px (over ${cut.toFixed(0)}): ${dropped.map((q) => `${q.kind} at ${q.cx},${q.cy}`).join("; ")}`);
console.log(`camera: ${camera.tiltDeg}° from straight down, ${camera.heightCm} cm above the cloth; ${pxPerCmAtCentre.toFixed(2)} px a cm at the photo's centre`);
console.log(`the repeat (to check repeat.mjs by): ${p.A.toFixed(2)} cm across, shift ${p.s.toFixed(2)}, ${p.L.toFixed(2)} cm along`);
console.log(`the windows miss the fitted repeat by ${camera.windows.across.rms} px across and ${camera.windows.along.rms} px along (rms): the cloth's own unevenness`);
rulerFit.forEach((r) => console.log(`ruler ${r.ruler}: ${r.points} readings, the camera within ${(r.worst * 100).toFixed(2)}% of each`));
if (alone) console.log(`each ruler alone: the repeat along ${alone.join(" / ")} cm`);
cardReport.forEach((c) => console.log(`card ${c.card}: sides ${c.sidesCm.join(", ")} cm, corner ${c.cornerDeg}°: ${c.flat ? "flat" : "NOT flat (a side or the corner off)"}, printed at ${(c.printedAt * 100).toFixed(1)}%${Math.abs(c.printedAt - 1) > 0.01 ? " — NOT 100%: check its ruler with a real one" : ""}`));
console.log("\nfor the record's source:");
console.log(JSON.stringify({ photo, homography: M.map((row) => row.map((v) => +v.toPrecision(10))), orient: "along", notCloth, camera }));

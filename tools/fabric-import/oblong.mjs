/*
  A real fabric's tile of one true print repeat (2026-12-18): oblong, and
  offset where the print is — `across` cm wide, `along` cm long, each repeat
  across lying `shift` cm further along than the one before it. The yellow
  floral's: 8.0 × 15.1 cm, 1.0 cm (0.5 was the first estimate; the photo fits
  1.0 best — see its record's `mismatchByShift`).

  Such a lattice has no rectangle that repeats, so the site draws the tile
  sheared by the shift (see `fabricRepeat` in src/lib/fabrics/patterns.ts),
  and the tile holds the cloth sheared back the other way: its column at u is
  the cloth's column at u, taken u × shift / across further along. Laid and
  sheared, every flower lands where the cloth has it.

  It is made from the record's own photo, tape, orient, area (its corner) and
  colour gains, as `makeTile` makes a square one: straightened, the light
  evened (`flatten`), the edges made to meet where the cloth differs least
  (`makeSeamless`), the ground's light evened row by row and column by column
  (`evenGroundBands`, over the bands test's 2.5 cm), recoloured.

  usage: node tools/fabric-import/oblong.mjs <fabric id> <across> <along> <shift> <out.webp> [preview.png]
         node tools/fabric-import/oblong.mjs <fabric id> --find
  --find measures the repeat on the evened photo: how well the cloth matches
  itself moved `across` (with each shift) and `along`.
*/
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { applyGains, encode, evenGroundBands, flatten, hex, loadPhoto, makeSeamless, meanColor, measure, rectify, repeatTile, wrapScore } from "./core.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const R = 60; // the tile's px a cm, as every real tile's
const O_CM = 0.5; // the overlap the seams are found in: less than the tool's 2 cm, for the photo has only some 15 cm along clear

const [id, ...rest] = process.argv.slice(2);
const record = JSON.parse(readFileSync(join(ROOT, "src/lib/data/realFabrics.json"), "utf8")).find((r) => r.id === id);
if (!record) throw new Error(`no real fabric ${id}`);
const src = record.source;
const img = await loadPhoto(join(ROOT, "fabric-photos", src.photo));
const { model } = measure(img, { tape: src.tape, ruler: src.ruler });

/* the cloth from the area's corner, straightened and evened: `w` × `h` cm */
function evenCloth(w, h) {
  const region = rectify(img, model, src.orient, src.area.u, src.area.v, Math.round(w * R), Math.round(h * R), R, 3);
  const covered = region.inside.reduce((s, v) => s + v, 0) / region.inside.length;
  const { img: even, spread } = flatten(region, { cellPx: Math.round(R / 2), knotPx: Math.round(1.5 * R) });
  return { even, covered, spread };
}

/* bilinear, in the evened cloth's pixels */
function sample(im, x, y, out) {
  const x0 = Math.max(0, Math.min(im.w - 2, Math.floor(x)));
  const y0 = Math.max(0, Math.min(im.h - 2, Math.floor(y)));
  const fx = Math.min(1, Math.max(0, x - x0)), fy = Math.min(1, Math.max(0, y - y0));
  for (let c = 0; c < 3; c++) {
    const a = im.data[(y0 * im.w + x0) * 3 + c], b = im.data[(y0 * im.w + x0 + 1) * 3 + c];
    const d = im.data[((y0 + 1) * im.w + x0) * 3 + c], e = im.data[((y0 + 1) * im.w + x0 + 1) * 3 + c];
    out[c] = (a * (1 - fx) + b * fx) * (1 - fy) + (d * (1 - fx) + e * fx) * fy;
  }
}

if (rest[0] === "--find") {
  /* how far the cloth differs from itself moved (dx, dy) cm, where the photo has cloth both places: low is a repeat */
  const [fw, fh] = [Number(rest[1] ?? 12), Number(rest[2] ?? 18)];
  const region = rectify(img, model, src.orient, src.area.u, src.area.v, Math.round(fw * R), Math.round(fh * R), R, 2);
  const covered = region.inside.reduce((s, v) => s + v, 0) / region.inside.length;
  const { img: even } = flatten(region, { cellPx: Math.round(R / 2), knotPx: Math.round(1.5 * R) });
  console.log(`${fw} x ${fh} cm from the area's corner: covered ${(covered * 100).toFixed(1)}%`);
  if (rest[3]) writeFileSync(rest[3], await encode(applyGains(even, src.gains), "png"));
  const lum = (x, y) => { const o = (y * even.w + x) * 3; return 0.2126 * even.data[o] + 0.7152 * even.data[o + 1] + 0.0722 * even.data[o + 2]; };
  const diff = (dx, dy) => {
    const [ox, oy] = [Math.round(dx * R), Math.round(dy * R)];
    let e = 0, n = 0;
    for (let y = 0; y < even.h; y += 2) for (let x = 0; x < even.w; x += 2) {
      const x2 = x + ox, y2 = y + oy;
      if (x2 < 0 || y2 < 0 || x2 >= even.w || y2 >= even.h || !region.inside[y * even.w + x] || !region.inside[y2 * even.w + x2]) continue;
      e += Math.abs(lum(x, y) - lum(x2, y2)); n++;
    }
    return n > 2000 ? e / n : NaN;
  };
  /* the best match near each of the two lattice steps, in 0.1 cm steps */
  const best = (xs, ys) => {
    let b = { e: Infinity };
    for (const dx of xs) for (const dy of ys) { const e = diff(dx, dy); if (e < b.e) b = { e, dx, dy }; }
    return b;
  };
  const range = (a, z) => Array.from({ length: Math.round((z - a) * 10) + 1 }, (_, k) => +(a + k / 10).toFixed(1));
  const base = diff(1.5, 1.5);
  const a = best(range(6.5, 9.5), range(-2, 2));
  const b = best(range(-1.5, 1.5), range(13, 17));
  console.log(`across step: ${a.dx} cm with ${a.dy} cm along (${(a.e / base).toFixed(3)} of a 1.5 cm move)`);
  console.log(`along step: ${b.dy} cm with ${b.dx} cm across (${(b.e / base).toFixed(3)})`);
  for (const [dx, dy] of [[8, 0.5], [8, -0.5], [8, 0], [0, 15.1], [8, 15.6], [8, -14.6]]) console.log(`  (${dx}, ${dy}): ${(diff(dx, dy) / base).toFixed(3)}`);
  process.exit(0);
}

const [across, along, shift] = rest.slice(0, 3).map(Number);
const [out, preview] = rest.slice(3);
const NW = Math.round(across * R), NH = Math.round(along * R), O = Math.round(O_CM * R);
const t = shift / across;
/*
  Where it is cut: the tile's corner (u, v) in cm, and the clear cloth — the
  photo's tape and clear ruler lie outside it. A point the tile needs outside
  it is the cloth one or more repeats away inside it, by the print's own
  lattice: (across, shift) and (0, along).
*/
const AT = { u: Number(process.env.AT_U ?? 6.6), v: Number(process.env.AT_V ?? -16.2) };
const CLEAR = { u0: 6.5, v0: -16.3, u1: 22.9, v1: Number(process.env.CLEAR_V ?? -0.85) };
const region = rectify(img, model, src.orient, CLEAR.u0, CLEAR.v0, Math.round((CLEAR.u1 - CLEAR.u0) * R), Math.round((CLEAR.v1 - CLEAR.v0) * R), R, 3);
const covered = region.inside.reduce((s, v) => s + v, 0) / region.inside.length;
const { img: even, spread } = flatten(region, { cellPx: Math.round(R / 2), knotPx: Math.round(1.5 * R) });
const inClear = (U, V) => U >= CLEAR.u0 + 0.05 && U <= CLEAR.u1 - 0.05 && V >= CLEAR.v0 + 0.05 && V <= CLEAR.v1 - 0.05;
const moves = [];
for (let a = -3; a <= 3; a++) for (let b = -2; b <= 2; b++) if (a || b) moves.push([a, b]);
moves.sort((m, n) => Math.hypot(m[0] * across, m[0] * shift + m[1] * along) - Math.hypot(n[0] * across, n[0] * shift + n[1] * along));
let borrowed = 0, outside = 0;
const sheared = { data: new Float32Array((NW + O) * (NH + O) * 3), w: NW + O, h: NH + O };
const px = [0, 0, 0];
for (let j = 0; j < NH + O; j++) {
  for (let i = 0; i < NW + O; i++) {
    let U = AT.u + (i + 0.5) / R;
    let V = AT.v + (j + 0.5) / R + ((i + 0.5) / R) * t;
    if (!inClear(U, V)) {
      const m = moves.find(([a, b]) => inClear(U + a * across, V + a * shift + b * along));
      if (m) { U += m[0] * across; V += m[0] * shift + m[1] * along; borrowed++; } else outside++;
    }
    sample(even, (U - CLEAR.u0) * R - 0.5, (V - CLEAR.v0) * R - 0.5, px);
    const o = (j * (NW + O) + i) * 3;
    sheared.data[o] = px[0]; sheared.data[o + 1] = px[1]; sheared.data[o + 2] = px[2];
  }
}
const { img: seamless, mismatch } = makeSeamless(sheared, NW, O, NH);
/* what `flatten` leaves at the clear cloth's edges, which the tile is cut to, would come back as a band every repeat */
const { img: tile, rows: rowFix, cols: colFix } = evenGroundBands(seamless, Math.round(2.5 * R));
const coloured = applyGains(tile, src.gains);
writeFileSync(out, await encode(coloured, "webp"));
if (preview) {
  /* three across and two along, laid as the site lays them: sheared by the shift */
  const W3 = NW * 3, H2 = NH * 2;
  const view = { data: new Float32Array(W3 * H2 * 3), w: W3, h: H2 };
  for (let y = 0; y < H2; y++) for (let x = 0; x < W3; x++) {
    const v = (((y - x * t) % NH) + NH) % NH;
    const s = (Math.floor(v) * NW + (x % NW)) * 3;
    const o = (y * W3 + x) * 3;
    view.data[o] = coloured.data[s]; view.data[o + 1] = coloured.data[s + 1]; view.data[o + 2] = coloured.data[s + 2];
  }
  writeFileSync(preview, await encode(view, "png"));
}
console.log(JSON.stringify({ tilePx: NW, tileHeightPx: NH, cmPerPixel: across / NW, shiftCm: shift, at: AT, clear: CLEAR, borrowed: +(borrowed / ((NW + O) * (NH + O))).toFixed(4), outside, covered: +covered.toFixed(4), lightSpread: +spread.toFixed(4), mismatch: +mismatch.toFixed(4), groundBands: { rows: +rowFix.toFixed(4), cols: +colFix.toFixed(4) }, wrap: wrapScore(coloured), color: hex(meanColor(coloured)) }));
void repeatTile;

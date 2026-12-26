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

  It is made from the record's own photo, card or tape, orient and
  colour gains, as `makeTile` makes a square one: straightened, the light
  evened (`flatten`), the edges made to meet where the cloth differs least
  (`makeSeamless`), the ground's light evened row by row and column by column
  (`evenGroundBands`, over the bands test's 2.5 cm), recoloured.

  usage: node tools/fabric-import/oblong.mjs <fabric id> <across> <along> <shift> <out.webp> [preview.png]
                [--clear u0,v0,u1,v1] [--at u,v] [--overlap cm] [--color #RRGGBB]
  The numbers come from `repeat.mjs`, which finds them. `--clear` is the
  cloth the tile may take from: a rectangle in the tile's cm, clear of the
  card, the tape and the ruler. `--at` is the tile's corner (default: just
  inside the clear corner). Without them, the record's own (`source.oblong`)
  are used, which is how the yellow floral's is made again. `--overlap` is the
  band the seams are found in (default 0.5 cm, the record's own if it has
  one): wider lets a seam go round a motif, where the photo has the cloth.
  `--color` recolours the tile so its mean is that colour, in place of the
  record's gains, and prints the gains it used: for a new photo of a fabric
  whose colour is kept until it is checked against the cloth.
*/
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { applyGains, encode, evenGroundBands, flatten, hex, loadPhoto, makeSeamless, meanColor, modelOf, rectify, wrapScore } from "./core.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
export const R = 60; // the tile's px a cm, as every real tile's
const O_DEFAULT = 0.5; // the overlap the seams are found in: less than the tool's 2 cm, for the first photo had only some 15 cm along clear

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

/**
 * The tile, before its colour: `across` × `along` cm with the `shift`, cut at
 * `at` (the tile's corner, cm) from the `clear` cloth (u0, v0, u1, v1 in the
 * tile's cm), its seams found in an `overlapCm` band. Linear RGB at R px a cm.
 */
export function cutOblong(img, model, orient, { across, along, shift, clear: CLEAR, at, overlapCm }) {
  const NW = Math.round(across * R), NH = Math.round(along * R), O = Math.round(overlapCm * R);
  const t = shift / across;
  /*
    Where it is cut: the tile's corner (u, v) in cm, and the clear cloth — the
    photo's tape and clear ruler lie outside it. A point the tile needs outside
    it is the cloth one or more repeats away inside it, by the print's own
    lattice: (across, shift) and (0, along).
  */
  const AT = at ?? { u: CLEAR.u0 + 0.1, v: CLEAR.v0 + 0.1 };
  const region = rectify(img, model, orient, CLEAR.u0, CLEAR.v0, Math.round((CLEAR.u1 - CLEAR.u0) * R), Math.round((CLEAR.v1 - CLEAR.v0) * R), R, 3);
  const covered = region.inside.reduce((s, v) => s + v, 0) / region.inside.length;
  const { img: even, spread, ground } = flatten(region, { cellPx: Math.round(R / 2), knotPx: Math.round(1.5 * R) });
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
  const { img: tile, rows, cols } = evenGroundBands(seamless, Math.round(2.5 * R));
  return {
    tile, NW, NH, O, t, at: AT, clear: CLEAR, ground,
    borrowed: borrowed / ((NW + O) * (NH + O)), outside, covered, spread, mismatch, groundBands: { rows, cols },
  };
}

/** Three across and two along, laid as the site lays them: sheared by the shift. */
export function previewOf(coloured, NW, NH, t) {
  const W3 = NW * 3, H2 = NH * 2;
  const view = { data: new Float32Array(W3 * H2 * 3), w: W3, h: H2 };
  for (let y = 0; y < H2; y++) for (let x = 0; x < W3; x++) {
    const v = (((y - x * t) % NH) + NH) % NH;
    const s = (Math.floor(v) * NW + (x % NW)) * 3;
    const o = (y * W3 + x) * 3;
    view.data[o] = coloured.data[s]; view.data[o + 1] = coloured.data[s + 1]; view.data[o + 2] = coloured.data[s + 2];
  }
  return view;
}

/* ------------------------------------------------------------------ main */

/* run, not imported (a drive letter may come either case on Windows) */
if (process.argv[1] && resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  const [id, ...rest] = process.argv.slice(2);
  /* --clear u0,v0,u1,v1 and --at u,v, taken out of the arguments wherever they are */
  const flag = (name) => {
    const i = rest.indexOf(name);
    if (i < 0) return undefined;
    const v = rest.splice(i, 2)[1].split(",").map(Number);
    if (v.some((n) => !Number.isFinite(n))) throw new Error(`${name} takes numbers, comma separated`);
    return v;
  };
  const clearArg = flag("--clear"), atArg = flag("--at"), overlapArg = flag("--overlap");
  const colorAt = rest.indexOf("--color");
  const colorArg = colorAt >= 0 ? rest.splice(colorAt, 2)[1] : undefined;
  if (colorArg !== undefined && !/^#[0-9a-f]{6}$/i.test(colorArg)) throw new Error("--color takes #RRGGBB");
  const record = JSON.parse(readFileSync(join(ROOT, "src/lib/data/realFabrics.json"), "utf8")).find((r) => r.id === id);
  if (!record) throw new Error(`no real fabric ${id}`);
  const src = record.source;
  const img = await loadPhoto(join(ROOT, "fabric-photos", src.photo));
  const model = modelOf(img, src);
  const [across, along, shift] = rest.slice(0, 3).map(Number);
  const [out, preview] = rest.slice(3);
  const overlapCm = overlapArg ? overlapArg[0] : !clearArg && src.oblong?.overlapCm ? src.oblong.overlapCm : O_DEFAULT;
  const clear = clearArg ? { u0: clearArg[0], v0: clearArg[1], u1: clearArg[2], v1: clearArg[3] } : src.oblong?.clear;
  if (!clear) throw new Error("say where the clear cloth is: --clear u0,v0,u1,v1, in the tile's cm (the import page shows them), the cloth only");
  const at = atArg ? { u: atArg[0], v: atArg[1] } : !clearArg && src.oblong?.at ? src.oblong.at : undefined;
  const cut = cutOblong(img, model, src.orient, { across, along, shift, clear, at, overlapCm });
  const { tile, NW, NH, t } = cut;
  /* the record's gains, or those that bring the tile's mean to --color (linear light, channel by channel) */
  const toLinear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const gains = colorArg
    ? meanColor(tile).map((m, c) => toLinear(parseInt(colorArg.slice(1 + 2 * c, 3 + 2 * c), 16) / 255) / m)
    : src.gains;
  const coloured = applyGains(tile, gains);
  writeFileSync(out, await encode(coloured, "webp"));
  if (preview) writeFileSync(preview, await encode(previewOf(coloured, NW, NH, t), "png"));
  console.log(JSON.stringify({ tilePx: NW, tileHeightPx: NH, cmPerPixel: across / NW, shiftCm: shift, at: cut.at, clear: cut.clear, overlapCm, borrowed: +cut.borrowed.toFixed(4), outside: cut.outside, covered: +cut.covered.toFixed(4), lightSpread: +cut.spread.toFixed(4), mismatch: +cut.mismatch.toFixed(4), groundBands: { rows: +cut.groundBands.rows.toFixed(4), cols: +cut.groundBands.cols.toFixed(4) }, gains: gains.map((g) => +g.toFixed(6)), wrap: wrapScore(coloured), color: hex(meanColor(coloured)) }));
}

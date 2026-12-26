/*
  A print's repeat, found from its photo (2026-12-18). It finds how far across
  the cloth repeats, how far along, and how far each repeat across lies
  further along: the shift between columns. Every candidate gets a match
  score, so the choice can be seen and checked. Plain cloth and stripes are
  reported as such.

  usage: node tools/fabric-import/repeat.mjs <fabric id> [--clear u0,v0,u1,v1]
         node tools/fabric-import/repeat.mjs --selftest

  The fabric must have been saved once from the import page: the finder uses
  its record's photo, card or tape, orient and ruler. The cloth is straightened
  and its light evened, as the tile is (`rectify`, `flatten`). The cloth looked
  at is chosen in this order:
    1. `--clear`, a rectangle in the tile's cm (the import page shows them);
    2. else the rectangle a tile of it was cut from (`source.oblong.clear`);
    3. else the whole photo, less the card, the tape and the ruler. The rest
       of the photo must then be cloth (see SHOP-CHECKLIST.md).
  Whichever it is, the record's `notCloth` rectangles (photo px: x0, y0, x1,
  y1) are left out too: the cards, the rulers, cloth off the board.

  How: the cloth is compared with itself moved by every (dx, dy) at once, as
  a normalised correlation over the pixels both places have, computed with
  FFTs. A score of 100% means the move lands every motif on its twin; about 0
  means it lands them anywhere. The repeat is the lattice of the best moves:
    along: the shortest move straight down the length that matches;
    across: the shortest move across the width that matches, at whatever
      distance along suits it best. That distance is the shift.
  A move is judged only where at least 35% of the cloth is in both places.
  So the longest repeat a photo can show is about 65% of its clear cloth, and
  the finder says when the photo is too short.

  Plain cloth: nothing matches beyond a motif's width, so any square tile
  will do. Stripes: the cloth matches itself however far it moves one way,
  so only the other way has a repeat. The tile is then a whole number of
  stripes across that way, and any length the other.
*/
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const MIN_OVERLAP = 0.35; // a move is judged only where at least this share of the cloth is in both places
const STRONG = 0.35; // a repeat matches at least this well...
const NEAR_BEST = 0.8; // ...and nearly as well as the best of its kind: a nearer, weaker match is part of a repeat
const SAME = 0.75; // cloth this alike however far it moves one way does not change that way (stripes)
const HIGH_PASS_CM = 5; // slow light the evening left is taken out before comparing
const PRINT_FROM_CM = 1; // a print's repeat is looked for from here: below it, a match is the weave (0.29 cm in the card photo)

/* ------------------------------------------------------------------ FFT */

const pow2 = (n) => 2 ** Math.ceil(Math.log2(Math.max(2, n)));

function fft1(re, im, n, inverse) {
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      let t = re[i]; re[i] = re[j]; re[j] = t;
      t = im[i]; im[i] = im[j]; im[j] = t;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    const ang = ((2 * Math.PI) / len) * (inverse ? 1 : -1);
    for (let k = 0; k < half; k++) {
      const cr = Math.cos(ang * k), ci = Math.sin(ang * k);
      for (let i = k; i < n; i += len) {
        const b = i + half;
        const xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
        re[b] = re[i] - xr; im[b] = im[i] - xi;
        re[i] += xr; im[i] += xi;
      }
    }
  }
  if (inverse) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
}

/** In place; `P` columns by `Q` rows, row by row in the arrays. */
function fft2(re, im, P, Q, inverse) {
  const n = Math.max(P, Q);
  const r = new Float64Array(n), i2 = new Float64Array(n);
  for (let y = 0; y < Q; y++) {
    const o = y * P;
    for (let x = 0; x < P; x++) { r[x] = re[o + x]; i2[x] = im[o + x]; }
    fft1(r, i2, P, inverse);
    for (let x = 0; x < P; x++) { re[o + x] = r[x]; im[o + x] = i2[x]; }
  }
  for (let x = 0; x < P; x++) {
    for (let y = 0; y < Q; y++) { r[y] = re[y * P + x]; i2[y] = im[y * P + x]; }
    fft1(r, i2, Q, inverse);
    for (let y = 0; y < Q; y++) { re[y * P + x] = r[y]; im[y * P + x] = i2[y]; }
  }
}

/** Σ_p a(p) b(p + d), for every d, from the two spectra. */
function xcorr(A, B, P, Q) {
  const re = new Float64Array(P * Q), im = new Float64Array(P * Q);
  for (let i = 0; i < P * Q; i++) {
    re[i] = A.re[i] * B.re[i] + A.im[i] * B.im[i];
    im[i] = A.re[i] * B.im[i] - A.im[i] * B.re[i];
  }
  fft2(re, im, P, Q, true);
  return re;
}

/* --------------------------------------------------------------- finding */

/** Each pixel less the mean of the cloth within `r` px of it, where there is cloth. */
function highPass(f, mask, w, h, r) {
  const W = w + 1;
  const sf = new Float64Array(W * (h + 1)), sm = new Float64Array(W * (h + 1));
  for (let y = 0; y < h; y++) {
    let rf = 0, rm = 0;
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      rf += mask[i] ? f[i] : 0; rm += mask[i];
      sf[(y + 1) * W + x + 1] = sf[y * W + x + 1] + rf;
      sm[(y + 1) * W + x + 1] = sm[y * W + x + 1] + rm;
    }
  }
  const box = (s, x0, y0, x1, y1) => s[y1 * W + x1] - s[y0 * W + x1] - s[y1 * W + x0] + s[y0 * W + x0];
  const out = new Float64Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!mask[i]) continue;
      const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
      out[i] = f[i] - box(sf, x0, y0, x1, y1) / box(sm, x0, y0, x1, y1);
    }
  }
  return out;
}

/**
 * The cloth compared with itself moved by every (dx, dy) px at once: `ncc(dx, dy)`, the
 * normalised correlation over the pixels both places have (NaN where under 35% of the
 * cloth is in both). `R` is the px a cm.
 */
export function correlate({ lum, mask, w, h, R }) {
  const count = mask.reduce((s, v) => s + v, 0);
  const f = highPass(lum, mask, w, h, Math.round(HIGH_PASS_CM * R));
  let mean = 0;
  for (let i = 0; i < w * h; i++) if (mask[i]) mean += f[i] / count;
  let spread = 0;
  for (let i = 0; i < w * h; i++) if (mask[i]) { f[i] -= mean; spread += (f[i] * f[i]) / count; }
  const contrast = Math.sqrt(spread) / Math.max(1e-9, lum.reduce((s, v, i) => s + (mask[i] ? v : 0), 0) / count);

  const P = pow2(2 * w), Q = pow2(2 * h);
  const spectrum = (value) => {
    const re = new Float64Array(P * Q), im = new Float64Array(P * Q);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) re[y * P + x] = value(y * w + x);
    fft2(re, im, P, Q, false);
    return { re, im };
  };
  const Fm = spectrum((i) => mask[i]);
  const Ff = spectrum((i) => mask[i] * f[i]);
  const Ff2 = spectrum((i) => mask[i] * f[i] * f[i]);
  const N = xcorr(Fm, Fm, P, Q), S1 = xcorr(Ff, Fm, P, Q), Q1 = xcorr(Ff2, Fm, P, Q), C = xcorr(Ff, Ff, P, Q);
  const at = (dx, dy) => (((dy % Q) + Q) % Q) * P + (((dx % P) + P) % P);
  const least = Math.max(MIN_OVERLAP * count, 20 * R * R);
  /** the match for a move of (dx, dy) px: NaN where too little of the cloth is in both places */
  const ncc = (dx, dy) => {
    if (Math.abs(dx) >= w || Math.abs(dy) >= h) return NaN;
    const i = at(dx, dy), j = at(-dx, -dy);
    const n = N[i];
    if (!(n >= least)) return NaN;
    const s1 = S1[i], s2 = S1[j];
    const v1 = Q1[i] - (s1 * s1) / n, v2 = Q1[j] - (s2 * s2) / n;
    if (v1 <= 1e-12 * n || v2 <= 1e-12 * n) return NaN;
    return (C[i] - (s1 * s2) / n) / Math.sqrt(v1 * v2);
  };
  return { ncc, count, contrast, N, at, least };
}

/**
 * The repeat of the cloth in `lum` (luminance, `w` × `h` px at `R` px a cm,
 * x across the width, y down the length), where `mask` is 1.
 */
export function findRepeat({ lum, mask, w, h, R }) {
  const { ncc, count, contrast, N, at, least } = correlate({ lum, mask, w, h, R });
  /** in cm, between the pixels */
  const nccCm = (u, v) => {
    const x = u * R, y = v * R, x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
    const a = ncc(x0, y0), b = ncc(x0 + 1, y0), c = ncc(x0, y0 + 1), d = ncc(x0 + 1, y0 + 1);
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
  };
  /* the furthest move each way that still has the cloth it needs */
  let maxX = 0, maxY = 0;
  while (maxX + 1 < w && N[at(maxX + 1, 0)] >= least) maxX++;
  while (maxY + 1 < h && N[at(0, maxY + 1)] >= least) maxY++;
  const cm = (px) => +(px / R).toFixed(2);
  const out = {
    R,
    clearCm: [cm(w), cm(h)],
    clothShare: +(count / (w * h)).toFixed(3),
    contrast: +contrast.toFixed(4),
    longestAcrossCm: cm(maxX),
    longestAlongCm: cm(maxY),
  };

  /* the motif's own width each way: how far a move goes before the match stops falling */
  const settle = (score, most) => {
    let k = 1, prev = score(0);
    for (; k <= most; k++) {
      const s = score(k);
      if (!(s < prev) || s < 0.2) break;
      prev = s;
    }
    return k;
  };
  const rx = settle((k) => ncc(k, 0), maxX), ry = settle((k) => ncc(0, k), maxY);

  /* stripes, or cloth with no change at all one way */
  const lowest = (score, from, to) => {
    let m = Infinity;
    for (let k = from; k <= to; k++) m = Math.min(m, score(k));
    return m;
  };
  const sameAlong = maxY > R && lowest((k) => ncc(0, k), Math.round(R), maxY) >= SAME;
  const sameAcross = maxX > R && lowest((k) => ncc(k, 0), Math.round(R), maxX) >= SAME;

  /* the peaks of a score along one line of moves, from `from` to `to` px, strongest first */
  const peaks = (score, from, to) => {
    const s = [];
    for (let k = from - 1; k <= to + 1; k++) s.push(score(k));
    const found = [];
    for (let k = from; k <= to; k++) {
      const v = s[k - from + 1];
      if (!(v >= s[k - from] && v >= s[k - from + 2])) continue;
      /* between the pixels: the top of the parabola through the three */
      const a = s[k - from], c = s[k - from + 2], den = a - 2 * v + c;
      const off = Number.isFinite(den) && den < 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / den)) : 0;
      found.push({ px: k + off, score: v });
    }
    return found.sort((p, q) => q.score - p.score);
  };
  /* the nearest peak that matches well and nearly as well as the best: one whole repeat, not a part or a multiple */
  const chosen = (list) => {
    const best = list.reduce((m, p) => Math.max(m, p.score), -Infinity);
    return list.filter((p) => p.score >= STRONG && p.score >= NEAR_BEST * best).sort((p, q) => p.px - q.px)[0];
  };
  const pct = (s) => Math.round(s * 100);

  if (contrast < 0.004 || (sameAlong && sameAcross)) return { ...out, kind: "plain", say: "plain: no pattern to repeat" };

  if (sameAlong || sameAcross) {
    /* stripes: the repeat is the other way */
    const score = sameAlong ? (k) => ncc(k, 0) : (k) => ncc(0, k);
    const list = peaks(score, sameAlong ? rx : ry, sameAlong ? maxX : maxY);
    const one = chosen(list);
    const way = sameAlong ? "across" : "along";
    if (!one) return { ...out, kind: "plain", say: `plain: the same all the way ${sameAlong ? "along" : "across"}, and no repeat ${way}` };
    const period = one.px / R;
    return {
      ...out,
      kind: sameAlong ? "stripes down the length" : "stripes across the width",
      [way]: +period.toFixed(2),
      score: pct(one.score),
      candidates: list.slice(0, 6).map((p) => ({ [way]: cm(p.px), match: pct(p.score) })).sort((p, q) => p[way] - q[way]),
    };
  }

  /* a print: along first — the shortest straight move down the length that matches (a roller repeats straight) */
  const near = Math.max(1, Math.round(0.2 * R));
  const alongScore = (k) => {
    let m = -Infinity;
    for (let dx = -near; dx <= near; dx++) m = Math.max(m, ncc(dx, k));
    return Number.isFinite(m) ? m : NaN;
  };
  const fromX = Math.max(rx, Math.round(PRINT_FROM_CM * R)), fromY = Math.max(ry, Math.round(PRINT_FROM_CM * R));
  const alongList = peaks(alongScore, fromY, maxY);
  const along = chosen(alongList);

  /* across: the shortest move across that matches, at the best distance along — the shift */
  const reach = along ? Math.floor(along.px / 2) : maxY;
  const across = [];
  for (let k = fromX - 1; k <= maxX + 1; k++) {
    let best = { score: NaN, dy: 0 };
    for (let dy = -reach; dy <= reach; dy++) {
      const s = ncc(k, dy);
      if (s > best.score || (Number.isNaN(best.score) && Number.isFinite(s))) best = { score: s, dy };
    }
    across.push({ k, ...best });
  }
  const acrossList = peaks((k) => across[k - fromX + 1]?.score ?? NaN, fromX, maxX).map((p) => {
    const k = Math.round(p.px);
    const dy = across[k - fromX + 1].dy;
    /* the shift between the pixels: the top of the parabola down that column */
    const a = ncc(k, dy - 1), b = ncc(k, dy), c = ncc(k, dy + 1), den = a - 2 * b + c;
    const off = Number.isFinite(den) && den < 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / den)) : 0;
    return { ...p, shiftPx: dy + off };
  });
  const one = chosen(acrossList);
  /* the best moves either way, kept even when none is a repeat, so a verdict of plain can be judged too */
  const candidatesAcross = acrossList.slice(0, 6)
    .map((p) => ({ across: cm(p.px), shift: cm(p.shiftPx), match: pct(p.score) }))
    .sort((p, q) => p.across - q.across);
  const candidatesAlong = alongList.slice(0, 6).map((p) => ({ along: cm(p.px), match: pct(p.score) })).sort((p, q) => p.along - q.along);
  if (!one && !along) return { ...out, kind: "plain", say: "plain: nothing matches beyond a motif's width", candidatesAcross, candidatesAlong };

  const result = { ...out, kind: "print", candidatesAcross, candidatesAlong };
  if (one) {
    result.across = cm(one.px);
    let shift = one.shiftPx / R;
    if (along) {
      const L = along.px / R;
      shift = ((((shift + L / 2) % L) + L) % L) - L / 2;
    }
    result.shift = +shift.toFixed(2);
    result.acrossScore = pct(one.score);
    /* every shift near the best, in quarter centimetres, and none: the choice as it was made by hand */
    const A = one.px / R;
    const steps = new Set([0, result.shift]);
    for (let q = -4; q <= 4; q++) steps.add(+(Math.round(result.shift * 4) / 4 + q / 4).toFixed(2));
    result.shifts = [...steps].sort((p, q) => p - q)
      .map((s) => ({ shift: s, match: pct(nccCm(A, s)), ...(s === result.shift ? { best: true } : {}) }))
      .filter((s) => Number.isFinite(s.match));
  }
  if (along) {
    result.along = cm(along.px);
    result.alongScore = pct(along.score);
  } else {
    result.alongMissing = `no repeat along within ${cm(maxY)} cm: the clear cloth is ${cm(h)} cm long, and a repeat is found only up to about 65% of it`;
  }
  return result;
}

/* -------------------------------------------------------------- the photo */

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

/** A saved fabric's cloth, straightened and evened: its luminance, and where it is clear. */
export async function clothOf(record, clearArg) {
  const core = await import("./core.mjs");
  const src = record.source;
  const img = await core.loadPhoto(join(ROOT, "fabric-photos", src.photo));
  const model = core.modelOf(img, src);
  const given = clearArg ? clearArg.split(",").map(Number) : null;
  const clear = given ? { u0: given[0], v0: given[1], u1: given[2], v1: given[3] } : src.oblong?.clear ?? core.photoBounds(img, model, src.orient);
  const whole = !given && !src.oblong?.clear;
  const Wcm = clear.u1 - clear.u0, Hcm = clear.v1 - clear.v0;
  const R = Math.min(10, 500 / Math.max(Wcm, Hcm));
  const w = Math.round(Wcm * R), h = Math.round(Hcm * R);
  const region = core.rectify(img, model, src.orient, clear.u0, clear.v0, w, h, R, 4);
  const { img: even } = core.flatten(region, { cellPx: Math.max(3, Math.round(R / 2)), knotPx: Math.round(1.5 * R) });
  const lum = new Float64Array(w * h), mask = new Uint8Array(w * h);
  /* the card, the tape and the ruler are not cloth: in the world's cm, the card is its own rectangle, the tape and the ruler lines */
  const ruler = src.ruler ? [model.toWorld(...src.ruler.a), model.toWorld(...src.ruler.b)] : null;
  const offLine = ([px, py], [[ax, ay], [bx, by]]) => {
    const L = Math.hypot(bx - ax, by - ay);
    return Math.abs((bx - ax) * (py - ay) - (by - ay) * (px - ax)) / L;
  };
  let masked = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const o = i * 3;
      lum[i] = 0.2126 * even.data[o] + 0.7152 * even.data[o + 1] + 0.0722 * even.data[o + 2];
      if (!region.inside[i]) continue;
      const [X, Y] = core.tileToWorld(src.orient, clear.u0 + (x + 0.5) / R, clear.v0 + (y + 0.5) / R);
      let cloth = true;
      /* the card model puts the card at X −h..0, Y 0..w (see `makeCardModel`); its paper reaches past the corner squares */
      if (whole && src.card) cloth = !(X > -src.card.hMm / 10 - 2 && X < 2 && Y > -2 && Y < src.card.wMm / 10 + 2);
      if (whole && src.tape) cloth = Math.abs(X) > 2;
      if (cloth && whole && ruler) cloth = offLine([X, Y], ruler) > 3;
      if (cloth && src.notCloth) {
        const [px, py] = model.toImage(X, Y);
        cloth = !src.notCloth.some(([x0, y0, x1, y1]) => px >= x0 && px <= x1 && py >= y0 && py <= y1);
      }
      if (!cloth) masked++;
      mask[i] = cloth ? 1 : 0;
    }
  }
  return { record, lum, mask, w, h, R, clear, whole, masked: masked / (w * h) };
}

/* ------------------------------------------------------------- self-test */

/** Cloth made to order: a known repeat (or none), in a known light, to check the finder on. */
function made(kind, Wcm, Hcm, R, seed = 1) {
  let s = seed;
  const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const w = Math.round(Wcm * R), h = Math.round(Hcm * R);
  const lum = new Float64Array(w * h), mask = new Uint8Array(w * h).fill(1);
  /* a weave everywhere: fine noise */
  for (let i = 0; i < w * h; i++) lum[i] = 0.5 + 0.02 * (rand() - 0.5);
  const blobs = Array.from({ length: 4 }, () => ({ u: rand(), v: rand(), r: 0.4 + 0.5 * rand(), d: 0.15 + 0.2 * rand() }));
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const u = x / R, v = y / R;
      let add = 0;
      if (kind.stripes === "down") add = 0.2 * (Math.cos((2 * Math.PI * u) / kind.period) > 0.3 ? 1 : 0);
      if (kind.stripes === "across") add = 0.2 * (Math.cos((2 * Math.PI * v) / kind.period) > 0.3 ? 1 : 0);
      if (kind.lattice) {
        const { A, L, s: sh } = kind.lattice;
        /* the motifs of the cell this point is in, and its neighbours' */
        const col = Math.floor(u / A);
        for (let dc = -1; dc <= 1; dc++) {
          const c = col + dc;
          const vv = v - c * sh;
          const row = Math.floor(vv / L);
          for (let dr = -1; dr <= 1; dr++) {
            for (const b of blobs) {
              const bu = (c + b.u) * A, bv = (row + dr + b.v) * L + c * sh;
              const d2 = (u - bu) ** 2 + (v - bv) ** 2;
              if (d2 < 4 * b.r * b.r) add -= b.d * Math.exp(-d2 / (2 * (b.r / 2) ** 2));
            }
          }
        }
      }
      lum[y * w + x] = Math.max(0.01, lum[y * w + x] + add) * (1 + 0.04 * (v / Hcm - 0.5)); // a little light left across the photo
    }
  }
  if (kind.card) {
    /* a card lying on the cloth, masked out */
    for (let y = Math.round(2 * R); y < Math.round(8 * R); y++) for (let x = Math.round(3 * R); x < Math.round(13 * R); x++) mask[y * w + x] = 0;
  }
  return { lum, mask, w, h, R };
}

function selftest() {
  const R = 10;
  const close = (a, b, tol) => typeof a === "number" && Math.abs(a - b) <= tol;
  const cases = [
    { name: "plain cloth", cloth: made({}, 30, 30, R), ok: (r) => r.kind === "plain" },
    { name: "stripes down the length, 2.5 cm", cloth: made({ stripes: "down", period: 2.5 }, 30, 30, R), ok: (r) => r.kind === "stripes down the length" && close(r.across, 2.5, 0.06) },
    { name: "stripes across the width, 3.0 cm", cloth: made({ stripes: "across", period: 3 }, 30, 30, R), ok: (r) => r.kind === "stripes across the width" && close(r.along, 3, 0.06) },
    { name: "print 8.0 × 15.1 cm, shift 1.0", cloth: made({ lattice: { A: 8, L: 15.1, s: 1 } }, 30, 40, R, 7), ok: (r) => r.kind === "print" && close(r.across, 8, 0.06) && close(r.shift, 1, 0.06) && close(r.along, 15.1, 0.06) },
    { name: "print 6.0 × 10.0 cm, a half drop (shift 5.0)", cloth: make2(), ok: (r) => r.kind === "print" && close(r.across, 6, 0.06) && close(Math.abs(r.shift), 5, 0.06) && close(r.along, 10, 0.06) },
    { name: "print 8.0 × 15.1 cm, shift 1.0, a photo only 16 cm long", cloth: made({ lattice: { A: 8, L: 15.1, s: 1 } }, 25, 16, R, 7), ok: (r) => r.kind === "print" && close(r.across, 8, 0.06) && close(r.shift, 1, 0.1) && r.along === undefined && !!r.alongMissing },
    { name: "print 8.0 × 15.1 cm, shift 1.0, a card on it", cloth: made({ lattice: { A: 8, L: 15.1, s: 1 }, card: true }, 30, 40, R, 7), ok: (r) => r.kind === "print" && close(r.across, 8, 0.06) && close(r.shift, 1, 0.06) && close(r.along, 15.1, 0.06) },
  ];
  function make2() { return made({ lattice: { A: 6, L: 10, s: 5 } }, 30, 30, R, 3); }
  let failed = 0;
  for (const c of cases) {
    const r = findRepeat(c.cloth);
    const pass = c.ok(r);
    if (!pass) failed++;
    console.log(`${pass ? "PASS" : "FAIL"} ${c.name}: ${say(r).split("\n")[0]}`);
    if (!pass) console.log(JSON.stringify(r));
  }
  console.log(`${cases.length - failed} passed, ${failed} failed`);
  return failed;
}

/* ------------------------------------------------------------------ say */

function say(r) {
  const lines = [];
  if (r.kind === "plain") {
    lines.push(`${r.say}. Any square tile will do: the import page's.`);
    if (r.candidatesAcross?.length) lines.push(`  the nearest misses across: ${r.candidatesAcross.map((c) => `${c.across.toFixed(2)} cm with ${c.shift.toFixed(2)} shift ${c.match}%`).join(", ")}`);
    if (r.candidatesAlong?.length) lines.push(`  the nearest misses along: ${r.candidatesAlong.map((c) => `${c.along.toFixed(2)} cm ${c.match}%`).join(", ")}`);
    return lines.join("\n");
  }
  if (r.kind !== "print") {
    const way = r.across !== undefined ? "across" : "along";
    lines.push(`${r.kind}: a repeat of ${r[way].toFixed(2)} cm ${way} (match ${r.score}%), the same all the way ${way === "across" ? "along" : "across"}.`);
    lines.push(`  candidates ${way}: ${r.candidates.map((c) => `${c[way].toFixed(2)} cm ${c.match}%`).join(", ")}`);
    return lines.join("\n");
  }
  const parts = [];
  if (r.across !== undefined) parts.push(`${r.across.toFixed(2)} cm across, shift ${r.shift.toFixed(2)} cm (match ${r.acrossScore}%)`);
  if (r.along !== undefined) parts.push(`${r.along.toFixed(2)} cm along (match ${r.alongScore}%)`);
  lines.push(`print: ${parts.join("; ") || "no repeat found"}.`);
  if (r.alongMissing) lines.push(`  along: ${r.alongMissing}.`);
  if (r.candidatesAcross?.length) lines.push(`  across: ${r.candidatesAcross.map((c) => `${c.across.toFixed(2)} cm with ${c.shift.toFixed(2)} shift ${c.match}%`).join(", ")}`);
  if (r.shifts?.length) lines.push(`  the shift at ${r.across.toFixed(2)} cm across: ${r.shifts.map((s) => `${s.shift.toFixed(2)} ${s.match}%${s.best ? " (best)" : ""}`).join(", ")}`);
  if (r.candidatesAlong?.length) lines.push(`  along: ${r.candidatesAlong.map((c) => `${c.along.toFixed(2)} cm ${c.match}%`).join(", ")}`);
  return lines.join("\n");
}

/* ------------------------------------------------------------------ main */

/* run, not imported (a drive letter may come either case on Windows) */
if (process.argv[1] && resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  const [id, ...rest] = process.argv.slice(2);
  if (!id) {
    console.log("usage: node tools/fabric-import/repeat.mjs <fabric id> [--clear u0,v0,u1,v1] | --selftest");
    process.exit(1);
  }
  if (id === "--selftest") process.exit(selftest() ? 1 : 0);
  const clearAt = rest.indexOf("--clear");
  const record = JSON.parse(readFileSync(join(ROOT, "src/lib/data/realFabrics.json"), "utf8")).find((r) => r.id === id);
  if (!record) throw new Error(`no real fabric ${id}: save it from the import page first`);
  const cloth = await clothOf(record, clearAt >= 0 ? rest[clearAt + 1] : undefined);
  const r = findRepeat(cloth);
  const { clear } = cloth;
  console.log(`${id}: the cloth from (${clear.u0.toFixed(1)}, ${clear.v0.toFixed(1)}) to (${clear.u1.toFixed(1)}, ${clear.v1.toFixed(1)}) cm` +
    `${cloth.whole ? ", the whole photo less the card, tape and ruler" : ""}: ${r.clearCm[0]} × ${r.clearCm[1]} cm at ${+cloth.R.toFixed(1)} px a cm, ` +
    `${Math.round(r.clothShare * 100)}% of it cloth; a repeat can be found up to ${r.longestAcrossCm} cm across and ${r.longestAlongCm} cm along.`);
  console.log(say(r));
  if (r.kind === "print" && r.across !== undefined) {
    const along = r.along !== undefined ? r.along.toFixed(1) : "<along>";
    console.log(`\nthe tile: node tools/fabric-import/oblong.mjs ${id} ${r.across.toFixed(1)} ${along} ${r.shift.toFixed(1)} <out.webp> <preview.png>`);
    if (r.along === undefined) console.log("  (the along repeat needs a photo with more cloth along: at least twice the repeat, 35 cm for most prints)");
  } else if (r.kind !== "print" && r.kind !== "plain") {
    const way = r.across !== undefined ? "across" : "along";
    const n = Math.max(1, Math.round(10 / r[way]));
    console.log(`\nthe tile: a square of ${(n * r[way]).toFixed(2)} cm on the import page (${n} × ${r[way].toFixed(2)} cm), so the stripes meet.`);
  }
}

/*
  The fabric import tool's processing — plain functions, no UI. Private: it is
  not part of the site (nothing under src/ or public/ imports it).

  The steps, in order:
    1. scale     — the printed card's four corner squares (best: they fix the
                   scale, the turn and the phone's tilt in every direction), or
                   two clicked marks on the tape and the distance between them;
                   then the tape's own millimetre ticks between the two marks
                   show whether the phone was tilted along it, and how much:
                   that drift is corrected (perspective).
    2. straighten — the photo is resampled onto a true centimetre grid: the
                   card or the tape exactly level (or upright), the same px a
                   cm everywhere.
    3. light     — a gentle surface fitted to the plain ground is divided out:
                   no bright or dark band.
    4. seamless  — the marked square is made to repeat by cutting its wrap
                   seams along the path where the cloth differs least (through
                   the plain ground between motifs): a print is never blurred
                   or ghosted, its motifs stay whole and at their true size.
    5. colour    — the card's white and light-grey squares set the white
                   balance (a gain for each channel, in linear light); the
                   photo's brightness is kept.

  Everything is in linear light from the photo's sRGB.
*/
import sharp from "sharp";

/* ---------------------------------------------------------------- colour */

const LIN = new Float32Array(256);
for (let i = 0; i < 256; i++) {
  const c = i / 255;
  LIN[i] = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}
/** linear 0..1 → sRGB 0..255 */
export function toByte(v) {
  const c = v <= 0 ? 0 : v >= 1 ? 1 : v;
  const s = c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
  return Math.round(s * 255);
}
export const hex = ([r, g, b]) => "#" + [r, g, b].map((v) => toByte(v).toString(16).padStart(2, "0")).join("").toUpperCase();

/* ----------------------------------------------------------------- photo */

/** The photo upright (its EXIF turn applied), as sRGB bytes. */
export async function loadPhoto(file) {
  const { data, info } = await sharp(file).rotate().removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return { w: info.width, h: info.height, data };
}

/** Linear RGB at (x, y) in photo pixels (pixel centres at +0.5), bilinear; null outside. */
function sampleInto(img, x, y, out) {
  x -= 0.5;
  y -= 0.5;
  if (x < 0 || y < 0 || x > img.w - 1 || y > img.h - 1) return false;
  let x0 = Math.floor(x);
  let y0 = Math.floor(y);
  if (x0 >= img.w - 1) x0 = img.w - 2;
  if (y0 >= img.h - 1) y0 = img.h - 2;
  const fx = x - x0;
  const fy = y - y0;
  const d = img.data;
  const i00 = (y0 * img.w + x0) * 3;
  const i10 = i00 + 3;
  const i01 = i00 + img.w * 3;
  const i11 = i01 + 3;
  const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
  for (let c = 0; c < 3; c++) out[c] = LIN[d[i00 + c]] * w00 + LIN[d[i10 + c]] * w10 + LIN[d[i01 + c]] * w01 + LIN[d[i11 + c]] * w11;
  return true;
}

/** sRGB luminance (0..255) at a point, bilinear — for reading the tape's ticks. */
function lumaAt(img, x, y) {
  x -= 0.5;
  y -= 0.5;
  const x0 = Math.max(0, Math.min(img.w - 2, Math.floor(x)));
  const y0 = Math.max(0, Math.min(img.h - 2, Math.floor(y)));
  const fx = Math.min(1, Math.max(0, x - x0));
  const fy = Math.min(1, Math.max(0, y - y0));
  const g = (a, b) => {
    const i = (b * img.w + a) * 3;
    return 0.299 * img.data[i] + 0.587 * img.data[i + 1] + 0.114 * img.data[i + 2];
  };
  return g(x0, y0) * (1 - fx) * (1 - fy) + g(x0 + 1, y0) * fx * (1 - fy) + g(x0, y0 + 1) * (1 - fx) * fy + g(x0 + 1, y0 + 1) * fx * fy;
}

/* ----------------------------------------------------------------- scale */

const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);

/**
 * The tape's millimetre ticks between the two marks: the local px a cm every
 * 3 cm along it, and the drift of that scale — `k`, from √(scale) falling
 * linearly along the tape, which is what a tilted phone does to a flat tape.
 */
export function tapeTicks(img, A, B, cm) {
  const L = dist(A, B);
  const t = [(B[0] - A[0]) / L, (B[1] - A[1]) / L];
  const n = [t[1], -t[0]];
  const mm = L / (cm * 10);
  const step = 0.25;
  const count = Math.floor(L / step);
  const profile = (off) => {
    const p = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const s = i * step;
      let v = 0;
      for (let k = -2; k <= 2; k++) v += lumaAt(img, A[0] + t[0] * s + n[0] * (off + k), A[1] + t[1] * s + n[1] * (off + k));
      p[i] = v / 5;
    }
    return p;
  };
  /* normalised autocorrelation of a stretch of profile at a lag (in samples, fractional) */
  const ac = (p, from, to, lag) => {
    let m = 0;
    for (let i = from; i < to; i++) m += p[i];
    m /= to - from;
    const l0 = Math.floor(lag), f = lag - l0;
    let s = 0, z = 0;
    for (let i = from; i + l0 + 1 < to; i++) {
      const a = p[i] - m;
      const b = (p[i + l0] - m) * (1 - f) + (p[i + l0 + 1] - m) * f;
      s += a * b;
      z += a * a;
    }
    return z > 0 ? s / z : 0;
  };
  /* which line along the tape crosses its ticks: the one most periodic at a millimetre */
  let best = { off: 0, strength: -1, p: null };
  const reach = Math.max(40, Math.min(250, 8 * mm * 1.5));
  for (let off = -reach; off <= reach; off += Math.max(2, mm / 3)) {
    const p = profile(off);
    const strength = ac(p, 0, count, mm / step) - ac(p, 0, count, mm / 2 / step);
    if (strength > best.strength) best = { off, strength, p };
  }
  const p = best.p;
  /* the local period in windows of 3 cm, refined on the tenth tick */
  const win = Math.round((30 * mm) / step);
  const points = [];
  for (let st = 0; st + win <= count; st += Math.round(win / 2)) {
    let bl = 0, bv = -2;
    for (let lag = (0.85 * mm) / step; lag <= (1.15 * mm) / step; lag += 0.25) {
      const v = ac(p, st, st + win, lag);
      if (v > bv) [bv, bl] = [v, lag];
    }
    let b10 = 0, v10 = -2;
    for (let lag = 10 * bl - 1.5 / step; lag <= 10 * bl + 1.5 / step; lag += 0.25) {
      const v = ac(p, st, st + win, lag);
      if (v > v10) [v10, b10] = [v, lag];
    }
    if (v10 > 0.2) points.push({ v: (st + win / 2) * step, pxPerCm: (b10 * step) / 10 * 10 });
  }
  /* √scale = α − β·v, least squares, then once more without points off by over 1% */
  const fit = (pts) => {
    const n_ = pts.length;
    if (n_ < 3) return null;
    let sv = 0, sy = 0, svv = 0, svy = 0;
    for (const q of pts) {
      const y = Math.sqrt(q.pxPerCm);
      sv += q.v; sy += y; svv += q.v * q.v; svy += q.v * y;
    }
    const beta = -(n_ * svy - sv * sy) / (n_ * svv - sv * sv);
    const alpha = (sy + beta * sv) / n_;
    return { alpha, beta };
  };
  let f = fit(points);
  let used = points;
  if (f) {
    used = points.filter((q) => Math.abs((f.alpha - f.beta * q.v) ** 2 / q.pxPerCm - 1) < 0.01);
    f = fit(used) ?? f;
  }
  if (!f || used.length < 4) return { ok: false, k: 0, points, used: used.length, offset: best.off };
  const k = f.beta / f.alpha;
  /* how far the scale drifts from the first mark to the second */
  const drift = (1 - k * L) ** 2 - 1;
  return { ok: true, k, drift, points, used: used.length, offset: best.off };
}

/**
 * The map from the cloth (cm) to the photo (px): X across the tape, Y along
 * it from the first mark, a tilt along the tape (`k` from `tapeTicks`) taken
 * out. `a` is the px a cm at the first mark; `c` the tilt.
 */
export function makeModel(tape, k = 0) {
  const { a: A, b: B, cm } = tape;
  const L = dist(A, B);
  const t = [(B[0] - A[0]) / L, (B[1] - A[1]) / L];
  const n = [t[1], -t[0]];
  const a = L / (cm * (1 - k * L));
  const c = a * k;
  return {
    a,
    c,
    k,
    angleDeg: (Math.atan2(t[0], t[1]) * 180) / Math.PI,
    /** cloth cm → photo px */
    toImage(X, Y) {
      const d = 1 + c * Y;
      const v = (a * Y) / d;
      const w = (a * X) / d;
      return [A[0] + v * t[0] + w * n[0], A[1] + v * t[1] + w * n[1]];
    },
    /** photo px → cloth cm */
    toWorld(x, y) {
      const rx = x - A[0], ry = y - A[1];
      const v = rx * t[0] + ry * t[1];
      const w = rx * n[0] + ry * n[1];
      const Y = v / (a - c * v);
      return [(w * (1 + c * Y)) / a, Y];
    },
  };
}

/** The cloth's distance, in cm, between two photo points — as the model reads it. */
export const clothCm = (model, p, q) => {
  const [x1, y1] = model.toWorld(p[0], p[1]);
  const [x2, y2] = model.toWorld(q[0], q[1]);
  return Math.hypot(x2 - x1, y2 - y1);
};

/* ------------------------------------------------------------------ card */

/*
  The printed calibration card (Mishmishah card v1): four black corner
  squares, their centres 100 mm apart across and 60 mm down; the top-left one
  has a white centre. Lying flat on the cloth, its four centres fix the cloth's
  whole plane in the photo — scale, turn and the phone's tilt — as one
  projective map (a homography), with nothing left to estimate.
*/

/**
 * The centre of the dark square at or beside a click: Otsu's threshold in a
 * window round the click, the dark patch the click is in (or the nearest one),
 * its centroid. The window grows until the patch fits inside it. `hollow` is
 * the card's top-left square: light at its centre.
 */
export function snapSquare(img, p) {
  let r = Math.round(Math.max(img.w, img.h) * 0.025);
  for (let attempt = 0; attempt < 4; attempt++, r *= 2) {
    const x0 = Math.max(0, Math.floor(p[0] - r)), x1 = Math.min(img.w - 1, Math.ceil(p[0] + r));
    const y0 = Math.max(0, Math.floor(p[1] - r)), y1 = Math.min(img.h - 1, Math.ceil(p[1] + r));
    const w = x1 - x0 + 1, h = y1 - y0 + 1;
    const L = new Float32Array(w * h);
    const hist = new Float64Array(256);
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        const o = ((y0 + j) * img.w + x0 + i) * 3;
        const v = 0.299 * img.data[o] + 0.587 * img.data[o + 1] + 0.114 * img.data[o + 2];
        L[j * w + i] = v;
        hist[Math.min(255, Math.round(v))]++;
      }
    }
    let sum = 0;
    for (let t = 0; t < 256; t++) sum += t * hist[t];
    let sumB = 0, wB = 0, best = -1, thr = 128;
    for (let t = 0; t < 256; t++) {
      wB += hist[t];
      if (!wB) continue;
      const wF = w * h - wB;
      if (!wF) break;
      sumB += t * hist[t];
      const between = wB * wF * (sumB / wB - (sum - sumB) / wF) ** 2;
      if (between > best) { best = between; thr = t + 0.5; }
    }
    const cx = Math.round(p[0] - 0.5) - x0, cy = Math.round(p[1] - 0.5) - y0;
    let seed = -1, nearest = Infinity;
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        if (L[j * w + i] >= thr) continue;
        const d = (i - cx) ** 2 + (j - cy) ** 2;
        if (d < nearest) { nearest = d; seed = j * w + i; }
      }
    }
    if (seed < 0) break;
    const seen = new Uint8Array(w * h);
    const stack = [seed];
    seen[seed] = 1;
    let n = 0, sx = 0, sy = 0, cut = false;
    while (stack.length) {
      const k = stack.pop();
      const i = k % w, j = (k - i) / w;
      n++; sx += i; sy += j;
      if ((i === 0 && x0 > 0) || (j === 0 && y0 > 0) || (i === w - 1 && x1 < img.w - 1) || (j === h - 1 && y1 < img.h - 1)) cut = true;
      for (let dj = -1; dj <= 1; dj++) {
        for (let di = -1; di <= 1; di++) {
          const ii = i + di, jj = j + dj;
          if (ii < 0 || jj < 0 || ii >= w || jj >= h) continue;
          const kk = jj * w + ii;
          if (!seen[kk] && L[kk] < thr) { seen[kk] = 1; stack.push(kk); }
        }
      }
    }
    if (cut) continue;
    const mx = sx / n, my = sy / n;
    let light = 0, all = 0;
    for (let dj = -2; dj <= 2; dj++) {
      for (let di = -2; di <= 2; di++) {
        const ii = Math.round(mx) + di, jj = Math.round(my) + dj;
        if (ii < 0 || jj < 0 || ii >= w || jj >= h) continue;
        all++;
        if (L[jj * w + ii] >= thr) light++;
      }
    }
    return { p: [x0 + mx + 0.5, y0 + my + 0.5], hollow: light > all / 2, found: true, sizePx: Math.sqrt(n) };
  }
  return { p: [p[0], p[1]], hollow: false, found: false, sizePx: 0 };
}

/** The four snapped corners in the card's own order — top-left (the white-centred one), top-right, bottom-right, bottom-left — clockwise as seen. */
function orderCorners(s) {
  const cx = s.reduce((t, q) => t + q.p[0], 0) / s.length;
  const cy = s.reduce((t, q) => t + q.p[1], 0) / s.length;
  const sorted = [...s].sort((a, b) => Math.atan2(a.p[1] - cy, a.p[0] - cx) - Math.atan2(b.p[1] - cy, b.p[0] - cx));
  const hollow = sorted.filter((q) => q.hollow);
  const hollowFound = hollow.length === 1;
  let start = sorted.indexOf(hollow[0]);
  if (!hollowFound) {
    /* no single white centre seen: the corner nearest the photo's top-left */
    start = 0;
    sorted.forEach((q, i) => { if (q.p[0] + q.p[1] < sorted[start].p[0] + sorted[start].p[1]) start = i; });
  }
  return { order: [...sorted.slice(start), ...sorted.slice(0, start)], hollowFound };
}

/** The projective map through four point pairs, exactly (8 equations, 8 unknowns): [h11 … h33] with h33 = 1. */
function homography(src, dst) {
  const M = [], y = [];
  for (let i = 0; i < 4; i++) {
    const [p, q] = src[i], [x, yy] = dst[i];
    M.push([p, q, 1, 0, 0, 0, -p * x, -q * x]); y.push(x);
    M.push([0, 0, 0, p, q, 1, -p * yy, -q * yy]); y.push(yy);
  }
  return [...solve(M, y), 1];
}
const applyH = (H, p, q) => {
  const d = H[6] * p + H[7] * q + H[8];
  return [(H[0] * p + H[1] * q + H[2]) / d, (H[3] * p + H[4] * q + H[5]) / d];
};
function invert3([a, b, c, d, e, f, g, h, i]) {
  const A = e * i - f * h, B = f * g - d * i, C = d * h - e * g;
  const det = a * A + b * B + c * C;
  return [A, c * h - b * i, b * f - c * e, B, a * i - c * g, c * d - a * f, C, b * g - a * h, a * e - b * d].map((v) => v / det);
}

/**
 * The map from the cloth (cm) to the photo (px) through the card's four
 * corner centres (photo px, in the card's order). The axes are the tape's
 * (see makeModel), the card's top edge standing for the tape: Y along it from
 * the top-left centre, X square to it, away from the card. `a` is the px a cm
 * at the card's middle.
 */
export function makeCardModel(corners, wCm, hCm) {
  const H = homography([[0, 0], [wCm, 0], [wCm, hCm], [0, hCm]], corners);
  const Hi = invert3(H);
  const scaleAt = (p, q) => {
    const e = 0.01;
    const [x0, y0] = applyH(H, p, q), [x1, y1] = applyH(H, p + e, q), [x2, y2] = applyH(H, p, q + e);
    return Math.sqrt(Math.abs((x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0))) / e;
  };
  const [TL, TR, BR, BL] = corners;
  return {
    a: scaleAt(wCm / 2, hCm / 2),
    angleDeg: (Math.atan2(TR[1] - TL[1], TR[0] - TL[0]) * 180) / Math.PI,
    edges: { top: dist(TL, TR), right: dist(TR, BR), bottom: dist(BL, BR), left: dist(TL, BL) },
    toImage: (X, Y) => applyH(H, Y, -X),
    toWorld(x, y) {
      const [p, q] = applyH(Hi, x, y);
      return [-q, p];
    },
  };
}

/** The ruler's check, for either scale: its two marks read on the cloth against the distance typed (a warning past 2%). */
function rulerCheck(out, model, ruler, flatCm) {
  if (!(ruler && ruler.a && ruler.b && ruler.cm)) return;
  const cm = clothCm(model, ruler.a, ruler.b);
  const cmFlat = flatCm(ruler.a, ruler.b);
  out.ruler = { typed: ruler.cm, measured: cm, off: cm / ruler.cm - 1, measuredUncorrected: cmFlat, offUncorrected: cmFlat / ruler.cm - 1 };
  if (Math.abs(out.ruler.off) > 0.02) out.warnings.push(`The scale and the ruler disagree by ${(out.ruler.off * 100).toFixed(1)}% (more than 2%).`);
}

/**
 * The map from the cloth (cm) to the photo (px) as a 3 × 3 matrix, row by row
 * (2026-12-20): a camera fitted by `camera.mjs` to the photo's rulers and the
 * print's own repeat, when no single card can be trusted for the whole photo.
 * The cloth's axes are the tile's, with `orient` "along": X across the width,
 * Y down the length. `a` is the px a cm at the cloth's origin, which
 * `camera.mjs` puts where the photo's centre is.
 */
export function makeHomographyModel(M) {
  const H = M.flat();
  const Hi = invert3(H);
  const toImage = (X, Y) => applyH(H, X, Y);
  const e = 0.01, [x0, y0] = toImage(0, 0), [x1, y1] = toImage(e, 0), [x2, y2] = toImage(0, e);
  return {
    a: Math.sqrt(Math.abs((x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0))) / e,
    toImage,
    toWorld: (x, y) => applyH(Hi, x, y),
  };
}

/** A saved record's model, as the import page made it: from its card when it has one, else from its tape — or from its fitted camera (`homography`). */
export function modelOf(img, src) {
  if (src.homography) return makeHomographyModel(src.homography);
  return src.card
    ? measureCard(img, { card: { pts: src.card.corners, wMm: src.card.wMm, hMm: src.card.hMm }, ruler: src.ruler }).model
    : measure(img, { tape: src.tape, ruler: src.ruler }).model;
}

/** The scale from the card: its four corner clicks snapped to the squares' centres, put in order, and the ruler checked against it. */
export function measureCard(img, { card, ruler }) {
  const wMm = card.wMm ?? 100, hMm = card.hMm ?? 60;
  const snapped = card.pts.map((p) => snapSquare(img, p));
  const { order, hollowFound } = orderCorners(snapped);
  const model = makeCardModel(order.map((s) => s.p), wMm / 10, hMm / 10);
  const e = model.edges;
  const average = ((e.top + e.bottom) / (wMm / 10) + (e.left + e.right) / (hMm / 10)) / 4;
  const out = {
    method: "card",
    pxPerCm: model.a,
    pxPerCmAverage: average,
    tiltDeg: model.angleDeg,
    perspective: { drift: e.right / e.left - 1, across: e.bottom / e.top - 1 },
    card: { corners: order.map((s) => s.p.map((v) => +v.toFixed(1))), wMm, hMm },
    warnings: [],
  };
  order.forEach((s, i) => { if (!s.found) out.warnings.push(`Corner ${i + 1}: no black square found by the click — click its centre again.`); });
  if (!hollowFound) out.warnings.push("The corner with the white centre was not seen: the one nearest the photo's top-left was taken as the card's top-left.");
  rulerCheck(out, model, ruler, (p, q) => dist(p, q) / average);
  out.warning = out.warnings.join(" ") || null;
  return { model, report: out };
}

/*
  The tile's own axes, (U, V) in cm: the cloth's length (its warp) runs down
  the tile, as it runs down a garment. With the tape (or the card's top edge)
  laid across the width, selvedge to selvedge, it runs along U; laid along the
  length, along V. Both are turns of the photo, never a mirror image.
*/
export function tileToWorld(orient, U, V) {
  return orient === "along" ? [U, V] : [-V, U];
}
export function worldToTile(orient, X, Y) {
  return orient === "along" ? [X, Y] : [Y, -X];
}

/** Where the whole photo lands on the tile's axes, in cm. */
export function photoBounds(img, model, orient) {
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (let i = 0; i <= 8; i++) {
    for (const [x, y] of [[(img.w * i) / 8, 0], [(img.w * i) / 8, img.h], [0, (img.h * i) / 8], [img.w, (img.h * i) / 8]]) {
      const [X, Y] = model.toWorld(x, y);
      const [U, V] = worldToTile(orient, X, Y);
      u0 = Math.min(u0, U); u1 = Math.max(u1, U); v0 = Math.min(v0, V); v1 = Math.max(v1, V);
    }
  }
  return { u0, v0, u1, v1 };
}

/**
 * The cloth from (U0, V0), `wPx` × `hPx` at `R` px a cm, straightened: linear
 * RGB, each pixel the mean of `ss`² samples (the photo has more px a cm than
 * the tile). `inside` marks pixels the photo covers.
 */
export function rectify(img, model, orient, U0, V0, wPx, hPx, R, ss = 2) {
  const out = new Float32Array(wPx * hPx * 3);
  const inside = new Uint8Array(wPx * hPx);
  const px = [0, 0, 0];
  for (let j = 0; j < hPx; j++) {
    for (let i = 0; i < wPx; i++) {
      let r = 0, g = 0, b = 0, n = 0;
      for (let sj = 0; sj < ss; sj++) {
        for (let si = 0; si < ss; si++) {
          const U = U0 + (i + (si + 0.5) / ss) / R;
          const V = V0 + (j + (sj + 0.5) / ss) / R;
          const [X, Y] = tileToWorld(orient, U, V);
          const [x, y] = model.toImage(X, Y);
          if (sampleInto(img, x, y, px)) {
            r += px[0]; g += px[1]; b += px[2]; n++;
          }
        }
      }
      const o = (j * wPx + i) * 3;
      if (n) {
        out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n;
        inside[j * wPx + i] = n === ss * ss ? 1 : 0;
      }
    }
  }
  return { data: out, w: wPx, h: hPx, inside };
}

/* ----------------------------------------------------------------- light */

function solve(M, y) {
  const n = y.length;
  const a = M.map((row, i) => [...row, y[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r;
    [a[c], a[p]] = [a[p], a[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = a[r][c] / a[c][c];
      for (let k = c; k <= n; k++) a[r][k] -= f * a[c][k];
    }
  }
  return a.map((row, i) => row[n] / row[i]);
}

/**
 * Evens out the light: the ground's colour is read cell by cell (`cellPx`), a
 * smooth surface is fitted to it per channel (splines, a knot every `knotPx`:
 * supple enough for a soft shadow's edge, too stiff to follow a motif) and it is
 * divided out, so the ground is one colour everywhere: its own average.
 * Returns the light's spread across the area before (max/min − 1).
 */
export function flatten(img, { cellPx, knotPx } = {}) {
  const { data, w, h } = img;
  const lum = (o) => 0.2126 * data[o] + 0.7152 * data[o + 1] + 0.0722 * data[o + 2];
  const cell = cellPx ?? Math.max(6, Math.round(Math.min(w, h) / 24));
  const knot = knotPx ?? cell * 3;

  /* the ground, cell by cell: the colour of each cell's lighter pixels (60th–95th by luminance) — a motif
     darkens a cell's darker pixels, not its ground, and a shadow lowers a whole cell, which is what is wanted */
  const cells = [];
  for (let y0 = 0; y0 < h; y0 += cell) {
    for (let x0 = 0; x0 < w; x0 += cell) {
      const px = [];
      for (let y = y0; y < Math.min(h, y0 + cell); y++) for (let x = x0; x < Math.min(w, x0 + cell); x++) px.push((y * w + x) * 3);
      if (px.length < 9) continue;
      px.sort((p, q) => lum(p) - lum(q));
      const keep = px.slice(Math.floor(px.length * 0.6), Math.max(Math.floor(px.length * 0.6) + 1, Math.floor(px.length * 0.95)));
      const g = [0, 1, 2].map((c) => keep.reduce((s, o) => s + data[o + c], 0) / keep.length);
      cells.push({ x: Math.min(w, x0 + cell / 2), y: Math.min(h, y0 + cell / 2), g, l: 0.2126 * g[0] + 0.7152 * g[1] + 0.0722 * g[2] });
    }
  }

  /* the light: a smooth surface (cubic B-splines, a knot every `knot` px, bent as little as the cells allow), fitted
     to the cells and refitted with an odd cell (a big motif, a fold's highlight) weighed down */
  const nu = Math.max(1, Math.round(w / knot)), nv = Math.max(1, Math.round(h / knot));
  const mu = nu + 3, mv = nv + 3, m = mu * mv;
  const bs = (t, n) => {
    const k = Math.min(n - 1, Math.max(0, Math.floor(t)));
    const s = Math.min(1, Math.max(0, t - k)), s2 = s * s, s3 = s2 * s;
    return [k, [(1 - s) ** 3 / 6, (3 * s3 - 6 * s2 + 4) / 6, (-3 * s3 + 3 * s2 + 3 * s + 1) / 6, s3 / 6]];
  };
  const basisAt = (x, y) => {
    const [ku, bu] = bs((x / w) * nu, nu), [kv, bv] = bs((y / h) * nv, nv);
    const idx = [], val = [];
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { idx.push((kv + j) * mu + ku + i); val.push(bv[j] * bu[i]); }
    return { idx, val };
  };
  for (const c of cells) c.b = basisAt(c.x, c.y);
  /* the bending: second differences along each axis */
  const P = Array.from({ length: m }, () => new Float64Array(m));
  const bend = (a, b, c2) => { const ids = [a, b, c2], wts = [1, -2, 1]; for (let p = 0; p < 3; p++) for (let q = 0; q < 3; q++) P[ids[p]][ids[q]] += wts[p] * wts[q]; };
  for (let j = 0; j < mv; j++) for (let i = 0; i + 2 < mu; i++) bend(j * mu + i, j * mu + i + 1, j * mu + i + 2);
  for (let j = 0; j + 2 < mv; j++) for (let i = 0; i < mu; i++) bend(j * mu + i, (j + 1) * mu + i, (j + 2) * mu + i);
  const lambda = 0.3;
  let weights = cells.map(() => 1);
  let coef = null;
  const fitAt = (b, cf) => b.idx.reduce((s, id, k) => s + cf[id] * b.val[k], 0);
  for (let pass = 0; pass < 4; pass++) {
    const A = Array.from({ length: m }, (_, i) => Float64Array.from(P[i], (v) => v * lambda));
    const Y = [0, 1, 2].map(() => new Float64Array(m));
    cells.forEach((c, k) => {
      const wk = weights[k];
      if (!wk) return;
      const { idx, val } = c.b;
      for (let p = 0; p < 16; p++) {
        for (let q = 0; q < 16; q++) A[idx[p]][idx[q]] += wk * val[p] * val[q];
        for (let ch = 0; ch < 3; ch++) Y[ch][idx[p]] += wk * val[p] * c.g[ch];
      }
    });
    coef = [0, 1, 2].map((ch) => solve(A.map((row) => [...row]), [...Y[ch]]));
    /* Tukey's weights from each cell's departure from the fitted light */
    const res = cells.map((c) => c.l / Math.max(1e-6, 0.2126 * fitAt(c.b, coef[0]) + 0.7152 * fitAt(c.b, coef[1]) + 0.0722 * fitAt(c.b, coef[2])) - 1);
    const mad = res.map(Math.abs).sort((p, q) => p - q)[Math.floor(res.length / 2)] || 1e-6;
    const cut = 4 * 1.4826 * mad;
    weights = res.map((r) => (Math.abs(r) < cut ? (1 - (r / cut) ** 2) ** 2 : 0));
  }

  /* the ground's average colour: each channel's fitted light, averaged */
  const mean = [0, 0, 0];
  let lmin = Infinity, lmax = -Infinity;
  for (const c of cells) {
    const f = coef.map((cf) => fitAt(c.b, cf));
    for (let ch = 0; ch < 3; ch++) mean[ch] += f[ch] / cells.length;
    const l = 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2];
    lmin = Math.min(lmin, l);
    lmax = Math.max(lmax, l);
  }
  const out = new Float32Array(data.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const b = basisAt(x + 0.5, y + 0.5);
      const o = (y * w + x) * 3;
      for (let ch = 0; ch < 3; ch++) out[o + ch] = (data[o + ch] * mean[ch]) / Math.max(1e-6, fitAt(b, coef[ch]));
    }
  }
  return { img: { ...img, data: out }, spread: lmax / lmin - 1, ground: mean };
}

/* -------------------------------------------------------------- seamless */

/** Least-cost path across a cost grid of `len` steps × `span` positions, moving ±1 a step. Optional cyclic closing (`laps` 3). */
function seam(cost, len, span, cyclic) {
  const L = cyclic ? 3 * len : len;
  const at = (s, p) => cost[(s % len) * span + p];
  const acc = new Float64Array(L * span);
  const from = new Int8Array(L * span);
  for (let p = 0; p < span; p++) acc[p] = at(0, p);
  for (let s = 1; s < L; s++) {
    for (let p = 0; p < span; p++) {
      let best = acc[(s - 1) * span + p], d = 0;
      if (p > 0 && acc[(s - 1) * span + p - 1] < best) [best, d] = [acc[(s - 1) * span + p - 1], -1];
      if (p < span - 1 && acc[(s - 1) * span + p + 1] < best) [best, d] = [acc[(s - 1) * span + p + 1], 1];
      acc[s * span + p] = best + at(s, p);
      from[s * span + p] = d;
    }
  }
  let p = 0;
  for (let q = 1; q < span; q++) if (acc[(L - 1) * span + q] < acc[(L - 1) * span + p]) p = q;
  const path = new Int32Array(L);
  for (let s = L - 1; s >= 0; s--) {
    path[s] = p;
    p += from[s * span + p];
  }
  if (!cyclic) return path;
  /* the middle lap, which has forgotten where it started; any step left where it closes is walked off over a few columns */
  const mid = path.slice(len, 2 * len);
  const gap = path[2 * len] - mid[len - 1];
  if (Math.abs(gap) > 1) {
    const n = Math.min(len - 1, Math.abs(gap) * 2);
    for (let i = 0; i < n; i++) mid[len - n + i] = Math.round(mid[len - n + i] + (gap * (i + 1)) / (n + 1));
  }
  return mid;
}

/**
 * A tile's ground light evened, row by row and then column by column
 * (2026-12-18). A row's ground is its lighter pixels, the 60th–95th
 * percentile by luminance, the same pixels `flatten` reads from a cell. It is
 * smoothed over `smoothPx`, wrapping round as the tile does, and brought to
 * the tile's mean. The motifs are left as they lie, so a row holding more of
 * them stays darker by as much as the cloth has it.
 *
 * Why: `flatten` evens the photo's light, but its surface is held by fewer
 * cells at the photo's edges. A tile cut to the edges of the clear cloth
 * keeps what is left there, which comes back as a band every repeat. The
 * yellow floral's 1.0 cm tile had +1.4% at its ends and −1.2% at 4 cm.
 * Returns the evened tile and the largest change made to a row and a column.
 */
export function evenGroundBands(img, smoothPx) {
  const { w, h } = img;
  const out = new Float32Array(img.data);
  const lum = (o) => 0.2126 * out[o] + 0.7152 * out[o + 1] + 0.0722 * out[o + 2];
  const groundOf = (offs) => {
    const ls = offs.map(lum).sort((a, b) => a - b);
    const keep = ls.slice(Math.floor(ls.length * 0.6), Math.max(Math.floor(ls.length * 0.6) + 1, Math.floor(ls.length * 0.95)));
    return keep.reduce((s, v) => s + v, 0) / keep.length;
  };
  const r = Math.round(smoothPx / 2);
  const even = (n, offsOf) => {
    const lines = Array.from({ length: n }, (_, i) => offsOf(i));
    const raw = lines.map(groundOf);
    const g = raw.map((_, i) => {
      let s = 0;
      for (let d = -r; d <= r; d++) s += raw[(((i + d) % n) + n) % n];
      return s / (2 * r + 1);
    });
    const mean = g.reduce((s, v) => s + v, 0) / n;
    let most = 0;
    lines.forEach((offs, i) => {
      const f = mean / g[i];
      most = Math.max(most, Math.abs(f - 1));
      for (const o of offs) for (let c = 0; c < 3; c++) out[o + c] *= f;
    });
    return most;
  };
  const rows = even(h, (y) => Array.from({ length: w }, (_, x) => (y * w + x) * 3));
  const cols = even(w, (x) => Array.from({ length: h }, (_, y) => (y * w + x) * 3));
  return { img: { ...img, data: out }, rows, cols };
}

/**
 * The marked square made to repeat. `img` is the square plus `O` px more to
 * its right and below (N + O on a side); the tile is N × N — or N × `NH`, an
 * oblong one (`img` then N + O by NH + O). Its left edge is
 * replaced, up to a seam, by the cloth that really follows its right edge; its
 * top likewise by the cloth below its bottom. Each seam runs where the two
 * differ least — through the ground, round the motifs — and is softened over
 * 2 px. Returns the tile and the seams' mean mismatch.
 */
export function makeSeamless(img, N, O, NH = N) {
  const S = N + O;
  const SH = NH + O;
  const { data } = img;
  const get = (buf, w, x, y, c) => buf[(y * w + x) * 3 + c];
  const blurCost = (raw, len, span) => {
    const out = new Float32Array(raw.length);
    for (let s = 0; s < len; s++) {
      for (let p = 0; p < span; p++) {
        let v = 0, n = 0;
        for (let ds = -2; ds <= 2; ds++) {
          for (let dp = -1; dp <= 1; dp++) {
            const ss = s + ds, pp = p + dp;
            if (ss < 0 || ss >= len || pp < 0 || pp >= span) continue;
            v += raw[ss * span + pp];
            n++;
          }
        }
        out[s * span + p] = v / n;
      }
    }
    return out;
  };
  /* left and right: rows 0..S, the seam's column within the first O */
  const costH = new Float32Array(SH * O);
  for (let y = 0; y < SH; y++) {
    for (let x = 0; x < O; x++) {
      let e = 0;
      for (let c = 0; c < 3; c++) {
        const d = get(data, S, x, y, c) - get(data, S, N + x, y, c);
        e += d * d;
      }
      costH[y * O + x] = Math.sqrt(e);
    }
  }
  const pathH = seam(blurCost(costH, SH, O), SH, O, false);
  const T = new Float32Array(N * SH * 3);
  const FEATHER = 2;
  for (let y = 0; y < SH; y++) {
    const cut = pathH[y];
    for (let x = 0; x < N; x++) {
      for (let c = 0; c < 3; c++) {
        const A = get(data, S, x, y, c);
        let v = A;
        if (x < O) {
          const B = get(data, S, N + x, y, c);
          const t = Math.min(1, Math.max(0, (x - cut + FEATHER) / (2 * FEATHER)));
          v = B * (1 - t) + A * t;
        }
        T[(y * N + x) * 3 + c] = v;
      }
    }
  }
  /* top and bottom, on what that made: columns 0..N wrapping, the seam's row within the first O */
  const costV = new Float32Array(N * O);
  for (let x = 0; x < N; x++) {
    for (let y = 0; y < O; y++) {
      let e = 0;
      for (let c = 0; c < 3; c++) {
        const d = get(T, N, x, y, c) - get(T, N, x, NH + y, c);
        e += d * d;
      }
      costV[x * O + y] = Math.sqrt(e);
    }
  }
  const pathV = seam(blurCost(costV, N, O), N, O, true);
  const out = new Float32Array(N * NH * 3);
  for (let x = 0; x < N; x++) {
    const cut = pathV[x];
    for (let y = 0; y < NH; y++) {
      for (let c = 0; c < 3; c++) {
        const A = get(T, N, x, y, c);
        let v = A;
        if (y < O) {
          const B = get(T, N, x, NH + y, c);
          const t = Math.min(1, Math.max(0, (y - cut + FEATHER) / (2 * FEATHER)));
          v = B * (1 - t) + A * t;
        }
        out[(y * N + x) * 3 + c] = v;
      }
    }
  }
  const along = (path, cost) => path.reduce((s, p, i) => s + cost[i * O + p], 0) / path.length;
  return { img: { data: out, w: N, h: NH }, mismatch: (along(pathH.slice(0, NH), costH) + along(pathV, costV)) / 2, pathH: Array.from(pathH.slice(0, NH)), pathV: Array.from(pathV) };
}

/**
 * How well a tile repeats: the mean step between its last and first columns
 * (and rows), against the mean step between any two neighbouring columns
 * (rows) inside it. 1 means its edges meet as any two of its columns do.
 */
export function wrapScore(img) {
  const { data, w, h } = img;
  const step = (x1, y1, x2, y2) => {
    let e = 0;
    for (let c = 0; c < 3; c++) e += Math.abs(data[(y1 * w + x1) * 3 + c] - data[(y2 * w + x2) * 3 + c]);
    return e;
  };
  let inside = 0, n = 0, wrapH = 0, wrapV = 0;
  for (let y = 0; y < h; y++) {
    wrapH += step(w - 1, y, 0, y);
    for (let x = 1; x < w; x++) {
      inside += step(x - 1, y, x, y);
      n++;
    }
  }
  for (let x = 0; x < w; x++) wrapV += step(x, h - 1, x, 0);
  inside /= n;
  return { horizontal: wrapH / h / inside, vertical: wrapV / w / inside };
}

/* ---------------------------------------------------------------- colour */

/** Mean linear RGB of a square patch of the photo (half-size `r` px), its middle 60% by luminance — no glare, no edge. */
export function patchMean(img, x, y, r) {
  const px = [];
  for (let j = Math.round(y - r); j <= Math.round(y + r); j++) {
    for (let i = Math.round(x - r); i <= Math.round(x + r); i++) {
      if (i < 0 || j < 0 || i >= img.w || j >= img.h) continue;
      const o = (j * img.w + i) * 3;
      px.push([LIN[img.data[o]], LIN[img.data[o + 1]], LIN[img.data[o + 2]]]);
    }
  }
  const l = (p) => 0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2];
  px.sort((a, b) => l(a) - l(b));
  const keep = px.slice(Math.floor(px.length * 0.2), Math.ceil(px.length * 0.8));
  const m = [0, 0, 0];
  for (const p of keep) for (let c = 0; c < 3; c++) m[c] += p[c] / keep.length;
  return m;
}

/**
 * A gain for each channel that turns the strip's white and grey neutral —
 * least squares over the squares given, each to its own luminance — scaled so
 * a neutral keeps its brightness.
 */
export function whiteBalance(patches) {
  const W = [0.2126, 0.7152, 0.0722];
  const g = [0, 1, 2].map((c) => {
    let num = 0, den = 0;
    for (const p of patches) {
      const Y = W[0] * p[0] + W[1] * p[1] + W[2] * p[2];
      num += p[c] * Y;
      den += p[c] * p[c];
    }
    return num / den;
  });
  const s = W[0] * g[0] + W[1] * g[1] + W[2] * g[2];
  return g.map((v) => v / s);
}

export function applyGains(img, gains) {
  const out = new Float32Array(img.data.length);
  for (let i = 0; i < out.length; i++) out[i] = img.data[i] * gains[i % 3];
  return { ...img, data: out };
}

export function meanColor(img) {
  const m = [0, 0, 0];
  const n = img.data.length / 3;
  for (let i = 0; i < img.data.length; i++) m[i % 3] += img.data[i] / n;
  return m;
}

/* ---------------------------------------------------------------- output */

export function toRGB8(img) {
  const out = Buffer.alloc(img.w * img.h * 3);
  for (let i = 0; i < out.length; i++) out[i] = toByte(img.data[i]);
  return out;
}

export const encode = (img, format = "png", opts = {}) => {
  const s = sharp(toRGB8(img), { raw: { width: img.w, height: img.h, channels: 3 } });
  return (format === "webp" ? s.webp({ quality: 90, effort: 5, ...opts }) : format === "jpeg" ? s.jpeg({ quality: 88, ...opts }) : s.png()).toBuffer();
};

/** The tile laid `n` × `n` times, so its seams can be seen — or not. */
export function repeatTile(img, nx, ny = nx) {
  const { w, h, data } = img;
  const out = new Float32Array(w * nx * h * ny * 3);
  for (let y = 0; y < h * ny; y++) {
    for (let x = 0; x < w * nx; x++) {
      const s = ((y % h) * w + (x % w)) * 3;
      const o = (y * w * nx + x) * 3;
      out[o] = data[s]; out[o + 1] = data[s + 1]; out[o + 2] = data[s + 2];
    }
  }
  return { data: out, w: w * nx, h: h * ny };
}

/* ------------------------------------------------------------- the whole */

/**
 * Everything from the photo and the user's marks to the finished tile.
 *  - `tape`: { a: [x, y], b: [x, y], cm } — two marks on the tape and their distance
 *  - `ruler`: { a, b, cm } — two marks on the clear ruler, to check the scale
 *  - `orient`: "across" (the tape runs selvedge to selvedge) | "along"
 *  - `area`: { u, v, size } in cm on the tile's axes — the square to use
 *  - `white`, `grey`: [x, y] on the photo — the strip's white and grey squares
 *  - `R`: the tile's px a cm
 */
export function measure(img, { tape, ruler }) {
  const ticks = tapeTicks(img, tape.a, tape.b, tape.cm);
  const model = makeModel(tape, ticks.ok ? ticks.k : 0);
  const flat = makeModel(tape, 0);
  const out = {
    pxPerCm: model.a,
    pxPerCmAverage: dist(tape.a, tape.b) / tape.cm,
    tiltDeg: model.angleDeg,
    perspective: ticks.ok ? { drift: ticks.drift, windows: ticks.used, points: ticks.points } : null,
    warnings: [],
  };
  rulerCheck(out, model, ruler, (p, q) => clothCm(flat, p, q));
  out.warning = out.warnings.join(" ") || null;
  return { model, ticks, report: out };
}

/** Whether a channel is blown in the patch — over a fifth of its pixels at 250 or more: such a square cannot say what white is. */
export function clippedAt(img, x, y, r) {
  let n = 0, over = 0;
  for (let j = Math.round(y - r); j <= Math.round(y + r); j++) {
    for (let i = Math.round(x - r); i <= Math.round(x + r); i++) {
      if (i < 0 || j < 0 || i >= img.w || j >= img.h) continue;
      const o = (j * img.w + i) * 3;
      n++;
      if (img.data[o] >= 250 || img.data[o + 1] >= 250 || img.data[o + 2] >= 250) over++;
    }
  }
  return over > n / 5;
}

/**
 * The strip's squares the user clicked, read: a blown square (a channel at
 * full) or a near-black one is left out — the camera's tone curve bends both
 * — and the rest set the gains.
 */
export function readPatches(img, model, patches) {
  const r = Math.max(4, model.a * 0.25);
  const read = patches.map(([x, y]) => {
    const mean = patchMean(img, x, y, r);
    const Y = 0.2126 * mean[0] + 0.7152 * mean[1] + 0.0722 * mean[2];
    const why = clippedAt(img, x, y, r) ? "blown (a channel at full)" : Y < 0.03 ? "too dark" : "";
    return { at: [x, y], mean, why };
  });
  const used = read.filter((p) => !p.why);
  const gains = used.length ? whiteBalance(used.map((p) => p.mean)) : [1, 1, 1];
  return {
    gains,
    patches: read.map((p) => ({ at: p.at, before: hex(p.mean), after: hex(p.mean.map((v, i) => v * gains[i])), used: !p.why, why: p.why })),
  };
}

export function makeTile(img, model, { orient, area, patches = [], R, overlapCm }) {
  const N = Math.round(area.size * R);
  const O = Math.round(overlapCm * R);
  const S = N + O;
  const region = rectify(img, model, orient, area.u, area.v, S, S, R, 3);
  const covered = region.inside.reduce((s, v) => s + v, 0) / region.inside.length;
  const { img: even, spread, ground } = flatten(region, { cellPx: Math.round(R / 2), knotPx: Math.round(1.5 * R) });
  const { img: tile, mismatch, pathH, pathV } = makeSeamless(even, N, O);
  const { gains, patches: read } = readPatches(img, model, patches);
  const balanced = applyGains(tile, gains);
  return {
    N,
    O,
    cmPerPixel: area.size / N,
    covered,
    spread,
    ground,
    mismatch,
    seams: { pathH, pathV },
    wrap: wrapScore(balanced),
    gains,
    patches: read,
    tileBefore: tile,
    tile: balanced,
    region,
    regionEven: even,
    color: hex(meanColor(balanced)),
  };
}

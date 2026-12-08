/*
  The fabric import tool's processing — plain functions, no UI. Private: it is
  not part of the site (nothing under src/ or public/ imports it).

  The steps, in order:
    1. scale     — two clicked marks on the tape and the distance between them;
                   the tape's own millimetre ticks between the two marks show
                   whether the phone was tilted (the scale drifts along the
                   tape), and how much: that drift is corrected (perspective).
    2. straighten — the photo is resampled onto a true centimetre grid: the
                   tape exactly upright (or level), the same px a cm everywhere.
    3. light     — a gentle surface fitted to the plain ground is divided out:
                   no bright or dark band.
    4. seamless  — the marked square is made to repeat by cutting its wrap
                   seams along the path where the cloth differs least (through
                   the plain ground between motifs): a print is never blurred
                   or ghosted, its motifs stay whole and at their true size.
    5. colour    — the white and grey squares of the printed strip set the
                   white balance (a gain for each channel, in linear light).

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

/*
  The tile's own axes, (U, V) in cm: the cloth's length (its warp) runs down
  the tile, as it runs down a garment. With the tape laid across the width
  (selvedge to selvedge) the tape runs along U; laid along the length, along V.
*/
export function tileToWorld(orient, U, V) {
  return orient === "along" ? [-U, V] : [-V, U];
}
export function worldToTile(orient, X, Y) {
  return orient === "along" ? [-X, Y] : [Y, -X];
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
 * Evens out the light: a smooth surface (quadratic in x and y) is fitted, per
 * channel, to the cloth's plain ground — its lightest half, refined twice — and
 * divided out, so the ground is one colour everywhere: its own average.
 * Returns the light's spread across the area before (max/min − 1).
 */
export function flatten(img) {
  const { data, w, h } = img;
  const basis = (x, y) => {
    const u = (2 * x) / (w - 1) - 1, v = (2 * y) / (h - 1) - 1;
    return [1, u, v, u * u, u * v, v * v];
  };
  const lum = (o) => 0.2126 * data[o] + 0.7152 * data[o + 1] + 0.0722 * data[o + 2];
  const stride = Math.max(1, Math.round(Math.sqrt((w * h) / 40000)));
  /* the ground: the lightest pixels — refined against the fitted light so a dark side keeps its share */
  /* the fitted light's luminance, as coefficients — none before the first pass */
  let lc = null;
  let coef = null;
  for (let pass = 0; pass < 3; pass++) {
    const ratios = [];
    for (let y = 0; y < h; y += stride) {
      for (let x = 0; x < w; x += stride) {
        const o = (y * w + x) * 3;
        const b = basis(x, y);
        const base = lc ? lc.reduce((s, c, i) => s + c * b[i], 0) : 1;
        ratios.push(lum(o) / Math.max(1e-6, base));
      }
    }
    const sorted = ratios.slice().sort((p, q) => p - q);
    const lo = sorted[Math.floor(sorted.length * 0.5)];
    const hi = sorted[Math.floor(sorted.length * 0.97)];
    const M = [0, 1, 2].map(() => Array.from({ length: 6 }, () => new Float64Array(6)));
    const Y = [0, 1, 2].map(() => new Float64Array(6));
    let k = 0;
    for (let y = 0; y < h; y += stride) {
      for (let x = 0; x < w; x += stride, k++) {
        const r = ratios[k];
        if (r < lo || r > hi) continue;
        const b = basis(x, y);
        const o = (y * w + x) * 3;
        for (let c = 0; c < 3; c++) {
          for (let i = 0; i < 6; i++) {
            Y[c][i] += b[i] * data[o + c];
            for (let j = 0; j < 6; j++) M[c][i][j] += b[i] * b[j];
          }
        }
      }
    }
    coef = [0, 1, 2].map((c) => solve(M[c].map((row) => [...row]), [...Y[c]]));
    lc = [0, 1, 2, 3, 4, 5].map((i) => 0.2126 * coef[0][i] + 0.7152 * coef[1][i] + 0.0722 * coef[2][i]);
  }
  /* the ground's average colour: each channel's fitted light, averaged */
  const mean = [0, 0, 0];
  let lmin = Infinity, lmax = -Infinity;
  for (let y = 0; y < h; y += stride) {
    for (let x = 0; x < w; x += stride) {
      const b = basis(x, y);
      const f = coef.map((cf) => cf.reduce((s, c, i) => s + c * b[i], 0));
      for (let c = 0; c < 3; c++) mean[c] += f[c];
      const l = 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2];
      lmin = Math.min(lmin, l);
      lmax = Math.max(lmax, l);
    }
  }
  const nS = Math.ceil(h / stride) * Math.ceil(w / stride);
  for (let c = 0; c < 3; c++) mean[c] /= nS;
  const out = new Float32Array(data.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const b = basis(x, y);
      const o = (y * w + x) * 3;
      for (let c = 0; c < 3; c++) {
        const f = coef[c].reduce((s, cc, i) => s + cc * b[i], 0);
        out[o + c] = (data[o + c] * mean[c]) / Math.max(1e-6, f);
      }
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
 * The marked square made to repeat. `img` is the square plus `O` px more to
 * its right and below (N + O on a side); the tile is N × N. Its left edge is
 * replaced, up to a seam, by the cloth that really follows its right edge; its
 * top likewise by the cloth below its bottom. Each seam runs where the two
 * differ least — through the ground, round the motifs — and is softened over
 * 2 px. Returns the tile and the seams' mean mismatch.
 */
export function makeSeamless(img, N, O) {
  const S = N + O;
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
  const costH = new Float32Array(S * O);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < O; x++) {
      let e = 0;
      for (let c = 0; c < 3; c++) {
        const d = get(data, S, x, y, c) - get(data, S, N + x, y, c);
        e += d * d;
      }
      costH[y * O + x] = Math.sqrt(e);
    }
  }
  const pathH = seam(blurCost(costH, S, O), S, O, false);
  const T = new Float32Array(N * S * 3);
  const FEATHER = 2;
  for (let y = 0; y < S; y++) {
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
        const d = get(T, N, x, y, c) - get(T, N, x, N + y, c);
        e += d * d;
      }
      costV[x * O + y] = Math.sqrt(e);
    }
  }
  const pathV = seam(blurCost(costV, N, O), N, O, true);
  const out = new Float32Array(N * N * 3);
  for (let x = 0; x < N; x++) {
    const cut = pathV[x];
    for (let y = 0; y < N; y++) {
      for (let c = 0; c < 3; c++) {
        const A = get(T, N, x, y, c);
        let v = A;
        if (y < O) {
          const B = get(T, N, x, N + y, c);
          const t = Math.min(1, Math.max(0, (y - cut + FEATHER) / (2 * FEATHER)));
          v = B * (1 - t) + A * t;
        }
        out[(y * N + x) * 3 + c] = v;
      }
    }
  }
  const along = (path, cost) => path.reduce((s, p, i) => s + cost[i * O + p], 0) / path.length;
  return { img: { data: out, w: N, h: N }, mismatch: (along(pathH.slice(0, N), costH) + along(pathV, costV)) / 2, pathH: Array.from(pathH.slice(0, N)), pathV: Array.from(pathV) };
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
  };
  if (ruler && ruler.a && ruler.b && ruler.cm) {
    const cm = clothCm(model, ruler.a, ruler.b);
    const cmFlat = clothCm(flat, ruler.a, ruler.b);
    out.ruler = { typed: ruler.cm, measured: cm, off: cm / ruler.cm - 1, measuredUncorrected: cmFlat, offUncorrected: cmFlat / ruler.cm - 1 };
    out.warning = Math.abs(out.ruler.off) > 0.02 ? `The tape and the ruler disagree by ${(out.ruler.off * 100).toFixed(1)}% (more than 2%).` : null;
  }
  return { model, ticks, report: out };
}

/** Whether a channel is blown in the patch — over a fifth of its pixels at 250 or more: such a square cannot say what white is. */
function clippedAt(img, x, y, r) {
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
  const { img: even, spread, ground } = flatten(region);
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

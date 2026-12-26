/*
  The camera fit as functions (2026-12-26): what `camera.mjs` does, for it and
  for the automatic run (`auto.mjs`) alike. See camera.mjs for the why.

  `repeatWindows` finds the print's repeat window by window all over the
  photo (the same cloth one repeat across, and one repeat down).
  `readRulers` reads clear rulers' millimetre ticks. `fitCamera` fits a
  pinhole camera over a flat cloth to all of it at once: its tilt, its
  height, its turn and the repeat in cm, with each card's four corners.

  The card's print scale:
    - with a ruler, every card's is left free (a card printed off 100% shows
      as such instead of skewing the rest);
    - with none and `relative`, every card's but `refCard`'s is left free, so
      the cards' disagreement is measured against the cloth's own plane (the
      automatic run then picks which card to trust, and says so);
    - with none, otherwise, every card is taken as printed at 100% (camera.mjs).

  The focal length: given in px (from the photo's EXIF, or a stand-in when the
  EXIF is gone), or fitted too (`freeF`) — which a photo taken nearly straight
  down can hardly tell: the camera's tilt and its focal length trade off.
*/
import { snapSquare, tapeTicks } from "./core.mjs";

/** card v1: the corner squares' centres, cm, in the card's order (top-left, top-right, bottom-right, bottom-left) */
export const DESIGN = [[0, 0], [10, 0], [10, 6], [0, 6]];

/** Clicks near a card's four corner squares, snapped and put in the card's order (the white-centred corner first, then clockwise). */
export function cardPx(img, corners) {
  const s = corners.map((p) => snapSquare(img, p));
  const c = s.reduce((a, q) => [a[0] + q.p[0] / 4, a[1] + q.p[1] / 4], [0, 0]);
  const so = [...s].sort((a, b) => Math.atan2(a.p[1] - c[1], a.p[0] - c[0]) - Math.atan2(b.p[1] - c[1], b.p[0] - c[0]));
  const i = Math.max(0, so.findIndex((q) => q.hollow));
  return [...so.slice(i), ...so.slice(0, i)].map((q) => q.p);
}

/* ------------------------------------------------------- the print's repeat */

/**
 * The print's repeat measured window by window: for windows on a grid all over
 * the photo, where the same cloth lies again about `across0` and `along0` away
 * (photo px, each within about 12%). Windows touching `notCloth` (photo
 * rectangles x0, y0, x1, y1) are skipped.
 */
export function repeatWindows(img, { across0, along0, notCloth = [] }) {
  const L = new Float32Array(img.w * img.h);
  for (let i = 0; i < L.length; i++) L[i] = 0.299 * img.data[3 * i] + 0.587 * img.data[3 * i + 1] + 0.114 * img.data[3 * i + 2];
  const quarter = (() => {
    const w = img.w >> 2, h = img.h >> 2, d = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let s = 0;
      for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) s += L[(4 * y + j) * img.w + 4 * x + i];
      d[y * w + x] = s / 16;
    }
    return { d, w, h };
  })();
  const full = { d: L, w: img.w, h: img.h };
  const bad = (x, y) => x < 0 || y < 0 || x >= img.w || y >= img.h || notCloth.some(([x0, y0, x1, y1]) => x >= x0 && x <= x1 && y >= y0 && y <= y1);
  const clearBox = (x0, y0, n) => [0, 0.5, 1].every((a) => [0, 0.5, 1].every((b) => !bad(x0 + a * n, y0 + b * n)));
  function ncc(im, tx, ty, n, dx, dy) {
    let sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0;
    for (let j = 0; j < n; j++) {
      const ra = (ty + j) * im.w + tx, rb = (ty + dy + j) * im.w + tx + dx;
      for (let i = 0; i < n; i++) { const a = im.d[ra + i], b = im.d[rb + i]; sa += a; sb += b; saa += a * a; sbb += b * b; sab += a * b; }
    }
    const N = n * n;
    return (sab - (sa * sb) / N) / Math.sqrt((saa - (sa * sa) / N) * (sbb - (sb * sb) / N));
  }
  /** Where the window round (cx, cy) lies again near `guess` (photo px): coarse at a quarter, then to a hundredth of a px. */
  function step(cx, cy, guess, n) {
    const tx = Math.round(cx - n / 2), ty = Math.round(cy - n / 2);
    if (!clearBox(tx, ty, n)) return null;
    const rx = Math.max(60, 0.12 * Math.abs(guess[0]) + 0.04 * Math.abs(guess[1])), ry = Math.max(60, 0.12 * Math.abs(guess[1]) + 0.04 * Math.abs(guess[0]));
    const n4 = n >> 2, tx4 = tx >> 2, ty4 = ty >> 2;
    let best = { s: -2 };
    for (let dy = Math.floor((guess[1] - ry) / 4); dy <= Math.ceil((guess[1] + ry) / 4); dy++) {
      for (let dx = Math.floor((guess[0] - rx) / 4); dx <= Math.ceil((guess[0] + rx) / 4); dx++) {
        if (tx4 + dx < 0 || ty4 + dy < 0 || tx4 + dx + n4 > quarter.w || ty4 + dy + n4 > quarter.h || !clearBox(tx + 4 * dx, ty + 4 * dy, n)) continue;
        const s = ncc(quarter, tx4, ty4, n4, dx, dy);
        if (s > best.s) best = { s, dx, dy };
      }
    }
    if (best.s < 0.25) return null;
    const g = new Map();
    let b = { s: -2 };
    for (let dy = 4 * best.dy - 7; dy <= 4 * best.dy + 7; dy++) {
      for (let dx = 4 * best.dx - 7; dx <= 4 * best.dx + 7; dx++) {
        if (tx + dx < 0 || ty + dy < 0 || tx + dx + n > img.w || ty + dy + n > img.h) continue;
        const s = ncc(full, tx, ty, n, dx, dy);
        g.set(`${dx},${dy}`, s);
        if (s > b.s) b = { s, dx, dy };
      }
    }
    if (Math.abs(b.dx - 4 * best.dx) >= 7 || Math.abs(b.dy - 4 * best.dy) >= 7) return null;
    /* a quadratic through the 3 × 3 round the best: the peak between the pixels */
    const v = (i, j) => g.get(`${b.dx + i},${b.dy + j}`);
    if ([-1, 0, 1].some((i) => [-1, 0, 1].some((j) => v(i, j) === undefined))) return null;
    const gx = (v(1, 0) - v(-1, 0)) / 2, gy = (v(0, 1) - v(0, -1)) / 2;
    const hxx = v(1, 0) - 2 * v(0, 0) + v(-1, 0), hyy = v(0, 1) - 2 * v(0, 0) + v(0, -1), hxy = (v(1, 1) - v(1, -1) - v(-1, 1) + v(-1, -1)) / 4;
    const det = hxx * hyy - hxy * hxy;
    if (!(det > 0 && hxx < 0)) return null;
    const ox = -(hyy * gx - hxy * gy) / det, oy = -(hxx * gy - hxy * gx) / det;
    if (Math.abs(ox) > 1 || Math.abs(oy) > 1) return null;
    return { dx: b.dx + ox, dy: b.dy + oy, s: b.s };
  }
  const win = Math.round((0.8 * Math.hypot(...across0)) / 4) * 4, grid = Math.round(win * 0.625);
  const windows = [];
  for (let cy = win; cy <= img.h - win / 2; cy += grid) {
    for (let cx = win; cx <= img.w - win / 2; cx += grid) {
      for (const [kind, guess] of [["across", across0], ["along", along0]]) {
        const r = step(cx, cy, guess, win);
        if (r) windows.push({ kind, cx, cy, ...r });
      }
    }
  }
  return { windows, win };
}

/** Clear rulers' millimetre ticks along two points each (x0, y0, x1, y1 on a tick edge), about `scale0` px a cm. */
export function readRulers(img, rulerLines, scale0) {
  return rulerLines.flatMap(([x0, y0, x1, y1], k) => {
    const A = [x0, y0], B = [x1, y1], len = Math.hypot(x1 - x0, y1 - y0);
    const t = tapeTicks(img, A, B, len / scale0);
    const dir = [(x1 - x0) / len, (y1 - y0) / len], nrm = [dir[1], -dir[0]];
    return t.points.map((p) => ({ k, at: [x0 + dir[0] * p.v + nrm[0] * t.offset, y0 + dir[1] * p.v + nrm[1] * t.offset], dir, pxPerCm: p.pxPerCm }));
  });
}

/* ------------------------------------------------------------- the camera */

function rot([a, b, c]) {
  const th = Math.hypot(a, b, c) || 1e-12, k = [a / th, b / th, c / th], C = Math.cos(th), S = Math.sin(th), V = 1 - C;
  return [
    [C + k[0] * k[0] * V, k[0] * k[1] * V - k[2] * S, k[0] * k[2] * V + k[1] * S],
    [k[1] * k[0] * V + k[2] * S, C + k[1] * k[1] * V, k[1] * k[2] * V - k[0] * S],
    [k[2] * k[0] * V - k[1] * S, k[2] * k[1] * V + k[0] * S, C + k[2] * k[2] * V],
  ];
}
export function inv3(m) {
  const [a, b, c] = m[0], [d, e, g] = m[1], [h, i, j] = m[2];
  const A = e * j - g * i, B = g * h - d * j, C = d * i - e * h, D = a * A + b * B + c * C;
  return [[A / D, (c * i - b * j) / D, (b * g - c * e) / D], [B / D, (a * j - c * h) / D, (c * d - a * g) / D], [C / D, (b * h - a * i) / D, (a * e - b * d) / D]];
}
export const apply = (m, x, y) => { const w = m[2][0] * x + m[2][1] * y + m[2][2]; return [(m[0][0] * x + m[0][1] * y + m[0][2]) / w, (m[1][0] * x + m[1][1] * y + m[1][2]) / w]; };
function solve(A, b) {
  const n = b.length, M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
    [M[c], M[piv]] = [M[piv], M[c]];
    for (let r = 0; r < n; r++) { if (r === c) continue; const k = M[r][c] / M[c][c]; for (let j = c; j <= n; j++) M[r][j] -= k * M[c][j]; }
  }
  return M.map((row, i) => row[n] / row[i]);
}

/**
 * The camera fitted to the windows, the rulers and the cards.
 *  - `windows`: from `repeatWindows`; `across0`, `along0`: the steps they were found by
 *  - `rulers`: from `readRulers` (`rulerCount` of them); `cards`: each card's four corners, photo px, in the card's order
 *  - `f`: the focal length in px (the start, with `freeF`); `scale0`: about how many px a cm
 *  - `relative`, `refCard`: see the top
 * Returns the fit, its homography (cloth cm → photo px; the cloth's origin where
 * the optical axis meets it, V along the repeat down) and its report.
 */
export function fitCamera(img, { windows: windows0, across0, along0, rulers = [], rulerCount = 0, cards = [], f, freeF = false, scale0, relative = false, refCard = 0 }) {
  const CX = img.w / 2, CY = img.h / 2;
  const windows = [...windows0];
  const focal = (p) => (freeF ? p.f : f);
  /** cloth cm → photo px: K [r1 r2 t], t = (0, 0, height): the cloth's origin is where the optical axis meets it, the photo's centre */
  function homography(p) {
    const R = rot([p.w0, p.w1, p.w2]);
    const H = [0, 1, 2].map((i) => [R[i][0], R[i][1], i === 2 ? p.tz : 0]);
    const F = focal(p);
    const K = [[F, 0, CX], [0, F, CY], [0, 0, 1]];
    return K.map((row) => [0, 1, 2].map((j) => row[0] * H[0][j] + row[1] * H[1][j] + row[2] * H[2][j]));
  }
  const SIGMA = { window: 4, ruler: 0.004, corner: 0.7 }; // px (the cloth's own unevenness), relative, px
  const scaleFree = (k, use) => use.rulers.length > 0 || (relative && k !== refCard);
  function residuals(p, use) {
    const M = homography(p), Mi = inv3(M), r = [];
    for (const q of windows) {
      const [U, V] = apply(Mi, q.cx, q.cy);
      const a = q.kind === "across" ? [p.A, p.s] : [0, p.L];
      const [x, y] = apply(M, U + a[0], V + a[1]);
      r.push((x - q.cx - q.dx) / SIGMA.window, (y - q.cy - q.dy) / SIGMA.window);
    }
    for (const q of rulers) {
      if (!use.rulers.includes(q.k)) continue;
      const e = 6, P1 = apply(Mi, q.at[0] - q.dir[0] * e, q.at[1] - q.dir[1] * e), P2 = apply(Mi, q.at[0] + q.dir[0] * e, q.at[1] + q.dir[1] * e);
      r.push(((2 * e) / Math.hypot(P2[0] - P1[0], P2[1] - P1[1]) / q.pxPerCm - 1) / SIGMA.ruler);
    }
    cards.forEach((c, k) => {
      const S = scaleFree(k, use) ? p[`c${k}S`] : 1;
      DESIGN.forEach(([dp, dq], i) => {
        const th = p[`c${k}T`];
        const [x, y] = apply(M, p[`c${k}U`] + S * (Math.cos(th) * dp - Math.sin(th) * dq), p[`c${k}V`] + S * (Math.sin(th) * dp + Math.cos(th) * dq));
        r.push((x - c[i][0]) / SIGMA.corner, (y - c[i][1]) / SIGMA.corner);
      });
    });
    return r;
  }
  /** Levenberg–Marquardt; the standard errors from the curvature, scaled by how well it fits */
  function fit(start, names, use) {
    let p = { ...start }, lam = 1e-3;
    const cost = (q) => residuals(q, use).reduce((s, v) => s + v * v, 0);
    const jac = (q) => { const r0 = residuals(q, use); return { r0, J: names.map((n) => { const h = Math.max(1e-7, Math.abs(q[n]) * 1e-6); return residuals({ ...q, [n]: q[n] + h }, use).map((v, i) => (v - r0[i]) / h); }) }; };
    const normal = (J) => J.map((a) => J.map((b) => a.reduce((s, v, k) => s + v * b[k], 0)));
    let c = cost(p);
    for (let it = 0; it < 200; it++) {
      const { r0, J } = jac(p), JTJ = normal(J), JTr = J.map((col) => col.reduce((s, v, k) => s + v * r0[k], 0));
      let moved = false;
      for (let tries = 0; tries < 12; tries++) {
        const st = solve(JTJ.map((row, i) => row.map((v, j) => v + (i === j ? lam * (v || 1) : 0))), JTr.map((v) => -v));
        const q = { ...p };
        names.forEach((n, i) => (q[n] += st[i]));
        const cq = cost(q);
        if (cq < c) { moved = c - cq > 1e-10 * c; p = q; c = cq; lam = Math.max(1e-9, lam / 5); break; }
        lam *= 8;
      }
      if (!moved) break;
    }
    const { r0, J } = jac(p), JTJ = normal(J), s2 = c / Math.max(1, r0.length - names.length);
    const se = Object.fromEntries(names.map((n, i) => [n, Math.sqrt(solve(JTJ, names.map((_, j) => (j === i ? 1 : 0)))[i] * s2)]));
    return { p, se, rms: Math.sqrt(c / r0.length) };
  }

  /* a start: straight above, the cloth's length along the repeat down, the scale the rulers or the card read */
  const startScale = rulers.length ? rulers.reduce((s, q) => s + q.pxPerCm, 0) / rulers.length : scale0;
  const phi = Math.atan2(-along0[0], along0[1]);
  const start = {
    w0: 0, w1: 0, w2: phi, tz: f / startScale,
    A: (across0[0] * Math.cos(phi) + across0[1] * Math.sin(phi)) / startScale,
    s: (-across0[0] * Math.sin(phi) + across0[1] * Math.cos(phi)) / startScale,
    L: Math.hypot(...along0) / startScale,
    ...(freeF ? { f } : {}),
  };
  {
    const Mi = inv3(homography(start));
    cards.forEach((c, k) => {
      const P = c.map(([x, y]) => apply(Mi, x, y));
      Object.assign(start, { [`c${k}U`]: P[0][0], [`c${k}V`]: P[0][1], [`c${k}T`]: Math.atan2(P[1][1] - P[0][1], P[1][0] - P[0][0]), [`c${k}S`]: Math.hypot(P[1][0] - P[0][0], P[1][1] - P[0][1]) / 10 });
    });
  }
  const namesFor = (use) => ["w0", "w1", "w2", "tz", "A", "s", "L", ...(freeF ? ["f"] : []), ...cards.flatMap((_, k) => [`c${k}T`, `c${k}U`, `c${k}V`, ...(scaleFree(k, use) ? [`c${k}S`] : [])])];
  const all = { rulers: Array.from({ length: rulerCount }, (_, k) => k) };
  /*
    A window can match the wrong place: where the cloth is uneven the true
    repeat matches weakly, and a flower further on that is merely alike wins.
    Such a window misses the fit by a whole flower or more. After a first fit,
    the windows that miss it by over 3½ times the typical miss (the median's
    rms, at least 12 px) are left out, and it is fitted again.
  */
  let best = fit(start, namesFor(all), all);
  const missOf = (q) => {
    const M0 = homography(best.p), Mi0 = inv3(M0), [U, V] = apply(Mi0, q.cx, q.cy);
    const a = q.kind === "across" ? [best.p.A, best.p.s] : [0, best.p.L], [x, y] = apply(M0, U + a[0], V + a[1]);
    return Math.hypot(x - q.cx - q.dx, y - q.cy - q.dy);
  };
  const misses = windows.map(missOf), typical = [...misses].sort((a, b) => a - b)[misses.length >> 1] * 1.4826;
  const cut = Math.max(12, 3.5 * typical);
  const dropped = windows.map((q, i) => ({ ...q, miss: misses[i] })).filter((q) => q.miss > cut);
  if (dropped.length) {
    windows.splice(0, windows.length, ...windows.filter((_, i) => misses[i] <= cut));
    best = fit(best.p, namesFor(all), all);
  }
  const p = best.p, M = homography(p), Mi = inv3(M);

  /* ------------------------------------------------------------- the report */

  const res = residuals(p, all);
  const rmsOf = (kind) => {
    const v = [];
    windows.forEach((q, i) => { if (q.kind === kind) v.push(Math.hypot(res[2 * i], res[2 * i + 1]) * SIGMA.window); });
    return { n: v.length, rms: +Math.sqrt(v.reduce((s, x) => s + x * x, 0) / v.length).toFixed(1), worst: +Math.max(...v).toFixed(1) };
  };
  const rulerFit = all.rulers.map((k) => {
    const v = rulers.filter((q) => q.k === k).map((q) => {
      const e = 6, P1 = apply(Mi, q.at[0] - q.dir[0] * e, q.at[1] - q.dir[1] * e), P2 = apply(Mi, q.at[0] + q.dir[0] * e, q.at[1] + q.dir[1] * e);
      return (2 * e) / Math.hypot(P2[0] - P1[0], P2[1] - P1[1]) / q.pxPerCm - 1;
    });
    return { ruler: k + 1, points: v.length, worst: +Math.max(...v.map(Math.abs)).toFixed(4) };
  });
  /* the scale's own check: each ruler alone (the repeat along, in cm), where there are two or more */
  const alone = rulerCount > 1 ? all.rulers.map((k) => { const use = { rulers: [k] }; return +fit(p, namesFor(use), use).p.L.toFixed(3); }) : null;
  const cardReport = cards.map((c, k) => {
    const P = c.map(([x, y]) => apply(Mi, x, y));
    const d = (i, j) => Math.hypot(P[j][0] - P[i][0], P[j][1] - P[i][1]);
    const a = [P[1][0] - P[0][0], P[1][1] - P[0][1]], b = [P[3][0] - P[0][0], P[3][1] - P[0][1]];
    const angle = (Math.acos((a[0] * b[0] + a[1] * b[1]) / Math.hypot(...a) / Math.hypot(...b)) * 180) / Math.PI;
    return {
      card: k + 1,
      corners: c.map((q) => q.map((v) => +v.toFixed(1))),
      sidesCm: [d(0, 1), d(3, 2), d(0, 3), d(1, 2)].map((v) => +v.toFixed(3)),
      cornerDeg: +angle.toFixed(2),
      printedAt: +(((d(0, 1) + d(3, 2)) / 20 + (d(0, 3) + d(1, 2)) / 12) / 2).toFixed(4),
      flat: Math.abs(d(0, 1) / d(3, 2) - 1) < 0.006 && Math.abs(d(0, 3) / d(1, 2) - 1) < 0.006 && Math.abs(angle - 90) < 1,
    };
  });
  const R = rot([p.w0, p.w1, p.w2]);
  const e = 0.01, [x0, y0] = apply(M, 0, 0), [x1, y1] = apply(M, e, 0), [x2, y2] = apply(M, 0, e);
  const pxPerCmAtCentre = Math.sqrt(Math.abs((x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0))) / e;
  const camera = {
    fitted: new Date().toISOString().slice(0, 10),
    focalPx: +focal(p).toFixed(1),
    ...(freeF ? { focalSe: +best.se.f.toFixed(1) } : {}),
    tiltDeg: +((Math.acos(R[2][2]) * 180) / Math.PI).toFixed(2),
    heightCm: +p.tz.toFixed(2),
    repeat: { acrossCm: +p.A.toFixed(3), shiftCm: +p.s.toFixed(3), alongCm: +p.L.toFixed(3), se: { across: +best.se.A.toFixed(3), shift: +best.se.s.toFixed(3), along: +best.se.L.toFixed(3) } },
    windows: { across: rmsOf("across"), along: rmsOf("along"), leftOut: dropped.length },
    rulers: rulerFit,
    ...(alone ? { alongByEachRuler: alone } : {}),
    cards: cardReport,
  };
  return { p, se: best.se, M, Mi, windows, dropped, cut, camera, pxPerCmAtCentre };
}

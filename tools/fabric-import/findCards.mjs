/*
  Finding the printed calibration cards in a photo, with no clicks.

    node tools/fabric-import/findCards.mjs <photo>... [--marks <dir>]
    node tools/fabric-import/findCards.mjs --selftest

  The card (Mishmishah card v1, `CARD_V1`): four black corner squares whose
  centres lie 100 × 60 mm apart, the top-left one with a white centre; between
  them a ruler, a checkerboard of 10 × 2 cells of 10 mm and a row of colour
  patches. Its layout was measured from IMG_2595 (2026-12-26).

  How a card is found:
  1. On a copy about 1,300 px across, every pixel darker than 60% of its
     neighbourhood's mean is dark. Each patch of dark pixels is a candidate
     when it is the size a corner square can be, square (as round as a square
     both ways, and filling a square box turned the right way), and ringed by
     plain light paper: a petal is ringed by more petals, a checkerboard cell
     or a colour patch by its dark neighbours.
  2. Every four candidates of a like size are tried as a card: they must make a
     convex four-sided shape about 100 by 60 mm, the squares the size the
     shape says (8.2 mm), at most one with a white centre (the top-left). The
     card's own checkerboard settles it: each of its 20 cells, mapped into the
     photo through the four corners, must be dark or light in turn.
  3. Each card found is refined on the full photo by `measureCard` (the same
     snap to each square's centre as a click on the import page), and the
     search goes on for more cards among the candidates left.

  The fallback, `cardFromTaps`: four rough taps, one near each corner square,
  each taken to the candidate nearest it (else to the dark square under it, as
  a click on the import page is), then the same refinement and checkerboard.

  Two cards in one photo: each card's map, carried across the board's plane to
  the other card, says how big the other card should look there; the other
  card's own size against that is how much bigger or smaller it was printed.
*/

import { dirname, join, resolve, basename } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { loadPhoto, makeCardModel, measureCard } from "./core.mjs";

/** Card v1, in mm from its top-left corner square's centre: x along its long side, y down its short side. */
export const CARD_V1 = {
  wMm: 100,
  hMm: 60,
  squareMm: 8.2,
  holeMm: 3.4,
  /** The checkerboard: cell (c, r) spans x 10c … 10c + 10, y y0 + h·r … ; dark when c + r is even. */
  board: { y0: 17.8, cellW: 10, cellH: 10.1, cols: 10, rows: 2 },
  /** The colour patches' centres (for the colour step): white first, then light grey. */
  patches: { white: [5.7, 46.5], lightGrey: [18.4, 46.5] },
};

/* ------------------------------------------------------------ the small copy */

/** The photo's luma on a copy about `target` px across: box means of k × k pixels. */
function smallLuma(img, target = 1300) {
  const k = Math.max(1, Math.floor(Math.max(img.w, img.h) / target));
  const w = Math.floor(img.w / k), h = Math.floor(img.h / k);
  const L = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let j = 0; j < k; j++) {
        let o = ((y * k + j) * img.w + x * k) * 3;
        for (let i = 0; i < k; i++, o += 3) s += 0.299 * img.data[o] + 0.587 * img.data[o + 1] + 0.114 * img.data[o + 2];
      }
      L[y * w + x] = s / (k * k);
    }
  }
  return { k, w, h, L };
}

/** Dark pixels: under `ratio` of the mean of the (2R+1)² square round them (an integral image). */
function darkMask({ w, h, L }, R, ratio = 0.6) {
  const I = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += L[y * w + x];
      I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + row;
    }
  }
  const D = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - R), y1 = Math.min(h, y + R + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - R), x1 = Math.min(w, x + R + 1);
      const sum = I[y1 * (w + 1) + x1] - I[y0 * (w + 1) + x1] - I[y1 * (w + 1) + x0] + I[y0 * (w + 1) + x0];
      const mean = sum / ((x1 - x0) * (y1 - y0));
      if (L[y * w + x] < ratio * mean) D[y * w + x] = 1;
    }
  }
  return D;
}

/* ------------------------------------------------------------ the candidates */

/**
 * The dark patches that could be corner squares, each with its centre (small
 * copy px, the patch with its holes filled), its side, whether it has a light
 * centre, and a score (higher is more square, more plainly ringed).
 */
function candidates(small, D, { minSide = 5, maxSide = 90, why = null } = {}) {
  const { w, h, L } = small;
  const label = new Int32Array(w * h);
  const out = [];
  const stack = [];
  let next = 0;
  for (let start = 0; start < w * h; start++) {
    if (!D[start] || label[start]) continue;
    next++;
    label[start] = next;
    stack.push(start);
    const px = [];
    let x0 = w, x1 = 0, y0 = h, y1 = 0, big = false;
    while (stack.length) {
      const p = stack.pop();
      const x = p % w, y = (p - x) / w;
      if (px.length < maxSide * maxSide * 1.5) px.push(p);
      else big = true;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= w) continue;
          const q = yy * w + xx;
          if (D[q] && !label[q]) { label[q] = next; stack.push(q); }
        }
      }
    }
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
    if (big || bw < minSide || bh < minSide || bw > maxSide || bh > maxSide || bw / bh > 2.2 || bh / bw > 2.2) {
      if (why) why.push({ x: x0 + bw / 2, y: y0 + bh / 2, bw, bh, reason: big ? "big" : "size" });
      continue;
    }
    const c = shapeOf(px, label, next, w, h, x0, y0, bw, bh, L, why);
    if (c) out.push(c);
  }
  return out;
}

/** One patch's shape and ring; null when it is not square or not ringed by plain light. */
function shapeOf(px, label, id, w, h, x0, y0, bw, bh, L, why = null) {
  const no = (reason, more = {}) => { if (why) why.push({ x: x0 + bw / 2, y: y0 + bh / 2, bw, bh, reason, ...more }); return null; };
  /* holes: light pixels in the box not reached from its edge */
  const box = new Uint8Array(bw * bh);
  for (const p of px) { const x = p % w, y = (p - x) / w; box[(y - y0) * bw + (x - x0)] = 1; }
  const reach = new Uint8Array(bw * bh);
  const st = [];
  for (let i = 0; i < bw; i++) for (const j of [0, bh - 1]) { const q = j * bw + i; if (!box[q] && !reach[q]) { reach[q] = 1; st.push(q); } }
  for (let j = 0; j < bh; j++) for (const i of [0, bw - 1]) { const q = j * bw + i; if (!box[q] && !reach[q]) { reach[q] = 1; st.push(q); } }
  while (st.length) {
    const q = st.pop();
    const i = q % bw, j = (q - i) / bw;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ii = i + di, jj = j + dj;
      if (ii < 0 || jj < 0 || ii >= bw || jj >= bh) continue;
      const qq = jj * bw + ii;
      if (!box[qq] && !reach[qq]) { reach[qq] = 1; st.push(qq); }
    }
  }
  let n = 0, holes = 0, sx = 0, sy = 0, darkSum = 0, darkN = 0;
  for (let j = 0; j < bh; j++) {
    for (let i = 0; i < bw; i++) {
      const q = j * bw + i;
      if (box[q] || !reach[q]) {
        n++; sx += i; sy += j;
        if (!box[q]) holes++;
        else { darkSum += L[(y0 + j) * w + x0 + i]; darkN++; }
      }
    }
  }
  const mx = sx / n, my = sy / n;
  let a = 0, b = 0, c = 0;
  for (let j = 0; j < bh; j++) {
    for (let i = 0; i < bw; i++) {
      const q = j * bw + i;
      if (!(box[q] || !reach[q])) continue;
      const dx = i - mx, dy = j - my;
      a += dx * dx; b += dy * dy; c += dx * dy;
    }
  }
  a /= n; b /= n; c /= n;
  const tr = a + b, det = a * b - c * c;
  const disc = Math.sqrt(Math.max(0, (tr * tr) / 4 - det));
  const l1 = tr / 2 + disc, l2 = tr / 2 - disc;
  const isotropy = l2 / l1;
  const compact = tr / n; // a filled square: 1/6 of its area; a disc 1/(2π)
  if (isotropy < 0.55 || compact < 0.145 || compact > 0.205) return no("shape", { isotropy, compact });
  /* how fully it fills a square box at its best turn (a square: nearly 1; a disc: π/4) */
  let fill = 0;
  for (let t = 0; t < 90; t += 6) {
    const r = (t * Math.PI) / 180, cs = Math.cos(r), sn = Math.sin(r);
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (let j = 0; j < bh; j++) {
      for (let i = 0; i < bw; i++) {
        const q = j * bw + i;
        if (!(box[q] || !reach[q])) continue;
        const u = (i - mx) * cs + (j - my) * sn, v = -(i - mx) * sn + (j - my) * cs;
        if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v;
      }
    }
    fill = Math.max(fill, n / ((u1 - u0 + 1) * (v1 - v0 + 1)));
  }
  if (fill < 0.8) return no("fill", { fill, isotropy, compact });
  const side = Math.sqrt(n);
  /*
    The ring: from 0.3 to 0.65 of a side beyond the box, plain and light,
    nothing dark in it. A square near the photo's edge (a card in its corner,
    as IMG_2610's top card) is judged on the part of its ring in the photo,
    when that is at least half of it; the square itself must be whole.
  */
  if (x0 === 0 || y0 === 0 || x0 + bw === w || y0 + bh === h) return no("edge");
  const ri = Math.max(1, Math.round(side * 0.3)), ro = Math.max(ri + 2, Math.round(side * 0.65));
  const ring = [];
  let off = 0;
  const darkMean = darkSum / Math.max(1, darkN);
  const cx = Math.round(x0 + mx), cy = Math.round(y0 + my);
  const hx = bw / 2, hy = bh / 2;
  for (let dy = -Math.ceil(hy + ro); dy <= Math.ceil(hy + ro); dy++) {
    for (let dx = -Math.ceil(hx + ro); dx <= Math.ceil(hx + ro); dx++) {
      const out = Math.max(Math.abs(dx) - hx, Math.abs(dy) - hy);
      if (out < ri || out > ro) continue;
      const x = cx + dx, y = cy + dy;
      if (x < 0 || y < 0 || x >= w || y >= h) { off++; continue; }
      ring.push(L[y * w + x]);
    }
  }
  if (ring.length < off) return no("edge");
  const ringMean = ring.reduce((t, v) => t + v, 0) / ring.length;
  const ringStd = Math.sqrt(Math.max(0, ring.reduce((t, v) => t + v * v, 0) / ring.length - ringMean * ringMean));
  /* dark in the ring: nearer the patch's own dark than the ring's light */
  const cut = (darkMean + ringMean) / 2;
  const darkFrac = ring.filter((v) => v < cut).length / ring.length;
  if (ringMean < darkMean + 55 || ringStd / ringMean > 0.26 || darkFrac > 0.1) return no("ring", { darkMean, ringMean, ringCv: ringStd / ringMean, darkFrac, fill, isotropy, compact });
  return {
    x: x0 + mx + 0.5,
    y: y0 + my + 0.5,
    side,
    hollow: holes / n > 0.06,
    dark: darkMean,
    light: ringMean,
    score: fill + isotropy - darkFrac * 4 - ringStd / ringMean,
  };
}

/* ------------------------------------------------------------ the cards */

/** The four in the card's order — top-left (the white-centred one), top-right, bottom-right, bottom-left — or null. */
function asCard(four) {
  const cx = four.reduce((t, q) => t + q.x, 0) / 4, cy = four.reduce((t, q) => t + q.y, 0) / 4;
  const ring = [...four].sort((a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx));
  /* convex: each turn the same way */
  for (let i = 0; i < 4; i++) {
    const p = ring[i], q = ring[(i + 1) % 4], r = ring[(i + 2) % 4];
    if ((q.x - p.x) * (r.y - q.y) - (q.y - p.y) * (r.x - q.x) <= 0) return null;
  }
  const len = (i) => Math.hypot(ring[(i + 1) % 4].x - ring[i].x, ring[(i + 1) % 4].y - ring[i].y);
  const e = [0, 1, 2, 3].map(len);
  if (e[0] / e[2] > 1.45 || e[2] / e[0] > 1.45 || e[1] / e[3] > 1.45 || e[3] / e[1] > 1.45) return null;
  const hollows = ring.filter((q) => q.hollow);
  if (hollows.length > 1) return null;
  /* the top-left: the white-centred one; its edge clockwise is a long one */
  let start;
  if (hollows.length === 1) {
    start = ring.indexOf(hollows[0]);
    if (len(start) < len((start + 1) % 4)) return null;
  } else {
    start = e[0] + e[2] >= e[1] + e[3] ? 0 : 1;
  }
  const order = [0, 1, 2, 3].map((i) => ring[(start + i) % 4]);
  const long = (e[start % 4] + e[(start + 2) % 4]) / 2, short = (e[(start + 1) % 4] + e[(start + 3) % 4]) / 2;
  const aspect = long / short;
  if (aspect < 1.3 || aspect > 2.1) return null;
  const pxPerMm = (long / CARD_V1.wMm + short / CARD_V1.hMm) / 2;
  const sideMm = order.reduce((t, q) => t + q.side, 0) / 4 / pxPerMm;
  if (sideMm < CARD_V1.squareMm * 0.65 || sideMm > CARD_V1.squareMm * 1.35) return null;
  return { order, hollowFound: hollows.length === 1, pxPerMm, aspect };
}

/** Card mm → photo px through four centres (photo px, in the card's order). */
function cardMap(corners) {
  const model = makeCardModel(corners, CARD_V1.wMm / 10, CARD_V1.hMm / 10);
  return { model, at: (xMm, yMm) => model.toImage(-yMm / 10, xMm / 10) };
}

/** How many of the checkerboard's 20 cells are dark or light in turn, as they should be, through the map. */
function checker(lumaAt, at, dark, light) {
  const { y0, cellW, cellH, cols, rows } = CARD_V1.board;
  const mid = (dark + light) / 2;
  let right = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const [x, y] = at(cellW * (c + 0.5), y0 + cellH * (r + 0.5));
      const v = lumaAt(x, y);
      if (v === null) continue;
      if ((v < mid) === ((c + r) % 2 === 0)) right++;
    }
  }
  return right / (rows * cols);
}

/** Mean luma of a 3 × 3 patch of the small copy, or null outside it. */
const smallLumaAt = (small) => (x, y) => {
  const i = Math.round(x - 0.5), j = Math.round(y - 0.5);
  if (i < 1 || j < 1 || i >= small.w - 1 || j >= small.h - 1) return null;
  let s = 0;
  for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) s += small.L[(j + dj) * small.w + i + di];
  return s / 9;
};

/** Mean luma round a point of the full photo (photo px), or null outside it. */
const fullLumaAt = (img, r = 2) => (x, y) => {
  const i = Math.round(x - 0.5), j = Math.round(y - 0.5);
  if (i < r || j < r || i >= img.w - r || j >= img.h - r) return null;
  let s = 0, n = 0;
  for (let dj = -r; dj <= r; dj++) {
    for (let di = -r; di <= r; di++) {
      const o = ((j + dj) * img.w + i + di) * 3;
      s += 0.299 * img.data[o] + 0.587 * img.data[o + 1] + 0.114 * img.data[o + 2]; n++;
    }
  }
  return s / n;
};

/**
 * The cards in a photo (an image from `loadPhoto`). Each: its four corners on
 * the full photo in the card's order, its px a cm at its middle, whether its
 * white-centred corner was seen, the checkerboard's agreement (0–1), and the
 * import page's own report for it. Also the candidates (full-photo px), for
 * the tap fallback and the pictures.
 */
export function findCards(img, { maxCards = 4, why = null } = {}) {
  const t0 = Date.now();
  const small = smallLuma(img);
  const D = darkMask(small, Math.round(Math.max(small.w, small.h) / 19));
  let cands = candidates(small, D, { why });
  cands.sort((a, b) => b.score - a.score);
  const all = cands.map((c) => ({ x: c.x * small.k, y: c.y * small.k, side: c.side * small.k, hollow: c.hollow }));
  cands = cands.slice(0, 36);
  const lumaS = smallLumaAt(small), lumaF = fullLumaAt(img);
  const cards = [];
  const used = new Set();
  for (let round = 0; round < maxCards; round++) {
    let best = null;
    const left = cands.filter((c) => !used.has(c));
    const n = left.length;
    for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) {
      const sa = left[a].side, sb = left[b].side;
      if (sa / sb > 1.8 || sb / sa > 1.8) continue;
      for (let c = b + 1; c < n; c++) {
        const sc = left[c].side;
        if (sa / sc > 1.8 || sc / sa > 1.8) continue;
        for (let d = c + 1; d < n; d++) {
          const sd = left[d].side;
          if (sa / sd > 1.8 || sd / sa > 1.8) continue;
          const card = asCard([left[a], left[b], left[c], left[d]]);
          if (!card) continue;
          const { at } = cardMap(card.order.map((q) => [q.x, q.y]));
          const dark = card.order.reduce((t, q) => t + q.dark, 0) / 4, light = card.order.reduce((t, q) => t + q.light, 0) / 4;
          const agree = checker(lumaS, at, dark, light);
          if (agree < 0.85) continue;
          const score = agree * 10 + (card.hollowFound ? 1 : 0) + card.order.reduce((t, q) => t + q.score, 0) / 4;
          if (!best || score > best.score) best = { ...card, agree, score, dark, light };
        }
      }
    }
    if (!best) break;
    best.order.forEach((q) => used.add(q));
    /* candidates inside this card are its own print: not corners of another */
    const quad = best.order.map((q) => [q.x, q.y]);
    for (const c of cands) if (inside(quad, [c.x, c.y])) used.add(c);
    /* refined on the full photo: the import page's own snap and order */
    const pts = best.order.map((q) => [q.x * small.k, q.y * small.k]);
    const { model, report } = measureCard(img, { card: { pts, wMm: CARD_V1.wMm, hMm: CARD_V1.hMm } });
    const corners = report.card.corners;
    const moved = Math.max(...corners.map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1])));
    const fullAt = cardMap(corners).at;
    const agreeFull = checker(lumaF, fullAt, best.dark, best.light);
    cards.push({
      corners,
      pxPerCm: +report.pxPerCm.toFixed(2),
      hollowFound: best.hollowFound,
      checker: +agreeFull.toFixed(2),
      movedPx: +moved.toFixed(1),
      model,
      report,
    });
  }
  return { cards, candidates: all, small: { k: small.k, w: small.w, h: small.h }, ms: Date.now() - t0 };
}

/** Whether a point lies inside a convex quad (corners in order). */
function inside(quad, [x, y]) {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const [ax, ay] = quad[i], [bx, by] = quad[(i + 1) % 4];
    const s = Math.sign((bx - ax) * (y - ay) - (by - ay) * (x - ax));
    if (s === 0) continue;
    if (sign === 0) sign = s;
    else if (s !== sign) return false;
  }
  return true;
}

/**
 * The fallback: a card from four rough taps (photo px), one near each corner
 * square, in any order. Each tap goes to the nearest candidate within 2.5 of
 * its sides (the candidates from `findCards`), else stays where it is for the
 * import page's own snap. Then the same refinement and checkerboard.
 */
export function cardFromTaps(img, taps, candidatesFull = []) {
  const pts = taps.map(([x, y]) => {
    let best = null, bestD = Infinity;
    for (const c of candidatesFull) {
      const d = Math.hypot(c.x - x, c.y - y);
      if (d < c.side * 2.5 && d < bestD) { best = c; bestD = d; }
    }
    return best ? [best.x, best.y] : [x, y];
  });
  const { model, report } = measureCard(img, { card: { pts, wMm: CARD_V1.wMm, hMm: CARD_V1.hMm } });
  const corners = report.card.corners;
  const lumaF = fullLumaAt(img);
  const dark = Math.min(...corners.map(([x, y]) => lumaF(x, y) ?? 255));
  const { at } = cardMap(corners);
  const paper = lumaF(...at(50, 3)) ?? 255; // between the top squares, above the ruler: plain paper
  return { corners, pxPerCm: +report.pxPerCm.toFixed(2), checker: +checker(lumaF, at, dark, paper).toFixed(2), model, report };
}

/** The projective map through four point pairs (8 equations, 8 unknowns), [h11 … h33] with h33 = 1. */
function dlt(src, dst) {
  const A = [];
  for (let i = 0; i < 4; i++) {
    const [u, v] = src[i], [x, y] = dst[i];
    A.push([u, v, 1, 0, 0, 0, -u * x, -v * x, x]);
    A.push([0, 0, 0, u, v, 1, -u * y, -v * y, y]);
  }
  for (let c = 0; c < 8; c++) {
    let p = c;
    for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]];
    for (let r = 0; r < 8; r++) {
      if (r === c) continue;
      const f = A[r][c] / A[c][c];
      for (let k = c; k < 9; k++) A[r][k] -= f * A[c][k];
    }
  }
  return [...A.map((row, i) => row[8] / row[i]), 1];
}

/** The focal length in px from the photo's EXIF (its 35 mm equivalent, as `camera.mjs` reads it), or null. */
export async function focalPx(file, img) {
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

/**
 * Two cards on one flat board: how card `b` was printed against card `a`
 * (1 = the same; 0.955 = 4.5% smaller). A tilted phone makes the nearer card
 * look bigger, so each card's own size is first put right by where it lies
 * on the board: the board's plane, in the camera's own terms, from each
 * card's four corners and the focal length (`f`, photo px; with none, the
 * phone is taken as straight above). Each card alone gives the plane; the
 * answer from each, and the angle between their two planes (a bent card, or
 * one not on the board, shows a large one), say how far to trust it.
 */
export function printRatio(a, b, f = null, img = null) {
  const cx = img ? img.w / 2 : 0, cy = img ? img.h / 2 : 0;
  const one = (card) => {
    const H = dlt([[0, 0], [10, 0], [10, 6], [0, 6]], card.corners);
    const at = (u, v) => { const d = H[6] * u + H[7] * v + H[8]; return [(H[0] * u + H[1] * v + H[2]) / d, (H[3] * u + H[4] * v + H[5]) / d]; };
    const e = 0.01, [x0, y0] = at(5, 3), [x1, y1] = at(5 + e, 3), [x2, y2] = at(5, 3 + e);
    const scale = Math.sqrt(Math.abs((x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0))) / e;
    if (!f) return { scale, normal: [0, 0, 1], ray: [0, 0, 1] };
    const Ki = (x, y, w) => [(x - cx * w) / f, (y - cy * w) / f, w];
    const m1 = Ki(H[0], H[3], H[6]), m2 = Ki(H[1], H[4], H[7]);
    let n = [m1[1] * m2[2] - m1[2] * m2[1], m1[2] * m2[0] - m1[0] * m2[2], m1[0] * m2[1] - m1[1] * m2[0]];
    const len = Math.hypot(...n);
    n = n.map((v) => v / len);
    if (n[2] < 0) n = n.map((v) => -v);
    return { scale, normal: n, ray: Ki(x0, y0, 1) };
  };
  const A = one(a), B = one(b);
  /* a point's px a cm on a plane goes with |n · ray|^1.5 (ray = (x', y', 1) in the camera's terms) */
  const ratioWith = (n) => {
    const dot = (r) => Math.abs(n[0] * r[0] + n[1] * r[1] + n[2] * r[2]);
    return (B.scale / A.scale) * (dot(A.ray) / dot(B.ray)) ** 1.5;
  };
  const mean = [0, 1, 2].map((i) => A.normal[i] + B.normal[i]);
  const ml = Math.hypot(...mean);
  const cos = A.normal.reduce((t, v, i) => t + v * B.normal[i], 0);
  const planesDeg = (Math.acos(Math.min(1, cos)) * 180) / Math.PI;
  const ratio = ratioWith(mean.map((v) => v / ml));
  /* the verdict, in words the page can show */
  const verdict = planesDeg > 3
    ? `The two cards don't lie flat in one plane (${planesDeg.toFixed(1)}° apart): one is bent, or not wholly on the board. Retake with both cards flat on the board.`
    : Math.abs(ratio - 1) > 0.02
      ? `The two cards disagree by ${(Math.abs(ratio - 1) * 100).toFixed(1)}%: one was printed at the wrong size. Check each card's ruler with a real ruler.`
      : null;
  return {
    verdict,
    ratio,
    fromA: ratioWith(A.normal),
    fromB: ratioWith(B.normal),
    planesDeg,
    tiltDeg: (Math.acos(Math.min(1, mean[2] / ml)) * 180) / Math.PI,
    raw: B.scale / A.scale,
  };
}

/* ------------------------------------------------------------ pictures */

/** A picture of the photo with each card's corners and order marked, and the other candidates as small rings. */
export async function drawMarks(file, img, found, out, width = 1400) {
  const s = width / img.w;
  const W = width, H = Math.round(img.h * s);
  const colours = ["#ff2d55", "#0a84ff", "#30d158", "#ff9f0a"];
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">`;
  for (const c of found.candidates) svg += `<circle cx="${c.x * s}" cy="${c.y * s}" r="${Math.max(6, c.side * s * 0.9)}" fill="none" stroke="#ffd60a" stroke-width="2" opacity="0.9"/>`;
  found.cards.forEach((card, n) => {
    const col = colours[n % colours.length];
    const pts = card.corners.map(([x, y]) => `${x * s},${y * s}`).join(" ");
    svg += `<polygon points="${pts}" fill="${col}" fill-opacity="0.12" stroke="${col}" stroke-width="4"/>`;
    card.corners.forEach(([x, y], i) => {
      svg += `<circle cx="${x * s}" cy="${y * s}" r="9" fill="${col}" stroke="#fff" stroke-width="2"/>`;
      svg += `<text x="${x * s + 12}" y="${y * s - 10}" font-family="Arial" font-size="22" font-weight="bold" fill="#fff" stroke="#000" stroke-width="4" paint-order="stroke">${["TL", "TR", "BR", "BL"][i]}</text>`;
    });
    const [mx, my] = card.corners.reduce(([a, b], [x, y]) => [a + x / 4, b + y / 4], [0, 0]);
    svg += `<text x="${mx * s}" y="${my * s}" text-anchor="middle" font-family="Arial" font-size="30" font-weight="bold" fill="#fff" stroke="#000" stroke-width="5" paint-order="stroke">card ${n + 1}: ${card.pxPerCm} px/cm</text>`;
  });
  svg += `</svg>`;
  await sharp(file).rotate().resize({ width: W }).composite([{ input: Buffer.from(svg) }]).jpeg({ quality: 82 }).toFile(out);
}

/* ------------------------------------------------------------ the self-test */

/** A seeded random number generator (mulberry32), so the self-test draws the same every time. */
function rng(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Card v1's print at (x, y) mm from its top-left centre: its colour as [r, g, b], or null off the card. */
function cardPrint(x, y) {
  const m = CARD_V1;
  if (x < -9 || x > m.wMm + 9 || y < -9 || y > m.hMm + 9) return null;
  const ink = [28, 30, 38], paper = [236, 238, 242];
  const half = m.squareMm / 2;
  for (const [cx, cy, hollow] of [[0, 0, true], [m.wMm, 0, false], [m.wMm, m.hMm, false], [0, m.hMm, false]]) {
    if (Math.abs(x - cx) <= half && Math.abs(y - cy) <= half) {
      if (hollow && Math.abs(x - cx) <= m.holeMm / 2 && Math.abs(y - cy) <= m.holeMm / 2) return paper;
      return ink;
    }
  }
  const { y0, cellW, cellH, cols, rows } = m.board;
  if (x >= 0 && x < cols * cellW && y >= y0 && y < y0 + rows * cellH) {
    const c = Math.floor(x / cellW), r = Math.floor((y - y0) / cellH);
    return (c + r) % 2 === 0 ? ink : paper;
  }
  /* the ruler: a line and its ticks */
  if (x >= 0 && x <= 100 && y >= 9.6 && y <= 10.2) return ink;
  if (x >= 0 && x <= 100 && y >= 7.5 && y < 9.6 && Math.abs(x - Math.round(x)) < 0.12) return ink;
  /* the colour patches */
  const patch = [[245, 245, 245], [150, 150, 155], [90, 90, 98], [50, 52, 60], [25, 27, 35], [180, 30, 50], [20, 110, 70], [20, 70, 190]];
  if (y >= 41 && y <= 52) {
    const i = Math.floor(x / 12.7);
    if (i >= 0 && i < 8 && x - i * 12.7 <= 11.2) return patch[i];
  }
  /* lines of text under the title and at the foot */
  if ((y >= -2.5 && y <= 0.5 && x > 30 && x < 75) || (y >= 57 && y <= 58.5 && x > 15 && x < 85)) return Math.floor(x * 1.7) % 3 === 0 ? ink : paper;
  return paper;
}

/** The made-up cloth: a yellow ground with orange and purple petals, dark stems and dots. */
function makeCloth(w, h, rand) {
  const data = new Uint8ClampedArray(w * h * 3);
  for (let i = 0; i < w * h; i++) { data[i * 3] = 206; data[i * 3 + 1] = 177; data[i * 3 + 2] = 113; }
  const blob = (cx, cy, rx, ry, turn, col) => {
    const cs = Math.cos(turn), sn = Math.sin(turn), r = Math.ceil(Math.max(rx, ry));
    for (let y = Math.max(0, Math.floor(cy - r)); y < Math.min(h, cy + r); y++) {
      for (let x = Math.max(0, Math.floor(cx - r)); x < Math.min(w, cx + r); x++) {
        const u = ((x - cx) * cs + (y - cy) * sn) / rx, v = (-(x - cx) * sn + (y - cy) * cs) / ry;
        if (u * u + v * v <= 1) { const o = (y * w + x) * 3; data[o] = col[0]; data[o + 1] = col[1]; data[o + 2] = col[2]; }
      }
    }
  };
  const n = Math.round((w * h) / 9000);
  for (let i = 0; i < n; i++) {
    const cx = rand() * w, cy = rand() * h, s = 8 + rand() * 6;
    for (let p = 0; p < 5; p++) { const t = (p / 5) * Math.PI * 2 + rand(); blob(cx + Math.cos(t) * s, cy + Math.sin(t) * s, s * 0.6, s * 0.3, t, [222, 104, 52]); }
    const t = rand() * Math.PI * 2;
    blob(cx + Math.cos(t) * s * 1.4, cy + Math.sin(t) * s * 1.4, s * 0.55, s * 0.28, t, [92, 52, 120]);
    for (let k = 0; k < 9; k++) blob(cx - s * 0.2 * k, cy + s + k * 1.6, 1.4, 1.4, 0, [70, 82, 40]);
    blob(rand() * w, rand() * h, 2.2, 2.2, 0, [222, 104, 52]);
  }
  return data;
}

/**
 * A made-up photo: cloth, cards placed by maps (card mm → px), a tilt of light, glare, blur and noise.
 * @param {{ w?: number, h?: number, cards?: { H: number[], print?: number }[], seed?: number, tape?: boolean }} opts
 */
function makePhoto({ w = 2400, h = 1800, cards = [], seed = 1, tape = false }) {
  const rand = rng(seed);
  const data = makeCloth(w, h, rand);
  if (tape) {
    /* a tape along the left: white with dark ticks and red number boxes with white digits */
    for (let y = 0; y < h; y++) for (let x = 30; x < 130; x++) {
      const o = (y * w + x) * 3;
      let col = [240, 240, 236];
      if (x < 70 && y % 20 < 2) col = [20, 20, 20];
      if (x >= 80 && x < 120 && y % 200 > 150 && y % 200 < 190) col = (x % 9 < 3 && y % 7 < 4) ? [250, 250, 250] : [190, 25, 40];
      data[o] = col[0]; data[o + 1] = col[1]; data[o + 2] = col[2];
    }
  }
  for (const { H } of cards) {
    /* inverse map, 2 × 2 samples a pixel */
    const Hi = inv3(H);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let r = 0, g = 0, b = 0, n = 0;
        for (const [dx, dy] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) {
          const d = Hi[6] * (x + dx) + Hi[7] * (y + dy) + Hi[8];
          const u = (Hi[0] * (x + dx) + Hi[1] * (y + dy) + Hi[2]) / d, v = (Hi[3] * (x + dx) + Hi[4] * (y + dy) + Hi[5]) / d;
          const c = cardPrint(u, v);
          if (!c) continue;
          r += c[0]; g += c[1]; b += c[2]; n++;
        }
        if (!n) continue;
        const o = (y * w + x) * 3;
        data[o] = (data[o] * (4 - n) + r) / 4; data[o + 1] = (data[o + 1] * (4 - n) + g) / 4; data[o + 2] = (data[o + 2] * (4 - n) + b) / 4;
      }
    }
  }
  /* light from one side (0.8 → 1.1), a soft glare, a 3 × 3 blur, noise */
  const gx = w * (0.3 + rand() * 0.4), gy = h * (0.3 + rand() * 0.4);
  const out = new Uint8Array(w * h * 3);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const light = 0.8 + 0.3 * (x / w) + 0.12 * Math.exp(-((x - gx) ** 2 + (y - gy) ** 2) / (2 * (w * 0.08) ** 2));
      for (let ch = 0; ch < 3; ch++) {
        let s = 0, n = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const xx = Math.min(w - 1, Math.max(0, x + dx)), yy = Math.min(h - 1, Math.max(0, y + dy));
          s += data[(yy * w + xx) * 3 + ch]; n++;
        }
        out[(y * w + x) * 3 + ch] = Math.max(0, Math.min(255, Math.round((s / n) * light + (rand() - 0.5) * 10)));
      }
    }
  }
  return { w, h, data: out };
}

function inv3([a, b, c, d, e, f, g, h, i]) {
  const A = e * i - f * h, B = f * g - d * i, C = d * h - e * g;
  const det = a * A + b * B + c * C;
  return [A, c * h - b * i, b * f - c * e, B, a * i - c * g, c * d - a * f, C, b * g - a * h, a * e - b * d].map((v) => v / det);
}

/** A map (card mm → photo px): `scale` px a mm, turned `turnDeg`, its top-left centre at (tx, ty), tilted by `tilt` (a small perspective). */
function placeCard(scale, turnDeg, tx, ty, tilt = [0, 0]) {
  const t = (turnDeg * Math.PI) / 180, c = Math.cos(t) * scale, s = Math.sin(t) * scale;
  return [c, -s, tx, s, c, ty, tilt[0], tilt[1], 1];
}
const applyMap = (H, u, v) => { const d = H[6] * u + H[7] * v + H[8]; return [(H[0] * u + H[1] * v + H[2]) / d, (H[3] * u + H[4] * v + H[5]) / d]; };
/* the made-up photos, for the automatic run's own tests too (src/lib/fabrics/autoChecks.test.ts) */
export { makePhoto, placeCard, applyMap };

/** The self-test's cases, in order (for `selftest`'s `only`). */
export const SELFTEST_CASES = ["one card", "upside down, tilted", "two cards, the second printed at 95.5%", "a tape, no card"];

/**
 * Made-up photos with known cards: one card, one upside down and tilted, two
 * cards (one printed at 95.5%), no card but a tape. Each card must be found
 * within 1.5 px of where it was drawn, its taps (up to 4 mm off, any way) must
 * give the same corners, the misprint must be read, and the tape must give no
 * card. Returns the failures (an empty list when all is well).
 *
 * @param {(line: string) => void} [log]
 * @param {number | null} [only] one case's index in `SELFTEST_CASES`, or all
 */
export function selftest(log = console.log, only = null) {
  const fails = [];
  const truthOf = (H, scale = 1) => [[0, 0], [100, 0], [100, 60], [0, 60]].map(([u, v]) => applyMap(H, u * scale, v * scale));
  const cases = [
    { name: "one card", cards: [{ H: placeCard(9, 4, 700, 500) }] },
    { name: "upside down, tilted", cards: [{ H: placeCard(8, 183, 1700, 1300, [0.00012, -0.00008]) }] },
    { name: "two cards, the second printed at 95.5%", cards: [{ H: placeCard(7, -2, 250, 250) }, { H: placeCard(7 * 0.955, -1.5, 1400, 1100), print: 0.955 }] },
    { name: "a tape, no card", cards: [], tape: true },
  ];
  cases.forEach((cs, n) => {
    if (only !== null && only !== n) return;
    const img = makePhoto({ cards: cs.cards, seed: 11 + n, tape: cs.tape });
    const found = findCards(img);
    if (found.cards.length !== cs.cards.length) {
      fails.push(`${cs.name}: ${found.cards.length} cards found, ${cs.cards.length} drawn`);
      log(`✗ ${cs.name}: ${found.cards.length} found of ${cs.cards.length}`);
      return;
    }
    let worst = 0;
    for (const drawn of cs.cards) {
      const truth = truthOf(drawn.H);
      const card = found.cards.find((c) => Math.hypot(c.corners[0][0] - truth[0][0], c.corners[0][1] - truth[0][1]) < 40);
      if (!card) { fails.push(`${cs.name}: a card not found where drawn`); continue; }
      const off = Math.max(...card.corners.map((p, i) => Math.hypot(p[0] - truth[i][0], p[1] - truth[i][1])));
      worst = Math.max(worst, off);
      if (off > 1.5) fails.push(`${cs.name}: a corner ${off.toFixed(2)} px from where it was drawn`);
      /* the taps: each corner tapped up to 4 mm off, eight ways round */
      const pxPerMm = card.pxPerCm / 10;
      for (let k = 0; k < 8; k++) {
        const t = (k / 8) * Math.PI * 2;
        const taps = truth.map(([x, y], i) => [x + Math.cos(t + i) * 4 * pxPerMm, y + Math.sin(t + i) * 4 * pxPerMm]).reverse();
        const tapped = cardFromTaps(img, taps, found.candidates);
        const d = Math.max(...tapped.corners.map((p, i) => Math.hypot(p[0] - card.corners[i][0], p[1] - card.corners[i][1])));
        if (d > 0.5 || tapped.checker < 0.9) fails.push(`${cs.name}: taps ${k + 1} gave corners ${d.toFixed(2)} px off (checkerboard ${tapped.checker})`);
      }
    }
    let note = "";
    if (cs.cards.length === 2) {
      const [a, b] = found.cards[0].corners[0][1] < found.cards[1].corners[0][1] ? found.cards : [found.cards[1], found.cards[0]];
      const { ratio } = printRatio(a, b);
      note = `, the second printed at ${(ratio * 100).toFixed(1)}%`;
      if (Math.abs(ratio - 0.955) > 0.006) fails.push(`${cs.name}: read as printed at ${(ratio * 100).toFixed(1)}%, drawn at 95.5%`);
    }
    log(`${fails.length ? "·" : "✓"} ${cs.name}: ${found.cards.length} found, worst corner ${worst.toFixed(2)} px off${note} (${found.ms} ms)`);
  });
  return fails;
}

/* ------------------------------------------------------------ the command */

const self = fileURLToPath(import.meta.url);
if (process.argv[1] && resolve(process.argv[1]) === self) {
  const args = process.argv.slice(2);
  if (args[0] === "--selftest") {
    const fails = selftest();
    console.log(fails.length ? `\n${fails.length} failed:\n${fails.join("\n")}` : "\nall passed");
    process.exit(fails.length ? 1 : 0);
  }
  const m = args.indexOf("--marks");
  const marks = m >= 0 ? args.splice(m, 2)[1] : null;
  if (!args.length) {
    console.log("usage: node tools/fabric-import/findCards.mjs <photo>... [--marks <dir>] | --selftest");
    process.exit(1);
  }
  for (const file of args) {
    const img = await loadPhoto(file);
    const found = findCards(img);
    console.log(`${basename(file)} (${img.w} × ${img.h}): ${found.cards.length ? `${found.cards.length} card${found.cards.length > 1 ? "s" : ""}` : "no card found"} in ${found.ms} ms, ${found.candidates.length} candidate squares`);
    found.cards.forEach((c, i) => {
      console.log(`  card ${i + 1}: ${c.pxPerCm} px a cm, checkerboard ${Math.round(c.checker * 100)}%, white-centred corner ${c.hollowFound ? "seen" : "NOT seen"}, refined ${c.movedPx} px, corners ${JSON.stringify(c.corners)}`);
      for (const w of c.report.warnings) console.log(`    ! ${w}`);
      /* the fallback: each corner tapped 4 mm and 8 mm off, eight ways round, must give the same corners */
      for (const mm of [4, 8]) {
        let same = 0;
        const pxPerMm = c.pxPerCm / 10;
        for (let k = 0; k < 8; k++) {
          const t = (k / 8) * Math.PI * 2;
          const taps = c.corners.map(([x, y], i) => [x + Math.cos(t + i) * mm * pxPerMm, y + Math.sin(t + i) * mm * pxPerMm]).reverse();
          const tapped = cardFromTaps(img, taps, found.candidates);
          const d = Math.max(...tapped.corners.map((p, j) => Math.hypot(p[0] - c.corners[j][0], p[1] - c.corners[j][1])));
          if (d <= 0.5 && tapped.checker >= 0.9) same++;
        }
        console.log(`    taps ${mm} mm off: ${same} of 8 give the same corners`);
      }
    });
    if (found.cards.length === 2) {
      const [a, b] = found.cards;
      const f = await focalPx(file, img);
      const r = printRatio(a, b, f, img);
      console.log(`  card 2 against card 1: printed at ${(r.ratio * 100).toFixed(1)}% (the plane from card 1 alone ${(r.fromA * 100).toFixed(1)}%, from card 2 ${(r.fromB * 100).toFixed(1)}%; their planes ${r.planesDeg.toFixed(1)}° apart; the phone ${r.tiltDeg.toFixed(1)}° off straight down; as photographed ${(r.raw * 100).toFixed(1)}%; focal length ${f ? f.toFixed(0) + " px" : "not in the photo"})`);
      console.log(r.verdict ? `  ! ${r.verdict}` : `  the two cards agree within 2%`);
    }
    if (marks) await drawMarks(file, img, found, join(marks, basename(file).replace(/\.[^.]+$/, "") + "-cards.jpg"));
  }
}

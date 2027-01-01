/*
  The phone's figure as pictures (2027-01-01) — the sums behind them, with
  no browser in them, so each can be checked on its own. The drawing and
  the showing are `components/visualizer/stagePictures.ts`'s.

  On the phone the stage shows only finished, flattened pictures of the
  whole dressed figure, each checked before it shows: the soft one at the
  screen's own pixels, and, zoomed in, a sharp one at two or three times
  them. Safari painted the live drawing a layer at a time and could show
  one before its pictures were decoded — a white skirt, the print missing,
  the legs through the dress (the user's XR, 2026-12-31). A picture is
  drawn whole into a canvas first, out of sight, and shown only once its
  pixels say it is whole.
*/

export interface Box {
  width: number;
  height: number;
}

export interface FrameBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A marker's cell in the strip under the picture, in pixels, and the gap round it. */
export const MARKER_CELL = 16;
export const MARKER_GAP = 4;

/**
 * A picture of the whole figure drawn into a stage of `box` CSS pixels at
 * `px` device pixels each: its size in pixels, the scale (pixels a canvas
 * unit), and the viewBox that draws `frame` there exactly as the stage's
 * svg does — fitted whole and centred — but widened to the picture's own
 * shape, so a strip `strip` pixels high can go under it without moving
 * anything in it. The strip is where the markers go (`markerCells`).
 */
export function pictureGeometry(frame: FrameBox, box: Box, px: number, strip = 0) {
  const width = Math.max(1, Math.round(box.width * px));
  const height = Math.max(1, Math.round(box.height * px));
  /* the stage's svg fits its viewBox whole and centred (xMidYMid meet) */
  const s = Math.min(width / frame.w, height / frame.h);
  const x = frame.x - (width - frame.w * s) / 2 / s;
  const y = frame.y - (height - frame.h * s) / 2 / s;
  return {
    width,
    height,
    /** Pixels a canvas unit. */
    s,
    /** The picture's own viewBox, the strip under it included. */
    viewBox: [x, y, width / s, (height + strip) / s] as const,
    /** Where the strip begins, in canvas units. */
    stripY: y + height / s,
  };
}

/** The markers' cells in the strip, in pixels from its top-left corner: `n` of them, in rows as wide as the picture allows. */
export function markerCells(n: number, width: number): { x: number; y: number }[] {
  const step = MARKER_CELL + MARKER_GAP;
  const perRow = Math.max(1, Math.floor((width - MARKER_GAP) / step));
  return Array.from({ length: n }, (_, i) => ({ x: MARKER_GAP + (i % perRow) * step, y: MARKER_GAP + Math.floor(i / perRow) * step }));
}

/** The strip's height for `n` markers in a picture `width` pixels wide. */
export function stripHeight(n: number, width: number): number {
  if (n <= 0) return 0;
  const cells = markerCells(n, width);
  return cells[cells.length - 1].y + MARKER_CELL + MARKER_GAP;
}

/**
 * Each marker's cell read back: the most opacity anything drew in it. Each
 * marker is one of the pictures inside the drawing (a fabric's photo, the
 * body's, a fold's ridges), drawn small in the strip in the same pass.
 * Safari can draw a drawing before the pictures in it are ready, and draws
 * nothing where they go. `rgba` is the strip read back, `width` pixels a row.
 */
export function cellMaxima(rgba: ArrayLike<number>, width: number, cells: readonly { x: number; y: number }[]): number[] {
  return cells.map((c) => {
    let most = 0;
    for (let y = c.y; y < c.y + MARKER_CELL; y++)
      for (let x = c.x; x < c.x + MARKER_CELL; x++) {
        const a = rgba[(y * width + x) * 4 + 3];
        if (a > most) most = a;
      }
    return most;
  });
}

/** A marker this solid drew its picture, whatever the picture: none shows less than this of itself. */
export const MARKER_SOLID = 64;

/**
 * Which markers did not draw (2027-01-01, round 4): a marker is missing
 * when its cell has less than a quarter of what its own picture shows drawn
 * alone at that size (`alone`, the most opacity in it) — and nothing at all
 * is always missing. A picture with nothing to show alone is never counted.
 *
 * Measured against the picture itself, not one fixed opacity: a gathered
 * skirt's fold ridges are a faint picture, its most opacity 18 of 255 drawn
 * whole, and a fixed least of 64 took it as never ready — four looks' soft
 * pictures failed every try, and the tap on them did nothing (the user's XR).
 * `alone` for a marker may be unknown (`undefined`): then it counts as drawn
 * only when solid (`MARKER_SOLID`), as before — the caller asks for the
 * picture alone only for those that are not.
 */
export function missingMarkers(maxima: readonly number[], alone: readonly (number | undefined)[] = []): number[] {
  const missing: number[] = [];
  maxima.forEach((most, i) => {
    const own = alone[i];
    if (own === undefined) {
      if (most < MARKER_SOLID) missing.push(i);
    } else if (own > 0 && most < Math.max(1, own / 4)) missing.push(i);
  });
  return missing;
}

/**
 * Whether the body is covered: at points well inside its outline, the
 * picture should be solid — skin or cloth, never the stage behind. A
 * picture drawn only in part, or not at all, is not. `alphas` are the
 * picture's at those points.
 */
export function bodyCovered(alphas: readonly number[], least = 200, share = 0.97): boolean {
  if (alphas.length === 0) return false;
  let solid = 0;
  for (const a of alphas) if (a >= least) solid++;
  return solid >= alphas.length * share;
}

/**
 * Two pictures of the same thing, pixel for pixel, compared a block at a
 * time: the mean difference in each `block`-pixel block of the colours as
 * they show (each weighed by its opacity), the worst block, and how many
 * blocks are off by more than `limit` levels. The sharp picture's pieces,
 * brought down to the soft one's size, against the soft one: a print
 * missing, white cloth or the body through the cloth is off by far more
 * than a finer drawing of the same thing.
 */
export function blockDiff(a: ArrayLike<number>, b: ArrayLike<number>, width: number, height: number, block = 8, limit = 40) {
  let worst = 0;
  let off = 0;
  let blocks = 0;
  for (let by = 0; by < height; by += block)
    for (let bx = 0; bx < width; bx += block) {
      let sum = 0;
      let n = 0;
      for (let y = by; y < Math.min(height, by + block); y++)
        for (let x = bx; x < Math.min(width, bx + block); x++) {
          const i = (y * width + x) * 4;
          const [aa, ba] = [a[i + 3] / 255, b[i + 3] / 255];
          sum +=
            (Math.abs(a[i] * aa - b[i] * ba) + Math.abs(a[i + 1] * aa - b[i + 1] * ba) + Math.abs(a[i + 2] * aa - b[i + 2] * ba) + Math.abs(a[i + 3] - b[i + 3])) / 4;
          n++;
        }
      if (!n) continue;
      const d = sum / n;
      blocks++;
      if (d > worst) worst = d;
      if (d > limit) off++;
    }
  return { blocks, off, worst: Math.round(worst * 10) / 10 };
}

export interface Piece {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * The sharp picture's pieces: squares of `size` pixels over a picture of
 * `width` × `height`, those with nothing of the figure in them left out
 * (`empty`), in rows from the top. Safari draws each of the cloth's masks
 * and filters whole the first time a piece touches it, and keeps it for the
 * rest: from the top, the bodice's are drawn in one piece and the skirt's
 * in another, lower down — from the middle out, one piece drew them all
 * (the lab, 2027-01-01: the longest piece 1.0 s against 2.0 s). The
 * picture shows only whole, so the order shows nowhere.
 * `across`, the pieces' width: the picture's whole width for a document
 * Safari draws whole at every piece (see `HEAVY`) — rows, not squares.
 */
export function planPieces(width: number, height: number, size: number, empty: (p: Piece) => boolean = () => false, across = size): Piece[] {
  const out: Piece[] = [];
  for (let y = 0; y < height; y += size)
    for (let x = 0; x < width; x += across) {
      const p = { x, y, w: Math.min(across, width - x), h: Math.min(size, height - y) };
      if (!empty(p)) out.push(p);
    }
  return out;
}

/**
 * A document Safari draws whole at every piece (round 4, the lab): one with
 * an image inside a filter — a gathered or tiered skirt's gathers, a cowl's
 * folds, the one way a filter reads a shape of its own. Safari keeps no
 * filter with one from piece to piece, so each piece costs all of it: her
 * comfy dress, 0.25 s a piece whatever its size — 7.0 s in 24 squares, 2.4 s
 * in 6 rows; at 2×, 1.3 s a piece, 96 s in 77 squares, 16 s in 11 rows. Its
 * pieces are rows the picture's width (`planPieces`'s `across`), each as
 * long as a square.
 */
export const HEAVY = /<feImage\b/;

/**
 * Whether a lit part's picture lies on the figure: `lit` are the glow's
 * opacities at sample points, `under` the figure's at the same points (the
 * most of it near each, so a glow's soft edge a pixel past the figure is
 * not counted). A glow drawn without its part's shape is a white square,
 * most of it off the figure; one that lies on it is never more than a few
 * points off.
 */
export function glowOnFigure(lit: readonly number[], under: readonly number[], least = 64, share = 0.03): { on: number; off: number; ok: boolean } {
  let on = 0;
  let off = 0;
  for (let i = 0; i < lit.length; i++) {
    if (lit[i] < least) continue;
    on++;
    if (under[i] < 16) off++;
  }
  return { on, off, ok: off <= Math.max(12, on * share) };
}

/**
 * The zoom the phone's stage goes to at most, and how many times the
 * screen's pixels its sharp picture is drawn at: 3× on a 2× picture — the
 * user's choice on the XR (2027-01-01, round 4; the 3× picture and 4× zoom
 * were a switch in the diagnostic mode to compare, now gone).
 */
export const PHONE_MOST_ZOOM = 3;
export const SHARP_TIMES = 2;

/**
 * The second drawing a soft picture is checked against (round 4): the same
 * document loaded afresh as its own image, declared at half the size, drawn
 * and compared with the picture brought down to it, a block of 8 of its
 * pixels at a time. Safari draws each image's pieces of cloth on their own,
 * so one can come out blank while the pictures inside it drew; a fresh image
 * does not share that. Two good drawings at the two sizes differed by at
 * most 17 levels a block in the lab (sailor, maxi, suit), two at the same
 * size not by one byte; a blank strap is off by over 60.
 */
export const AGREE_SCALE = 0.5;
export const AGREE_BLOCK = 8;
export const AGREE_LIMIT = 40;

/**
 * Whether the second drawing agrees with the picture (both at the second's
 * size, `width` × `height`): no block off by more than `AGREE_LIMIT`.
 */
export function agree(picture: ArrayLike<number>, second: ArrayLike<number>, width: number, height: number) {
  const d = blockDiff(picture, second, width, height, AGREE_BLOCK, AGREE_LIMIT);
  return { ...d, ok: d.blocks > 0 && d.off === 0 };
}

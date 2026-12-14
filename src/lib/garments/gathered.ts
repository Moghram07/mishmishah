/*
  Plain `.ts`, no JSX: what a gathered skirt's print does, as numbers — see
  `gatheredFaces`. The drawing lays the print by it (`dress.tsx`); a test
  holds it to true size.
*/
import type { Pt } from "./fit.ts";

/**
 * A gathered skirt, as its faces read it: the row it shows from and whether
 * that is the seam it is gathered into (under a jacket's hem it is not), its
 * span across at a row, its hem, and where its folds reach the hem, 0 to 1
 * across it — see `fallOf`'s `waves`.
 */
export interface GatheredSpec {
  top: number;
  gathered: boolean;
  /** Its span across at a row, left to right — the drawn outline's. */
  span: (y: number) => readonly [number, number] | undefined;
  /** The hem's corners, left and right, at the side seams. */
  corners: readonly [Pt, Pt];
  /** The hem as drawn, left to right. */
  hem: readonly Pt[];
  /** Where each fold's crest reaches the hem, across it from 0 to 1. */
  at: readonly number[];
  /**
   * How much cloth is gathered into the seam for every unit of it: the
   * maxi's hem across over its top across, so that hung down to the hem the
   * cloth is spread flat and nothing more is hidden there — see
   * `gatheredFaces`.
   */
  ratio: number;
}

/**
 * One face of a gathered skirt: the cloth between two of its folds, facing
 * you. `d` is its outline on the figure; `local` the same outline in the
 * print's own frame, for the drawing to fill inside `transform` — so the
 * print is laid on the face moved and turned, never resized.
 */
export interface GatheredFace {
  d: string;
  local: string;
  transform: string;
  /** How far along the cloth this face starts at the seam, in units — what is hidden before it, and shown. */
  shift: number;
  /** How far it is turned, in degrees: its fold's lean. */
  turn: number;
}

/** How far in from the outline a face keeps, so only the skirt's own path draws its edge. */
const FACE_INSET = 1.5;
/** And how far up from the hem: less, so a stripe runs on to it unbroken. */
const HEM_INSET = 0.5;
/**
 * How far apart the rows a face's sides are sampled at: 3.4 cm, close enough
 * to follow the outline within its inset — every face is drawn six times
 * over, so each point it need not have is markup the phone need not read.
 */
const FACE_STEP = 18;
/** How far under its seam a face's sides are sampled three times as closely. */
const FACE_CLOSE = 40;
/** How far apart the rows its fold lines are sampled at. */
const LINE_STEP = 12;

const f1 = (v: number) => (Math.round(v * 10) / 10).toString();
const pathOf = (pts: readonly Pt[]) => `M${pts.map(([x, y]) => `${f1(x)} ${f1(y)}`).join(" L")} Z`;

/**
 * The valleys between a gathered skirt's folds, across it from 0 to 1: the
 * left side, half-way between each fold's crest and the next, and the right
 * side. A face lies between each two, its crest in its middle.
 */
export const gatheredValleys = (at: readonly number[]): number[] => [
  0,
  ...at.slice(1).map((t, i) => (at[i] + t) / 2),
  1,
];

/**
 * A gathered skirt's faces — the cloth between its folds, facing you, each
 * cut with its print at true size.
 *
 * Gathered into a seam, a skirt holds more cloth than the seam is wide:
 * `ratio` times as much. The rest is not shrunk into the width; it is folded
 * away, into the valleys between the folds, where it cannot be seen. So each
 * face shows the print at its own size, and between one face and the next
 * the print jumps on by the cloth that the valley swallowed: at the seam,
 * (ratio − 1) times the face's own width — a flower half-shown on one face
 * goes on, a little further along, on the next. Lower down the folds open
 * out as the skirt does, more of the cloth comes into view, and at the hem
 * of the maxi, spread to its full width, none is hidden. Each face hangs on
 * the line of its fold, so its print is turned to that line, as the grain of
 * a gathered skirt fans out with its folds.
 *
 * Under a jacket's hem (`gathered` false) the seam is hidden and so are the
 * gathers; the faces are the same, read from that hem.
 */
export function gatheredFaces(s: GatheredSpec): GatheredFace[] {
  const { top, span, corners, hem, at, ratio } = s;
  const corner = Math.min(corners[0][1], corners[1][1]);
  /* from just under its top edge, which the skirt's own path draws */
  const rows: number[] = [];
  /* closely under the seam, where the outline turns from it; further apart below, where it runs straight */
  for (let y = top + 0.5; y < corner; y += y < top + FACE_CLOSE ? FACE_STEP / 3 : FACE_STEP) rows.push(y);
  rows.push(corner);
  const spans = rows.map((y) => {
    const [l, r] = span(y + 0.5) ?? [corners[0][0], corners[1][0]];
    return [l + FACE_INSET, r - FACE_INSET] as const;
  });
  const xAt = (t: number, k: number) => spans[k][0] + (spans[k][1] - spans[k][0]) * t;
  /* the hem's row under a point, raised by the inset: where a face ends */
  const hemAt = (x: number): number => {
    for (let i = 1; i < hem.length; i++) {
      const [x0, y0] = hem[i - 1];
      const [x1, y1] = hem[i];
      if ((x0 <= x && x <= x1) || (x1 <= x && x <= x0)) return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0 || 1) - HEM_INSET;
    }
    return corner - HEM_INSET;
  };
  const valleys = gatheredValleys(at);
  const last = rows.length - 1;
  /* the centre of the cloth at its top, where nothing is shifted */
  const centre = (spans[0][0] + spans[0][1]) / 2;
  return at.map((crest, j) => {
    const [a, b] = [valleys[j], valleys[j + 1]];
    const left = rows.map((y, k) => [xAt(a, k), y] as Pt);
    const right = rows.map((y, k) => [xAt(b, k), y] as Pt);
    const [xl, xr] = [left[last][0], right[last][0]];
    const along = hem.filter(([x]) => x > xl && x < xr).map(([x, y]) => [x, y - HEM_INSET] as Pt);
    const pts: Pt[] = [...left, [xl, hemAt(xl)], ...along, [xr, hemAt(xr)], ...right.reverse()];
    /* the fold's line, crest at the top to crest at the hem corner's row; the print turned to it */
    const c0 = xAt(crest, 0);
    const c1 = xAt(crest, last);
    const turn = (Math.atan2(-(c1 - c0), corner - top) * 180) / Math.PI;
    /* the cloth this face's crest is cut from, along from the centre: the seam's width, gathered */
    const shift = (ratio - 1) * (c0 - centre);
    const from = centre + ratio * (c0 - centre);
    const rad = (turn * Math.PI) / 180;
    const [cos, sin] = [Math.cos(rad), Math.sin(rad)];
    /* the inverse of translate(c0 top) rotate(turn) translate(-from -top): the face in the print's frame */
    const local = pts.map(([x, y]): Pt => {
      const [dx, dy] = [x - c0, y - top];
      return [from + dx * cos + dy * sin, top - dx * sin + dy * cos];
    });
    return {
      d: pathOf(pts),
      local: pathOf(local),
      transform: `translate(${f1(c0)} ${f1(top)}) rotate(${(Math.round(turn * 100) / 100).toString()}) translate(${f1(-from)} ${f1(-top)})`,
      shift,
      turn,
    };
  });
}

/**
 * A gathered skirt's folds as lines, each from its top to below the hem: the
 * valleys between its faces, where the hidden cloth turns in — shadow — and
 * the crests, the faces' middles, nearest you — light. Interior valleys only:
 * the sides are the outline's.
 */
export function gatheredLines(s: GatheredSpec): { valleys: Pt[][]; crests: Pt[][] } {
  const { top, span, corners, at } = s;
  const corner = Math.min(corners[0][1], corners[1][1]);
  const rows: number[] = [];
  for (let y = top; y < corner; y += LINE_STEP) rows.push(y);
  rows.push(corner);
  const spans = rows.map((y) => span(y + 0.5) ?? [corners[0][0], corners[1][0]]);
  const line = (t: number): Pt[] => {
    const pts = rows.map((y, k) => [spans[k][0] + (spans[k][1] - spans[k][0]) * t, y] as Pt);
    const [x, y] = pts[pts.length - 1];
    /* on past the hem — the region trims it — so each reaches the hem where it waves or sags */
    return [...pts, [x, y + 30]];
  };
  return {
    valleys: gatheredValleys(at).slice(1, -1).map(line),
    crests: at.map(line),
  };
}

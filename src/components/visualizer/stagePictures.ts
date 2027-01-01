import type { BodyType, Fabric, FabricRegionId, Outfit } from "@/types";
import { BODY_CANVAS } from "@/lib/mannequin/bodies";
import { frameFor, type Viewport } from "@/lib/mannequin/frame";
import { OUTLINE } from "@/lib/mannequin/outline";
import { inlineImages, loadSvg } from "@/lib/share/shareCard";
import { diagDesign, diagListening, diagStage } from "@/lib/diag/note";
import { designPayload } from "@/lib/share/designLink";
import {
  agree,
  AGREE_SCALE,
  HEAVY,
  blockDiff,
  bodyCovered,
  cellMaxima,
  glowOnFigure,
  MARKER_CELL,
  MARKER_GAP,
  MARKER_SOLID,
  markerCells,
  missingMarkers,
  pictureGeometry,
  planPieces,
  SHARP_TIMES,
  stripHeight,
  type Box,
  type FrameBox,
  type Piece,
} from "@/lib/visualizer/stagePicture";
import { composeMoves, cssTransform, STILL, transformBetween, WHOLE_VIEW, type PictureMove, type Shown, type StageView } from "@/lib/visualizer/stageView";
import { wholeFigure } from "./wholeFigure";
import { figureWork, fingerDown, quietFor, sharpFirst, sinceInput, softBusy } from "./quiet";
import { picturesBusy } from "./lookPictures";

/*
  The phone's figure, shown only as finished pictures (2027-01-01) — see
  `lib/visualizer/stagePicture.ts` for why, and for the sums.

  The soft picture: the whole figure at the screen's own pixels, drawn
  after each change to the design, the theme or the stage — in pieces from
  the top, once no finger is on the screen and the tapped option painted,
  yielding between them, so a touch waits for a piece or two — and shown
  once it passes three checks: every picture inside it drew (its marker,
  against what that picture shows alone), the body is covered, and a second
  drawing of it, from a fresh image at half the size, agrees with it block
  by block. Until then the last good one stays; a failed try is said to the
  diagnostic mode with why, and drawn again — never given up while the
  design is the one asked for (round 4: four looks' pictures failed every
  try, and after twelve the tap had done nothing). Zoomed in, the GPU
  enlarges it at once, soft.

  The stage it is drawn for is the stage with no sheet open: a sheet that
  opens and closes moves and scales the same picture (round 4, the user's
  yes) — drawn again for each, the sharp picture started over each time.

  The sharp picture: the same at two times those pixels, drawn only once
  zoomed in, after a second with no finger on the screen (longer with a
  sheet open, where taps come often), in pieces from the top with a pause
  between them — a touch holds it, never starts it over — each checked
  against the soft picture; shown only whole. Zoomed in with no sheet open
  it goes before the phone's other pictures; with one open, after. A drag
  or a zoom after that moves it without drawing anything. Let go the moment
  the design changes; never two. Failed twice, or no memory for it: the
  soft one, which is fine.

  Nothing live is ever on screen: the drawing itself is kept hidden, only
  to answer taps.
*/

type Cloths = Record<string, Partial<Record<FabricRegionId, Fabric>>>;

/** What a picture of the stage is of, and at what size. */
export interface StageSpec {
  outfit: Outfit;
  fabrics: Cloths;
  /** The stage's ink — its seams' `currentColor`, the theme's. */
  ink: string;
  /** The stage as laid out: the viewport its frame is fitted to, and its box to the fraction of a pixel. */
  viewport: Viewport;
  box: Box;
  /** Device pixels a CSS pixel, for the soft picture: the screen's, 2 at most. */
  px: number;
}

const sameViewport = (a: Viewport, b: Viewport) => a.width === b.width && a.height === b.height && (a.inset ?? []).join() === (b.inset ?? []).join();
/** The same figure: design, cloths and theme. */
export const sameFigure = (a: StageSpec, b: StageSpec) => a.outfit === b.outfit && a.fabrics === b.fabrics && a.ink === b.ink;
/** The same figure on the same stage at the same pixels: the same picture. */
export const sameSpec = (a: StageSpec, b: StageSpec) =>
  sameFigure(a, b) && sameViewport(a.viewport, b.viewport) && a.box.width === b.box.width && a.box.height === b.box.height && a.px === b.px;

/** The sharp picture's pieces, in its pixels: a multiple of 2 and 3, so each comes down to whole soft pixels. */
const PIECE = 240;
/** The pause between two pieces, so a touch that came in meanwhile is heard before the next. */
const PIECE_PAUSE_MS = 40;
/** No finger on the screen this long before the sharp picture is drawn, or its next piece. */
export const SHARP_QUIET_MS = 1000;
/** …and this long with a sheet open, where the taps on its options come often. */
export const SHARP_QUIET_EDITING_MS = 2500;
/** A piece against the soft picture: a block of 8 soft pixels off by more than this many levels is not the same picture. */
const PIECE_LIMIT = 40;
/** Tries of the soft picture drawn a frame or two apart; after them, each waits longer — never given up while its design is wanted. */
const SOFT_QUICK = 4;
/** …the longest wait between two tries, in ms. */
const SOFT_WAIT_MOST = 8000;

const NS = "http://www.w3.org/2000/svg";
const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const frame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

/** A canvas no longer shown: its pixels let go now, not when the page next tidies up — Safari counts every canvas's until then. */
export function letGo(canvas: HTMLCanvasElement) {
  canvas.width = 0;
  canvas.height = 0;
  canvas.remove();
}

interface Turn {
  dropped: boolean;
}

/** No finger on the screen, the page shown — then a frame and a task, so what the last tap set off is painted first. */
async function calm(turn: Turn) {
  for (;;) {
    if (turn.dropped) return;
    if (!fingerDown() && document.visibilityState === "visible") {
      await frame();
      await pause(0);
      if (turn.dropped || (!fingerDown() && document.visibilityState === "visible")) return;
    } else await pause(50);
  }
}

/** The page's time a run of pieces may take before it yields to a touch that came meanwhile, in ms. */
const SLICE_MS = 50;

/**
 * Between two pieces: on at once while the run since the last yield is
 * short — empty pieces take a couple of ms, and a frame each added up to
 * half a second before a glow showed — else a calm moment first.
 */
async function between(turn: Turn, slice: { t: number }) {
  if (performance.now() - slice.t < SLICE_MS) return;
  await calm(turn);
  slice.t = performance.now();
}

/**
 * A quiet moment for the sharp picture: no finger for `ms()`, the figure's
 * own picture not being drawn, nor the phone's other pictures when they go
 * first (`yieldTo`: a sheet open) — then a frame and a task.
 */
async function quietSharp(turn: Turn, ms: () => number, yieldTo: () => boolean) {
  const free = (wait: number) => quietFor(wait) && !softBusy() && !(yieldTo() && picturesBusy());
  for (;;) {
    if (turn.dropped) return;
    const wait = ms();
    if (free(wait)) {
      await frame();
      await pause(0);
      if (turn.dropped || free(wait)) return;
    } else await pause(Math.max(40, Math.min(250, wait - sinceInput())));
  }
}

/** A picture's document, loaded as an image: the drawing at its size, the markers in the strip under it. */
interface Doc {
  img: HTMLImageElement;
  /** Its text, to load again as a new image when the pictures inside it were not ready. */
  xml: string;
  width: number;
  height: number;
  /** Pixels a canvas unit, and where the picture's viewBox begins. */
  s: number;
  x0: number;
  y0: number;
  strip: number;
  cells: { x: number; y: number }[];
  /** The picture each marker is of, cell for cell. */
  hrefs: string[];
  /** Drawn whole at every piece (`HEAVY`): its pieces are rows. */
  heavy: boolean;
  /** The page's time: drawing the figure, then reading the document — and its size. */
  renderMs: number;
  loadMs: number;
  kb: number;
}

const num = (v: string | null) => (v !== null && /^-?[\d.]+(e-?\d+)?$/i.test(v.trim()) ? Number(v) : NaN);

/**
 * The document of a picture: `svg` (a copy, never on the page) drawn in
 * `frame`, fitted into `css` CSS pixels at `px` device pixels each — with a
 * marker for each picture inside it (see `missingMarkers`): a `<use>` of an
 * `<image>` already in it, so its data is not carried twice, or a copy of
 * a filter's. Its pictures carried inside it, as an image must have them.
 */
async function docOf(svg: SVGSVGElement, frameBox: FrameBox, css: Box, px: number, ink: string, renderMs: number): Promise<Doc | null> {
  svg.setAttribute("xmlns", NS);
  svg.removeAttribute("class");
  svg.style.color = ink;
  await inlineImages(svg);
  const marks: { href: string; el: Element | null }[] = [];
  const seen = new Set<string>();
  let ids = 0;
  for (const el of svg.querySelectorAll("image, feImage")) {
    const href = el.getAttribute("href") ?? el.getAttribute("xlink:href");
    if (!href || href.startsWith("#") || seen.has(href)) continue;
    seen.add(href);
    const drawable = el.tagName.toLowerCase() === "image" && ["x", "y", "width", "height"].every((a) => Number.isFinite(num(el.getAttribute(a)))) && num(el.getAttribute("width")) > 0 && num(el.getAttribute("height")) > 0;
    if (drawable && !el.id) el.id = `mark-${ids++}`;
    marks.push({ href, el: drawable ? el : null });
  }
  const plain = pictureGeometry(frameBox, css, px);
  const strip = stripHeight(marks.length, plain.width);
  const g = pictureGeometry(frameBox, css, px, strip);
  svg.setAttribute("viewBox", g.viewBox.join(" "));
  svg.setAttribute("width", String(g.width));
  svg.setAttribute("height", String(g.height + strip));
  svg.removeAttribute("preserveAspectRatio");
  const cells = markerCells(marks.length, g.width);
  const group = document.createElementNS(NS, "g");
  marks.forEach((m, i) => {
    const [x, y, size] = [g.viewBox[0] + cells[i].x / g.s, g.stripY + cells[i].y / g.s, MARKER_CELL / g.s];
    if (m.el) {
      const [ix, iy, iw, ih] = ["x", "y", "width", "height"].map((a) => num(m.el!.getAttribute(a)));
      const use = document.createElementNS(NS, "use");
      use.setAttribute("href", `#${m.el.id}`);
      use.setAttribute("transform", `translate(${x} ${y}) scale(${size / iw} ${size / ih}) translate(${-ix} ${-iy})`);
      group.appendChild(use);
    } else {
      const img = document.createElementNS(NS, "image");
      img.setAttribute("href", m.href);
      for (const [a, v] of [["x", x], ["y", y], ["width", size], ["height", size]] as const) img.setAttribute(a, String(v));
      img.setAttribute("preserveAspectRatio", "none");
      group.appendChild(img);
    }
  });
  svg.appendChild(group);
  const xml = new XMLSerializer().serializeToString(svg);
  const t = performance.now();
  const img = await loadSvg(xml).catch(() => null);
  if (!img) return null;
  return { img, xml, width: g.width, height: g.height, s: g.s, x0: g.viewBox[0], y0: g.viewBox[1], strip, cells, hrefs: marks.map((m) => m.href), heavy: HEAVY.test(xml), renderMs, loadMs: performance.now() - t, kb: Math.round(xml.length / 1024) };
}

/**
 * The same document loaded again as a new image: Safari can draw an SVG
 * before the pictures inside it are decoded, and drawing the same image
 * again need not bring them — a fresh decode of the same text, its
 * pictures already read once, is the surer way; the markers say whether
 * it worked.
 */
async function reloaded(doc: Doc): Promise<Doc | null> {
  const t = performance.now();
  const img = await loadSvg(doc.xml).catch(() => null);
  return img && { ...doc, img, loadMs: performance.now() - t };
}

/** The stage's box as a picture at `px` has it: its CSS size to its pixels' rounding. */
export const cssOf = (spec: StageSpec): Box => ({ width: Math.max(1, Math.round(spec.box.width * spec.px)) / spec.px, height: Math.max(1, Math.round(spec.box.height * spec.px)) / spec.px });

/** The whole figure's document at `times` the soft picture's pixels, the cloth decided for the stage shown that much bigger. */
function figureDoc(spec: StageSpec, times: number): Promise<Doc | null> {
  const t0 = performance.now();
  const css = cssOf(spec);
  const svg = wholeFigure(spec.outfit, spec.fabrics, css.width, css.height, undefined, { viewport: spec.viewport, shownWidth: spec.box.width * times });
  if (!svg) return Promise.resolve(null);
  return docOf(svg, frameFor(1, undefined, [0, 0], spec.viewport), css, spec.px * times, spec.ink, performance.now() - t0);
}

let stripCanvas: HTMLCanvasElement | null = null;
/** The markers, drawn from the same image in the same task as the picture, read back: the most opacity in each cell. */
function readStrip(doc: Doc): number[] {
  if (!doc.cells.length) return [];
  const w = Math.min(doc.width, Math.max(...doc.cells.map((c) => c.x)) + MARKER_CELL + MARKER_GAP);
  const h = doc.strip;
  const c = (stripCanvas ??= document.createElement("canvas"));
  if (c.width !== w || c.height !== h) Object.assign(c, { width: w, height: h });
  const ctx = c.getContext("2d", { willReadFrequently: true });
  if (!ctx) return doc.cells.map(() => 0);
  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(doc.img, 0, doc.height, w, h, 0, 0, w, h);
  return cellMaxima(ctx.getImageData(0, 0, w, h).data, w, doc.cells);
}

/* what each picture inside a drawing shows drawn alone at a marker's size: its most opacity — see `missingMarkers` */
const alone = new Map<string, Promise<number>>();
function aloneOf(href: string): Promise<number> {
  let known = alone.get(href);
  if (!known) {
    known = (async () => {
      const c = document.createElement("canvas");
      try {
        const img = new Image();
        img.src = href;
        await img.decode();
        Object.assign(c, { width: MARKER_CELL, height: MARKER_CELL });
        const ctx = c.getContext("2d", { willReadFrequently: true });
        if (!ctx) return 1;
        ctx.drawImage(img, 0, 0, MARKER_CELL, MARKER_CELL);
        const d = ctx.getImageData(0, 0, MARKER_CELL, MARKER_CELL).data;
        let most = 0;
        for (let i = 3; i < d.length; i += 4) if (d[i] > most) most = d[i];
        return most;
      } catch {
        /* not to be read alone: anything at all in its cell is it drawn */
        return 1;
      } finally {
        letGo(c);
      }
    })();
    alone.set(href, known);
    /* a few dozen: the cloths of a session, the body, the folds */
    if (alone.size > 64) alone.delete(alone.keys().next().value as string);
  }
  return known;
}

/**
 * The markers that did not draw, of a strip read back (`maxima`): a solid one
 * drew, and one that is not is measured against its picture drawn alone.
 */
async function missingIn(doc: Doc, maxima: number[]): Promise<number[]> {
  if (maxima.every((m) => m >= MARKER_SOLID)) return [];
  const own = await Promise.all(maxima.map((m, i) => (m >= MARKER_SOLID ? undefined : aloneOf(doc.hrefs[i]))));
  return missingMarkers(maxima, own.map((v, i) => (maxima[i] >= MARKER_SOLID ? 0 : v)));
}

/* points well inside each body's outline, in canvas units: where the picture must be solid */
const inside = new Map<BodyType, [number, number][]>();
function insidePoints(body: BodyType): [number, number][] {
  const have = inside.get(body);
  if (have) return have;
  const ctx = document.createElement("canvas").getContext("2d");
  const path = new Path2D(OUTLINE[body]);
  const [vx, vy, vw, vh] = BODY_CANVAS.viewBox.split(" ").map(Number);
  const pts: [number, number][] = [];
  const r = 6;
  if (ctx)
    for (let y = vy + 4; y < vy + vh; y += 12)
      for (let x = vx + 4; x < vx + vw; x += 12)
        if ([[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].every(([dx, dy]) => ctx.isPointInPath(path, x + dx, y + dy, "evenodd"))) pts.push([x, y]);
  inside.set(body, pts);
  return pts;
}

/** A picture drawn for the stage, in its canvas: of what, how many pixels, and at what CSS size it lies over the stage. */
interface Drawn {
  spec: StageSpec;
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  css: Box;
  times: number;
}
/** The soft picture, its pixels read back: what the sharp one's pieces and a glow are checked against. */
interface Soft extends Drawn {
  data: Uint8ClampedArray;
}

const size = (d: { width: number; height: number }) => `${d.width}×${d.height}`;

/** The second drawing a soft picture is checked against: its pixels, at half the size. */
interface Second {
  width: number;
  height: number;
  data: Uint8ClampedArray;
  ms: number;
}

/** A document's text declared at another size — its viewBox as it was, so the same drawing fills it. */
function resized(xml: string, width: number, height: number): string {
  const end = xml.indexOf(">");
  if (end < 0) return xml;
  const head = xml
    .slice(0, end)
    .replace(/\swidth="[^"]*"/, ` width="${width}"`)
    .replace(/\sheight="[^"]*"/, ` height="${height}"`);
  return head + xml.slice(end);
}

/**
 * The second drawing of `doc` (see `AGREE_SCALE`): its text loaded afresh as
 * its own image, declared at half the size, drawn in pieces as the picture
 * is — never the same image, whose cloth's pieces Safari keeps as first drawn.
 */
async function drawSecond(doc: Doc, turn: Turn): Promise<Second | null> {
  const [w, h] = [Math.max(1, Math.round(doc.width * AGREE_SCALE)), Math.max(1, Math.round(doc.height * AGREE_SCALE))];
  const img = await loadSvg(resized(doc.xml, w, Math.max(h, Math.round((doc.height + doc.strip) * AGREE_SCALE)))).catch(() => null);
  if (!img || turn.dropped) return null;
  const canvas = document.createElement("canvas");
  Object.assign(canvas, { width: w, height: h });
  try {
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx || canvas.width !== w) return null;
    let took = 0;
    const slice = { t: performance.now() };
    for (const p of planPieces(w, h, PIECE, undefined, doc.heavy ? w : PIECE)) {
      await between(turn, slice);
      if (turn.dropped) return null;
      const t = performance.now();
      ctx.drawImage(img, p.x, p.y, p.w, p.h, p.x, p.y, p.w, p.h);
      ctx.getImageData(p.x, p.y, 1, 1);
      took += performance.now() - t;
    }
    const t = performance.now();
    const data = ctx.getImageData(0, 0, w, h).data;
    return { width: w, height: h, data, ms: took + (performance.now() - t) };
  } finally {
    letGo(canvas);
  }
}

let shrinkCanvas: HTMLCanvasElement | null = null;
/** The picture brought down to the second drawing's size, as the GPU would: smoothed. */
function shrunk(canvas: HTMLCanvasElement, to: { width: number; height: number }): Uint8ClampedArray | null {
  const c = (shrinkCanvas ??= document.createElement("canvas"));
  if (c.width !== to.width || c.height !== to.height) Object.assign(c, { width: to.width, height: to.height });
  const ctx = c.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.clearRect(0, 0, to.width, to.height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(canvas, 0, 0, to.width, to.height);
  return ctx.getImageData(0, 0, to.width, to.height).data;
}

/** What the soft picture's tries are said as, try by try, for its design's line in the diagnostic mode. */
type TryLog = (ok: boolean, why?: string) => void;

/** A drawn try of the soft picture: its canvas, its pixels, and the document it came from. */
interface Drawn1 {
  canvas: HTMLCanvasElement;
  data: Uint8ClampedArray;
  doc: Doc;
}

/**
 * Draw the soft picture of `spec` — in pieces from the top, yielding to a
 * touch between them (`between`), so it waits for a piece or two at most
 * — and check it: each piece's markers drawn (against their own pictures,
 * see `missingMarkers`), the body covered, and a second drawing from a fresh
 * image at half the size agreeing with it. Its pictures not ready, the same
 * document is loaded again as a new image and drawn again, then drawn anew
 * (a cloth's picture may not have come), and so on; the body not covered,
 * drawn anew. The second drawing not agreeing: drawn again itself — it may
 * be the one not whole — then the picture from a fresh image; two full
 * drawings the same to the byte are taken as whole, the second drawing's
 * size the one to blame (the lab: two good full drawings never differed by
 * one byte). Never given up while `turn` stands: a try or two a frame
 * apart, then longer waits. Null only when a newer one was asked for.
 */
function drawSoft(spec: StageSpec, turn: Turn, said: TryLog): Promise<Soft | null> {
  return figureWork(
    (async () => {
      let doc: Doc | null = null;
      let again: "reload" | "render" = "render";
      /* the second drawing in hand, and the last try that was whole but for it */
      let second: Second | null = null;
      let held: Drawn1 | null = null;
      const drop = (d: Drawn1 | null) => d && letGo(d.canvas);
      for (let attempt = 1; ; attempt++) {
        if (attempt > SOFT_QUICK) {
          /* a while between tries now: 2 s, 4 s, then 8 s at most — the last good picture on screen meanwhile */
          const wait = Math.min(SOFT_WAIT_MOST, 2000 * 2 ** (attempt - SOFT_QUICK - 1));
          const until = performance.now() + wait;
          while (!turn.dropped && performance.now() < until) await pause(Math.min(250, until - performance.now()));
        }
        await calm(turn);
        if (turn.dropped) break;
        let renderMs = 0;
        if (doc && again === "reload") doc = await reloaded(doc);
        else {
          doc = await figureDoc(spec, 1);
          renderMs = doc?.renderMs ?? 0;
        }
        if (turn.dropped) break;
        if (!doc) {
          diagStage({ kind: "soft", size: "", ms: 0, ok: false, why: "could not be drawn", attempt });
          said(false, "could not be drawn");
          again = "render";
          continue;
        }
        const canvas = document.createElement("canvas");
        Object.assign(canvas, { width: doc.width, height: doc.height });
        const ctx = canvas.getContext("2d");
        if (!ctx || canvas.width !== doc.width) {
          letGo(canvas);
          diagStage({ kind: "soft", size: size(doc), ms: 0, ok: false, why: "no canvas — out of memory", attempt });
          said(false, "no canvas — out of memory");
          continue;
        }
        const took: number[] = [];
        let missing: number[] = [];
        const slice = { t: performance.now() };
        for (const p of planPieces(doc.width, doc.height, PIECE, undefined, doc.heavy ? doc.width : PIECE)) {
          await between(turn, slice);
          if (turn.dropped) break;
          /* timed with its reads: Safari puts off a canvas's drawing until something reads it */
          const t = performance.now();
          ctx.drawImage(doc.img, p.x, p.y, p.w, p.h, p.x, p.y, p.w, p.h);
          const maxima = readStrip(doc);
          ctx.getImageData(p.x, p.y, 1, 1);
          took.push(performance.now() - t);
          missing = await missingIn(doc, maxima);
          if (missing.length) break;
        }
        if (turn.dropped) {
          letGo(canvas);
          break;
        }
        const t = performance.now();
        /* the body's cover read only once every piece came out with its pictures */
        const data = missing.length ? null : ctx.getImageData(0, 0, doc.width, doc.height).data;
        const d = doc;
        const covered =
          !!data &&
          bodyCovered(
            insidePoints(spec.outfit.bodyType).map(([ux, uy]) => {
              const [x, y] = [Math.round((ux - d.x0) * d.s), Math.round((uy - d.y0) * d.s)];
              return x >= 0 && y >= 0 && x < d.width && y < d.height ? data[(y * d.width + x) * 4 + 3] : 0;
            })
          );
        const drawMs = took.reduce((a, b) => a + b, 0) + performance.now() - t;
        const stats = { size: size(doc), ms: renderMs + drawMs, draw: drawMs, attempt, kb: doc.kb, pieces: pieceStats(took) };
        if (!data || !covered) {
          letGo(canvas);
          const why = missing.length ? `${missing.length} of ${doc.cells.length} pictures in it not ready` : "the body not covered";
          diagStage({ kind: "soft", ...stats, ok: false, why });
          said(false, why);
          again = missing.length && attempt % 4 !== 2 ? "reload" : "render";
          await frame();
          await frame();
          continue;
        }
        const drawn: Drawn1 = { canvas, data, doc };
        /* the second drawing: one in hand from this document is kept, a new one drawn otherwise */
        if (!second) second = await drawSecond(doc, turn);
        if (turn.dropped) {
          letGo(canvas);
          break;
        }
        const small = second && shrunk(canvas, second);
        const same = second && small ? agree(small, second.data, second.width, second.height) : null;
        if (same?.ok) {
          diagStage({ kind: "soft", ...stats, ok: true, second: { ms: Math.round(second!.ms), worst: same.worst } });
          drop(held);
          return { spec, canvas, data, width: doc.width, height: doc.height, css: cssOf(spec), times: 1 };
        }
        /* not the same: the second drawn again, fresh — it may be the one not whole */
        const fresh = await drawSecond(doc, turn);
        if (turn.dropped) {
          letGo(canvas);
          break;
        }
        const small2 = fresh && shrunk(canvas, fresh);
        const same2 = fresh && small2 ? agree(small2, fresh.data, fresh.width, fresh.height) : null;
        if (same2?.ok) {
          diagStage({ kind: "soft", ...stats, ok: true, second: { ms: Math.round(fresh!.ms), worst: same2.worst, redrawn: true } });
          drop(held);
          return { spec, canvas, data, width: doc.width, height: doc.height, css: cssOf(spec), times: 1 };
        }
        /* two full drawings from fresh images the same to the byte: whole — the half size the one that differs */
        if (held && held.data.length === data.length && held.data.every((v, i) => v === data[i])) {
          diagStage({ kind: "soft", ...stats, ok: true, second: { ms: Math.round(fresh?.ms ?? 0), worst: same2?.worst ?? same?.worst ?? -1, twice: true } });
          drop(held);
          return { spec, canvas, data, width: doc.width, height: doc.height, css: cssOf(spec), times: 1 };
        }
        const off = same2 ?? same;
        const why = off ? `a second drawing of it differs: ${off.off} of ${off.blocks} blocks, worst ${Math.round(off.worst)} levels` : "its second drawing could not be drawn";
        diagStage({ kind: "soft", ...stats, ok: false, why });
        said(false, why);
        /* this one kept to compare the next full drawing with, the fresh second for the next try */
        drop(held);
        held = drawn;
        second = fresh;
        again = "reload";
        await frame();
        await frame();
      }
      drop(held);
      return null;
    })()
  );
}

let checkCanvas: HTMLCanvasElement | null = null;
/** A piece of the sharp picture, brought down to the soft one's pixels, against the soft one there. */
function againstSoft(sharp: HTMLCanvasElement, p: Piece, soft: Soft, times: number) {
  const [w, h] = [p.w / times, p.h / times];
  const c = (checkCanvas ??= document.createElement("canvas"));
  if (c.width < w || c.height < h) Object.assign(c, { width: Math.max(c.width, w), height: Math.max(c.height, h) });
  const ctx = c.getContext("2d", { willReadFrequently: true });
  if (!ctx) return { blocks: 0, off: 1, worst: 255 };
  ctx.clearRect(0, 0, w, h);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(sharp, p.x, p.y, p.w, p.h, 0, 0, w, h);
  const a = ctx.getImageData(0, 0, w, h).data;
  const b = new Uint8ClampedArray(w * h * 4);
  const [x0, y0] = [p.x / times, p.y / times];
  for (let y = 0; y < h; y++) b.set(soft.data.subarray(((y0 + y) * soft.width + x0) * 4, ((y0 + y) * soft.width + x0 + w) * 4), y * w * 4);
  return blockDiff(a, b, w, h, 8, PIECE_LIMIT);
}

/** Whether a piece has nothing of the figure in it: the soft picture empty there, a pixel round it included. */
function softEmpty(soft: Soft, p: Piece, times: number): boolean {
  const [x0, y0] = [Math.max(0, Math.floor(p.x / times) - 1), Math.max(0, Math.floor(p.y / times) - 1)];
  const [x1, y1] = [Math.min(soft.width, Math.ceil((p.x + p.w) / times) + 1), Math.min(soft.height, Math.ceil((p.y + p.h) / times) + 1)];
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (soft.data[(y * soft.width + x) * 4 + 3] > 3) return false;
  return true;
}

type SharpResult = { pic: Drawn } | { fail: "memory" | "check" } | null;

/**
 * Draw the sharp picture of the soft one's figure at `times` its pixels:
 * in pieces from the top, each in a quiet moment (`quietMs`, `yieldTo`)
 * with a pause before it, each checked against the soft picture — a piece
 * not whole drawn once more, then the picture given up. Null when a newer
 * figure was asked for.
 */
async function drawSharp(soft: Soft, times: number, turn: Turn, quietMs: () => number, yieldTo: () => boolean): Promise<SharpResult> {
  await quietSharp(turn, quietMs, yieldTo);
  if (turn.dropped) return null;
  const t0 = performance.now();
  const first = await figureWork(figureDoc(soft.spec, times));
  if (turn.dropped) return null;
  if (!first || first.width !== soft.width * times || first.height !== soft.height * times) {
    diagStage({ kind: "sharp", size: first ? size(first) : "", times, ms: 0, ok: false, why: "could not be drawn" });
    return { fail: "check" };
  }
  let doc: Doc = first;
  const canvas = document.createElement("canvas");
  Object.assign(canvas, { width: doc.width, height: doc.height });
  const ctx = canvas.getContext("2d");
  if (!ctx || canvas.width !== doc.width) {
    letGo(canvas);
    diagStage({ kind: "sharp", size: size(doc), times, ms: 0, ok: false, why: "no canvas — out of memory" });
    return { fail: "memory" };
  }
  const pieces = planPieces(doc.width, doc.height, PIECE, (p) => softEmpty(soft, p, times), doc.heavy ? doc.width : PIECE);
  const took: number[] = [];
  let waited = 0;
  for (const p of pieces) {
    const w0 = performance.now();
    await pause(PIECE_PAUSE_MS);
    await quietSharp(turn, quietMs, yieldTo);
    waited += performance.now() - w0;
    if (turn.dropped) {
      letGo(canvas);
      return null;
    }
    for (let attempt = 1; ; attempt++) {
      ctx.clearRect(p.x, p.y, p.w, p.h);
      /* a piece's time with its checks: Safari draws it only once they read it — the time it holds the page */
      const t = performance.now();
      ctx.drawImage(doc.img, p.x, p.y, p.w, p.h, p.x, p.y, p.w, p.h);
      const maxima = readStrip(doc);
      const d = againstSoft(canvas, p, soft, times);
      took.push(performance.now() - t);
      const missing = await missingIn(doc, maxima);
      if (missing.length === 0 && d.off === 0) break;
      /* its pictures not ready: the same document as a new image for this piece and the rest */
      const fresh: Doc | null = attempt < 2 && missing.length ? await reloaded(doc) : doc;
      if (turn.dropped) {
        letGo(canvas);
        return null;
      }
      if (attempt >= 2 || !fresh) {
        letGo(canvas);
        diagStage({
          kind: "sharp",
          size: size(doc),
          times,
          ms: doc.renderMs + took.reduce((a, b) => a + b, 0),
          ok: false,
          why: missing.length ? `${missing.length} pictures in it not ready` : `a piece off the soft picture by ${Math.round(d.worst)} levels`,
          pieces: pieceStats(took),
        });
        return { fail: "check" };
      }
      doc = fresh;
      await frame();
      await frame();
    }
  }
  diagStage({
    kind: "sharp",
    size: size(doc),
    times,
    ms: doc.renderMs + took.reduce((a, b) => a + b, 0),
    ok: true,
    pieces: pieceStats(took),
    after: Math.round(performance.now() - t0 - waited),
    kb: doc.kb,
  });
  return { pic: { spec: soft.spec, canvas, width: doc.width, height: doc.height, css: soft.css, times } };
}

function pieceStats(took: number[]) {
  const sorted = [...took].sort((a, b) => a - b);
  return { n: took.length, longest: Math.round(sorted[sorted.length - 1] ?? 0), typical: Math.round(sorted[Math.floor(sorted.length / 2)] ?? 0), total: Math.round(took.reduce((a, b) => a + b, 0)) };
}

const REF = /url\(\s*['"]?#([^)'"\s]+)['"]?\s*\)/g;
/** The ids an element and everything in it point at: `url(#…)` in any attribute, `href="#…"`. */
function refsOf(el: Element): string[] {
  const out: string[] = [];
  for (const node of [el, ...el.querySelectorAll("*")])
    for (const a of node.attributes) {
      if (a.name === "href" || a.name === "xlink:href") {
        if (a.value.startsWith("#")) out.push(a.value.slice(1));
      } else for (const m of a.value.matchAll(REF)) out.push(m[1]);
    }
  return out;
}

/**
 * The glow's own document: `art` (TapGlow's drawing, a copy) with every
 * mask, clip and shape it borrows from the stage's drawing (`live`) copied
 * in — its white drawn through the same silhouettes. Null when one of them
 * is missing: drawn without it, the glow would be a white square.
 */
function glowSvg(art: SVGSVGElement, live: SVGSVGElement): SVGSVGElement | null {
  const defined = new Set([...art.querySelectorAll("[id]")].map((e) => e.id));
  const defs = document.createElementNS(NS, "defs");
  const queue = refsOf(art).filter((id) => !defined.has(id));
  while (queue.length) {
    const id = queue.shift()!;
    if (defined.has(id)) continue;
    const src = live.querySelector(`[id="${id.replace(/"/g, '\\"')}"]`);
    if (!src) return null;
    const copy = src.cloneNode(true) as Element;
    defs.appendChild(copy);
    for (const e of [copy, ...copy.querySelectorAll("[id]")]) if (e.id) defined.add(e.id);
    queue.push(...refsOf(copy).filter((r) => !defined.has(r)));
  }
  art.insertBefore(defs, art.firstChild);
  art.removeAttribute("style");
  return art;
}

/** A glow's picture, ready: its canvas, and where it lies in the box that moves the figure (CSS pixels). */
export interface GlowPicture {
  canvas: HTMLCanvasElement;
  at: { left: number; top: number; width: number; height: number };
}

/** The stage's pictures shown on the phone, and everything that decides them — one for each opening of the visualizer. */
export class PhonePictures {
  private host: HTMLElement | null = null;
  private mover: HTMLElement | null = null;
  private soft: Soft | null = null;
  private sharp: Drawn | null = null;
  private sharpShown = false;
  private want: StageSpec | null = null;
  private wantAt = 0;
  private softTurn: Turn | null = null;
  private sharpTurn: Turn | null = null;
  private sharpFails = 0;
  private lowMemory = false;
  private editing = false;
  private at: { view: StageView; viewport: Viewport } | null = null;
  private gesture: { from: Shown; move: PictureMove } | null = null;
  private listeners = new Set<() => void>();
  private shownSpec: StageSpec | null = null;
  /** The design asked for last, for its line in the diagnostic mode: which, when, and its tries so far. */
  private design: { n: number; at: number; what: string; tries: number; why?: string; shown: boolean } | null = null;
  private designs = 0;
  private disposed = false;

  /** What is on screen: the figure the soft picture is of, for `useSyncExternalStore`. */
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };
  shown = () => this.shownSpec;

  /** Where the pictures go: `host`, in `mover` — the box the GPU moves and scales. */
  attach(host: HTMLElement | null, mover: HTMLElement | null) {
    if (mover !== this.mover) this.set.clear();
    this.host = host;
    this.mover = mover;
    if (host && this.soft && this.soft.canvas.parentNode !== host) host.appendChild(this.soft.canvas);
    this.place();
  }

  /** The figure to show, as the stage lays it out now. */
  wantFigure(spec: StageSpec) {
    if (this.disposed) return;
    if (this.want && sameSpec(this.want, spec)) {
      /* the same figure on the same stage, asked for again — a sheet opened and closed: kept as asked now */
      this.want = spec;
      this.adopt(spec);
      return;
    }
    if (!this.want || !sameFigure(this.want, spec)) {
      this.sharpFails = 0;
      this.newDesign(spec);
    }
    this.want = spec;
    this.wantAt = performance.now();
    /* the sharp picture is of another figure or stage now: let go at once — never two */
    this.dropSharp();
    if (this.soft && sameSpec(this.soft.spec, spec)) {
      if (this.softTurn) this.softTurn.dropped = true;
      this.softTurn = null;
      this.adopt(spec);
      this.maybeSharp();
      return;
    }
    this.drawSoftNow();
  }

  /**
   * The picture on screen is of `spec` in all but the objects it was asked
   * for in: it is said to be of this one now — what waits for the figure on
   * screen (`shown`) compares those objects.
   */
  private adopt(spec: StageSpec) {
    const soft = this.soft;
    if (!soft || !sameSpec(soft.spec, spec) || this.shownSpec === spec) return;
    soft.spec = spec;
    this.shownSpec = spec;
    for (const fn of this.listeners) fn();
  }

  /**
   * A new design asked for: its line in the diagnostic mode begun — the one
   * before it, never shown, said to be gone. The design as a link writes
   * it, worked out only with the mode on.
   */
  private newDesign(spec: StageSpec) {
    const was = this.design;
    if (was && !was.shown) diagDesign({ n: was.n, at: was.at, what: was.what, state: "gone", tries: was.tries, why: was.why });
    if (!diagListening()) {
      this.design = null;
      return;
    }
    let what = "";
    try {
      const first = Object.values(spec.fabrics).flatMap((r) => Object.values(r))[0];
      what = designPayload(spec.outfit, first?.id ?? "");
    } catch {
      what = "?";
    }
    this.design = { n: ++this.designs, at: performance.now(), what, tries: 0, shown: false };
    diagDesign({ n: this.design.n, at: this.design.at, what, state: "trying", tries: 0 });
  }

  /** A try of the soft picture for the design asked for, said in its line: failed, and why. */
  private tried = (ok: boolean, why?: string) => {
    const d = this.design;
    if (!d || d.shown) return;
    d.tries++;
    if (!ok && why) d.why = why;
    diagDesign({ n: d.n, at: d.at, what: d.what, state: "trying", tries: d.tries, why: d.why });
  };

  private drawSoftNow() {
    if (this.softTurn) this.softTurn.dropped = true;
    const spec = this.want;
    if (!spec) return;
    const turn: Turn = { dropped: false };
    this.softTurn = turn;
    /* never given up while it is the one asked for: a newer one drops this turn */
    void drawSoft(spec, turn, this.tried).then((pic) => {
      if (turn.dropped || this.softTurn !== turn || this.disposed) {
        if (pic) letGo(pic.canvas);
        return;
      }
      this.softTurn = null;
      if (pic) this.showSoft(pic);
    });
  }

  private showSoft(pic: Soft) {
    /* asked for again meanwhile in other objects, the same: said to be of the latest */
    if (this.want && sameSpec(this.want, pic.spec)) pic.spec = this.want;
    const old = this.soft;
    this.soft = pic;
    Object.assign(pic.canvas.style, { position: "absolute", left: "0", top: "0", width: `${pic.css.width}px`, height: `${pic.css.height}px` });
    pic.canvas.dataset.picture = "soft";
    /* the part of the figure it holds — its whole, on its own stage: for the app check to line it up with the drawing */
    pic.canvas.dataset.pictureFrame = frameFor(1, undefined, [0, 0], pic.spec.viewport).viewBox;
    /* over the old one, which goes two frames later: no frame without a whole picture */
    this.host?.appendChild(pic.canvas);
    if (old) {
      void frame()
        .then(frame)
        .then(() => letGo(old.canvas));
    }
    this.shownSpec = pic.spec;
    diagStage({ kind: "soft", size: size(pic), ms: 0, ok: true, shown: Math.round(performance.now() - this.wantAt) });
    const d = this.design;
    if (d && !d.shown && sameFigure(pic.spec, this.want ?? pic.spec)) {
      d.shown = true;
      d.tries++;
      diagDesign({ n: d.n, at: d.at, what: d.what, state: "shown", tries: d.tries, why: d.why, ms: Math.round(performance.now() - d.at) });
    }
    this.place();
    this.maybeSharp();
    for (const fn of this.listeners) fn();
  }

  /** The view the stage is at, the fingers off it. */
  rest(view: StageView, viewport: Viewport) {
    this.at = { view, viewport };
    this.gesture = null;
    this.place();
    this.maybeSharp();
    this.ahead();
  }

  /** The fingers moving the picture: `move` from where it was at `from`; null, let go. */
  move(from: Shown, move: PictureMove | null) {
    this.gesture = move ? { from, move } : null;
    this.place();
  }

  /** A sheet open, or not: the sharp picture waits longer for quiet while one is, and lets the sheet's pictures go first. */
  setEditing(on: boolean) {
    this.editing = on;
    this.ahead();
  }

  /** Zoomed in with no sheet open, the sharp picture is what is on screen: it goes before the phone's other pictures. */
  private leads = () => !this.editing && !this.disposed && !!this.at && this.at.view.zoom > 1.001;

  private ahead() {
    sharpFirst(!!this.sharpTurn && this.leads());
  }

  /** The transform from the soft picture's stage to the view shown now. */
  private moveNow(): PictureMove {
    if (!this.soft) return STILL;
    const pic: Shown = { view: WHOLE_VIEW, viewport: this.soft.spec.viewport };
    const g = this.gesture;
    if (g) return composeMoves(g.move, transformBetween(pic, g.from));
    return this.at ? transformBetween(pic, this.at) : STILL;
  }

  /** What was last set on the box that moves the pictures: set again only when it changes — each setting is a change to the page. */
  private set = new Map<string, string>();
  private put(m: HTMLElement, key: "width" | "height" | "transform" | "filter" | "frame", value: string) {
    if (this.set.get(key) === value && (key === "frame" ? m.dataset.frame !== undefined : true)) return;
    this.set.set(key, value);
    if (key === "frame") m.dataset.frame = value;
    else m.style[key] = value;
  }

  private place() {
    const m = this.mover;
    const soft = this.soft;
    if (!m || !soft) return;
    const t = this.moveNow();
    this.put(m, "width", `${soft.css.width}px`);
    this.put(m, "height", `${soft.css.height}px`);
    this.put(m, "transform", cssTransform(t));
    /* the figure's shadow, the same on screen at any zoom once still; while fingers move it, moved with it */
    if (!this.gesture) this.put(m, "filter", `drop-shadow(0 ${24 / t.k}px ${48 / t.k}px rgba(27,23,20,0.22))`);
    this.put(m, "frame", this.at ? frameFor(this.at.view.zoom, this.at.view.centre ?? undefined, [0, 0], this.at.viewport).viewBox : "");
    const zoomed = this.gesture ? this.sharpShown : !!this.at && this.at.view.zoom > 1.001;
    this.showSharp(zoomed && !!this.sharp);
  }

  private showSharp(on: boolean) {
    const sharp = this.sharp;
    const soft = this.soft;
    if (!soft) return;
    if (on && sharp) {
      if (this.sharpShown) return;
      this.sharpShown = true;
      Object.assign(sharp.canvas.style, { position: "absolute", left: "0", top: "0", width: `${sharp.css.width}px`, height: `${sharp.css.height}px`, visibility: "visible" });
      sharp.canvas.dataset.picture = "sharp";
      sharp.canvas.dataset.pictureFrame = frameFor(1, undefined, [0, 0], soft.spec.viewport).viewBox;
      if (sharp.canvas.parentNode !== this.host) this.host?.appendChild(sharp.canvas);
      /* the soft one hidden under it two frames later — still there, for the next design */
      const s = soft;
      void frame()
        .then(frame)
        .then(() => {
          if (this.sharpShown && this.soft === s) s.canvas.style.visibility = "hidden";
        });
    } else {
      soft.canvas.style.visibility = "visible";
      if (!this.sharpShown) return;
      this.sharpShown = false;
      if (sharp) sharp.canvas.style.visibility = "hidden";
    }
  }

  private dropSharp() {
    if (this.sharpTurn) this.sharpTurn.dropped = true;
    this.sharpTurn = null;
    this.ahead();
    if (this.soft) this.soft.canvas.style.visibility = "visible";
    this.sharpShown = false;
    if (this.sharp) letGo(this.sharp.canvas);
    this.sharp = null;
  }

  private maybeSharp() {
    const soft = this.soft;
    if (this.disposed || !soft || this.sharp || this.sharpTurn || this.lowMemory || this.sharpFails >= 2) return;
    if (!this.at || this.at.view.zoom <= 1.001) return;
    if (this.want && !sameSpec(this.want, soft.spec)) return;
    const turn: Turn = { dropped: false };
    this.sharpTurn = turn;
    this.ahead();
    void drawSharp(soft, SHARP_TIMES, turn, () => (this.editing ? SHARP_QUIET_EDITING_MS : SHARP_QUIET_MS), () => !this.leads()).then((r) => {
      if (this.sharpTurn === turn) this.sharpTurn = null;
      this.ahead();
      if (!r || turn.dropped || this.disposed || this.soft !== soft) {
        if (r && "pic" in r) letGo(r.pic.canvas);
        return;
      }
      if ("fail" in r) {
        if (r.fail === "memory") this.lowMemory = true;
        else this.sharpFails++;
        this.maybeSharp();
        return;
      }
      this.sharp = r.pic;
      r.pic.canvas.style.visibility = "hidden";
      this.place();
    });
  }

  /**
   * A glow's picture: `art` — TapGlow's drawing, a copy — drawn for the view
   * on screen at the screen's pixels, and checked: its pictures ready, and
   * lying on the figure. Drawn on the soft picture of the figure as laid out
   * now — waited for while it is being drawn (a sheet just closed), and
   * drawn again when a new one comes meanwhile: given up then, the glow
   * never came. Null when it could not be, the stage has none, or `alive`
   * says it is no longer wanted.
   */
  async glow(art: SVGSVGElement, live: SVGSVGElement, alive: () => boolean = () => true): Promise<GlowPicture | null> {
    for (let round = 1; round <= 3; round++) {
      const soft = await this.softNow(alive);
      const at = this.at;
      if (!soft || !at) return null;
      const pic = await this.glowOn(art.cloneNode(true) as SVGSVGElement, live, soft, at, alive);
      if (pic !== "again") return pic;
    }
    return null;
  }

  /** The soft picture once it is of the figure asked for, as laid out now: null if it does not come in `ms`, or `alive` says no longer. */
  private async softNow(alive: () => boolean, ms = 8000): Promise<Soft | null> {
    const t0 = performance.now();
    for (;;) {
      if (this.disposed || !alive()) return null;
      const soft = this.soft;
      if (soft && (!this.want || sameSpec(this.want, soft.spec))) return soft;
      if (performance.now() - t0 > ms) return null;
      await frame();
    }
  }

  /** The glow on `soft` at `at`: "again" when another soft picture came while it was drawn. */
  private async glowOn(art: SVGSVGElement, live: SVGSVGElement, soft: Soft, at: { view: StageView; viewport: Viewport }, alive: () => boolean): Promise<GlowPicture | null | "again"> {
    const t0 = performance.now();
    const svg = glowSvg(art, live);
    if (!svg) {
      diagStage({ kind: "glow", size: "", ms: 0, ok: false, why: "a shape it needs is missing" });
      return null;
    }
    const frameBox = frameFor(at.view.zoom, at.view.centre ?? undefined, [0, 0], at.viewport);
    /* the stage on screen: the soft picture's own — or, a sheet open, the smaller one it is moved into (round 4) */
    const css = sameViewport(at.viewport, soft.spec.viewport) ? soft.css : { width: at.viewport.width, height: at.viewport.height };
    let doc = await docOf(svg, frameBox, css, soft.spec.px, soft.spec.ink, performance.now() - t0);
    /* another soft picture came meanwhile: the glow to be drawn on it */
    const again = () => this.soft !== soft && !this.disposed && alive();
    if (!doc || this.soft !== soft) return doc && again() ? "again" : null;
    const canvas = document.createElement("canvas");
    Object.assign(canvas, { width: doc.width, height: doc.height });
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    const t = transformBetween({ view: WHOLE_VIEW, viewport: soft.spec.viewport }, at);
    const px = soft.spec.px;
    /* given up once the figure it lies on is no longer the one shown, or the glow no longer wanted */
    const gone = () => this.soft !== soft || this.disposed || !alive();
    const turn: Turn = {
      get dropped() {
        return gone();
      },
    };
    for (let attempt = 1; attempt <= 2; attempt++) {
      ctx.clearRect(0, 0, doc.width, doc.height);
      /* in pieces from the top, yielding between them — as the figure's pictures — timed with their reads */
      const took: number[] = [];
      let missing = 0;
      const slice = { t: performance.now() };
      for (const p of planPieces(doc.width, doc.height, PIECE)) {
        await between(turn, slice);
        if (turn.dropped) break;
        const t1 = performance.now();
        ctx.drawImage(doc.img, p.x, p.y, p.w, p.h, p.x, p.y, p.w, p.h);
        const maxima = readStrip(doc);
        ctx.getImageData(p.x, p.y, 1, 1);
        took.push(performance.now() - t1);
        missing = (await missingIn(doc, maxima)).length;
        if (missing) break;
      }
      if (turn.dropped) break;
      const t2 = performance.now();
      const g = ctx.getImageData(0, 0, doc.width, doc.height).data;
      const drawMs = took.reduce((a, b) => a + b, 0) + performance.now() - t2;
      const lit: number[] = [];
      const under: number[] = [];
      const alpha = (x: number, y: number) => (x >= 0 && y >= 0 && x < soft.width && y < soft.height ? soft.data[(y * soft.width + x) * 4 + 3] : 0);
      for (let y = 1; y < doc.height; y += 3)
        for (let x = 1; x < doc.width; x += 3) {
          const a = g[(y * doc.width + x) * 4 + 3];
          if (a < 64) continue;
          /* the glow's pixel → the stage → the soft picture's pixel, and the most of the figure within two of them */
          const [sx, sy] = [Math.round((x - t.tx * px) / t.k), Math.round((y - t.ty * px) / t.k)];
          lit.push(a);
          under.push(Math.max(alpha(sx, sy), alpha(sx - 2, sy), alpha(sx + 2, sy), alpha(sx, sy - 2), alpha(sx, sy + 2)));
        }
      const on = glowOnFigure(lit, under);
      const ok = missing === 0 && on.ok;
      diagStage({ kind: "glow", size: size(doc), ms: doc.renderMs + drawMs, ok, why: ok ? undefined : missing ? "pictures in it not ready" : `${on.off} of ${on.on} points off the figure`, attempt, pieces: pieceStats(took) });
      if (ok) {
        const at2 = { left: -t.tx / t.k, top: -t.ty / t.k, width: css.width / t.k, height: css.height / t.k };
        return { canvas, at: at2 };
      }
      if (!missing) break;
      /* its pictures not ready: the same document as a new image, drawn once more */
      await frame();
      const fresh = await reloaded(doc);
      if (!fresh || turn.dropped) break;
      doc = fresh;
    }
    letGo(canvas);
    return again() ? "again" : null;
  }

  dispose() {
    this.disposed = true;
    if (this.softTurn) this.softTurn.dropped = true;
    this.dropSharp();
    sharpFirst(false);
    if (this.soft) letGo(this.soft.canvas);
    this.soft = null;
    this.shownSpec = null;
    this.listeners.clear();
  }
}

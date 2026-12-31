import type { Fabric, FabricRegionId, Outfit } from "@/types";
import { BODY_CANVAS } from "@/lib/mannequin/bodies";
import { loadSvg, svgToXml } from "@/lib/share/shareCard";
import { diagFlat } from "@/lib/diag/note";
import { wholeFigure } from "./wholeFigure";
import { isQuiet } from "./quiet";

/*
  The whole dressed figure as one flat picture (2026-12-31) — what the
  phone's stage moves and scales while a finger drags it, zooms it out, or
  the app steps it to another part.

  The stage is drawn with every mask and filter cut to the view and a
  margin round it (`viewRegions.ts`), each layer at its own cut. Dragged,
  Safari showed past the edge of the picture drawn last: there the print
  stopped in a straight line, the skirt under it white, the legs through it.
  So while it moves, the stage shows this instead — the figure drawn whole,
  uncut, once, into a canvas the GPU moves and scales — and the sharp one is
  drawn out of sight and swapped in once it is.

  Drawn at the stage's own pixels at 1×: the same drawing the stage shows
  whole, softer only as far as a close-up enlarges it. One at a time, in a
  quiet moment ahead of the phone's other pictures — or at once, when a
  finger is already waiting for it.
*/

type Cloths = Record<string, Partial<Record<FabricRegionId, Fabric>>>;

/** What a flat picture is of, and how fine. */
export interface FlatSpec {
  outfit: Outfit;
  fabrics: Cloths;
  /** The stage's ink — its seams' `currentColor`, the theme's. */
  ink: string;
  /** CSS pixels a canvas unit: the stage's at 1×. */
  density: number;
  /** Device pixels a CSS pixel: the stage's own (2 at most). */
  scale: number;
}

export interface FlatFigure extends FlatSpec {
  canvas: HTMLCanvasElement;
  /** The canvas units the picture covers. */
  frame: { x: number; y: number; w: number; h: number };
  /** How long it held the page up, in ms: drawing the figure, then painting it. */
  ms: number;
}

const [, , VW, VH] = BODY_CANVAS.viewBox.split(" ").map(Number);

/** Whether a flat picture is of this figure, as the stage draws it now. */
export const flatOf = (f: FlatSpec | null | undefined, outfit: Outfit, fabrics: Cloths, ink: string) => !!f && f.outfit === outfit && f.fabrics === fabrics && f.ink === ink;

const sameSpec = (a: FlatSpec, b: FlatSpec) => flatOf(a, b.outfit, b.fabrics, b.ink) && a.density === b.density && a.scale === b.scale;

/** The one being drawn: what, how urgently, and whether a newer one has replaced it. */
let drawing: { spec: FlatSpec; turn: { now: boolean; dropped: boolean }; done: Promise<FlatFigure | null> } | null = null;

/** Whether a flat picture is waiting or being drawn — the phone's other pictures wait for it. */
export const flatBusy = () => !!drawing;

/** Settles when no flat picture is waiting or being drawn. */
export const flatSettled = (): Promise<void> => (drawing ? drawing.done.then(() => undefined) : Promise.resolve());

/**
 * Draw the flat picture of a figure — in the next quiet moment, or, `now`,
 * at once. Asked again for the same figure, the same drawing; asked for
 * another, the one under way is let go at its next step.
 */
export function drawFlat(spec: FlatSpec, now: boolean): Promise<FlatFigure | null> {
  if (drawing && sameSpec(drawing.spec, spec)) {
    if (now) drawing.turn.now = true;
    return drawing.done;
  }
  if (drawing) drawing.turn.dropped = true;
  const turn = { now, dropped: false };
  const done = draw(spec, turn)
    .catch(() => null)
    .finally(() => {
      if (drawing?.turn === turn) drawing = null;
    });
  drawing = { spec, turn, done };
  return done;
}

const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const frames = (n: number) => new Promise<void>((r) => (n <= 0 ? r() : requestAnimationFrame(() => void frames(n - 1).then(r))));

/** A quiet moment, as `quiet.ts` takes it — or at once, once the drawing is wanted now. */
async function quietOr(turn: { now: boolean; dropped: boolean }) {
  for (;;) {
    if (turn.now || turn.dropped) return;
    if (isQuiet()) {
      await frames(2);
      await pause(0);
      if (turn.now || turn.dropped || isQuiet()) return;
    } else await pause(60);
  }
}

/** A breath between two steps, as `quiet.ts`'s: a task's pause, then a quiet moment unless the drawing is wanted now. */
async function breathOr(turn: { now: boolean; dropped: boolean }) {
  await pause(0);
  if (!turn.now && !isQuiet()) await quietOr(turn);
}

async function draw(spec: FlatSpec, turn: { now: boolean; dropped: boolean }): Promise<FlatFigure | null> {
  await quietOr(turn);
  if (turn.dropped) return null;
  const width = Math.max(1, Math.round(VW * spec.density));
  const height = Math.max(1, Math.round(VH * spec.density));
  const t0 = performance.now();
  const svg = wholeFigure(spec.outfit, spec.fabrics, width, height);
  if (!svg) return null;
  const drawn = performance.now() - t0;
  /* the frame it was drawn in: the body's canvas, fitted whole and widened to the picture's shape */
  const [x, y, w, h] = (svg.getAttribute("viewBox") ?? "").split(/[\s,]+/).map(Number);
  if (![x, y, w, h].every(Number.isFinite) || !(w > 0 && h > 0)) return null;
  await breathOr(turn);
  if (turn.dropped) return null;
  const img = await loadSvg(await svgToXml(svg, width, height, spec.ink));
  await breathOr(turn);
  if (turn.dropped) return null;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width * spec.scale);
  canvas.height = Math.round(height * spec.scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const t1 = performance.now();
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const ms = drawn + performance.now() - t1;
  diagFlat(ms);
  if (turn.dropped) {
    letGo(canvas);
    return null;
  }
  return { ...spec, canvas, frame: { x, y, w, h }, ms };
}

/** A canvas no longer shown: its pixels let go now, not when the page next tidies up — Safari counts every canvas's until then. */
export function letGo(canvas: HTMLCanvasElement) {
  canvas.width = 0;
  canvas.height = 0;
}

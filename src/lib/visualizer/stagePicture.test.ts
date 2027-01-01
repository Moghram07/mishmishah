import { describe, expect, it } from "vitest";
import { frameFor, type Viewport } from "@/lib/mannequin/frame";
import { agree, AGREE_SCALE, blockDiff, bodyCovered, cellMaxima, glowOnFigure, HEAVY, MARKER_CELL, markerCells, missingMarkers, PHONE_MOST_ZOOM, pictureGeometry, planPieces, SHARP_TIMES, stripHeight } from "./stagePicture";

/** The stage an iPhone XR leaves the figure in Safari, to the fraction of a pixel, and its viewport in whole pixels. */
const BOX = { width: 414, height: 645.5 };
const VIEWPORT: Viewport = { width: 414, height: 646, inset: [64, 12, 12, 12] };

/* where the stage's svg puts a canvas point in its box: its viewBox fitted whole and centred */
const svgPoint = (f: { x: number; y: number; w: number; h: number }, box: { width: number; height: number }, [ux, uy]: [number, number]) => {
  const s = Math.min(box.width / f.w, box.height / f.h);
  return [(box.width - f.w * s) / 2 + (ux - f.x) * s, (box.height - f.h * s) / 2 + (uy - f.y) * s];
};

describe("the phone's figure as pictures: where the picture puts the figure", () => {
  it("puts every canvas point where the stage's svg does, at the picture's own pixels", () => {
    const f = frameFor(1, undefined, [0, 0], VIEWPORT);
    for (const px of [2, 4, 6]) {
      const g = pictureGeometry(f, BOX, px);
      expect(g.width).toBe(Math.round(BOX.width * px));
      expect(g.height).toBe(Math.round(BOX.height * px));
      const [vx, vy, vw, vh] = g.viewBox;
      // the picture's viewBox has its own shape: fitted exactly, no room either side
      expect(vw / vh).toBeCloseTo(g.width / g.height, 9);
      for (const p of [[300, 80], [300, 500], [120, 940], [480, 940]] as [number, number][]) {
        const [sx, sy] = svgPoint(f, BOX, p);
        const [qx, qy] = [(p[0] - vx) * g.s, (p[1] - vy) * g.s];
        // within a device pixel's rounding of the box
        expect(Math.abs(qx - sx * px)).toBeLessThan(px);
        expect(Math.abs(qy - sy * px)).toBeLessThan(px);
      }
    }
  });

  it("adds the strip under the picture without moving anything in it", () => {
    const f = frameFor(1, undefined, [0, 0], VIEWPORT);
    const plain = pictureGeometry(f, BOX, 2);
    const strip = stripHeight(12, plain.width);
    const g = pictureGeometry(f, BOX, 2, strip);
    expect(g.viewBox.slice(0, 3)).toEqual(plain.viewBox.slice(0, 3));
    expect(g.s).toBe(plain.s);
    // the strip's height in canvas units is its height in pixels at the picture's scale, and it begins at the picture's bottom
    expect((g.viewBox[3] - plain.viewBox[3]) * g.s).toBeCloseTo(strip, 6);
    expect((g.stripY - g.viewBox[1]) * g.s).toBeCloseTo(plain.height, 6);
  });
});

describe("the phone's figure as pictures: the markers", () => {
  it("lays the markers in rows as wide as the picture, each its own cell", () => {
    const cells = markerCells(50, 828);
    expect(cells).toHaveLength(50);
    const rows = new Set(cells.map((c) => c.y));
    expect(rows.size).toBe(2);
    for (const c of cells) expect(c.x + MARKER_CELL).toBeLessThanOrEqual(828);
    expect(stripHeight(50, 828)).toBe(Math.max(...cells.map((c) => c.y)) + MARKER_CELL + 4);
    expect(stripHeight(0, 828)).toBe(0);
  });

  it("finds a marker that drew nothing, and passes one that drew anything solid", () => {
    const width = 100;
    const cells = markerCells(3, width);
    const rgba = new Uint8ClampedArray(width * stripHeight(3, width) * 4);
    const paint = (i: number, a: number) => {
      const c = cells[i];
      rgba[((c.y + 5) * width + c.x + 7) * 4 + 3] = a;
    };
    paint(0, 255);
    paint(2, 40);
    // with nothing known of the pictures alone, a marker counts only when solid
    expect(missingMarkers(cellMaxima(rgba, width, cells))).toEqual([1, 2]);
    paint(2, 200);
    expect(missingMarkers(cellMaxima(rgba, width, cells))).toEqual([1]);
  });

  it("measures a faint picture against itself: a gathered skirt's ridges pass at their own strength, nothing at all never does", () => {
    const width = 100;
    const cells = markerCells(4, width);
    const rgba = new Uint8ClampedArray(width * stripHeight(4, width) * 4);
    const paint = (i: number, a: number) => {
      const c = cells[i];
      rgba[((c.y + 8) * width + c.x + 8) * 4 + 3] = a;
    };
    // the fabric's photo, the body's, the gathers' ridges (18 of 255 drawn whole, the lab's comfy dress), and a picture with nothing in it
    paint(0, 255);
    paint(1, 255);
    paint(2, 18);
    const maxima = cellMaxima(rgba, width, cells);
    expect(maxima).toEqual([255, 255, 18, 0]);
    // the old fixed least took the ridges as never ready: every try of the soft picture failed
    expect(missingMarkers(maxima)).toEqual([2, 3]);
    // against what each shows alone: all drawn; an empty picture alone is never counted
    expect(missingMarkers(maxima, [255, 255, 18, 0])).toEqual([]);
    // the ridges not drawn at all: missing, however faint they are
    paint(2, 0);
    expect(missingMarkers(cellMaxima(rgba, width, cells), [255, 255, 18, 0])).toEqual([2]);
    // less than a quarter of what it shows alone: not drawn
    paint(1, 60);
    expect(missingMarkers(cellMaxima(rgba, width, cells), [255, 255, 18, 0])).toEqual([1, 2]);
  });
});

describe("the phone's figure as pictures: the checks", () => {
  it("takes the body as covered only when nearly every point inside it is solid", () => {
    expect(bodyCovered(Array(100).fill(255))).toBe(true);
    expect(bodyCovered([...Array(98).fill(255), 0, 0])).toBe(true);
    expect(bodyCovered([...Array(90).fill(255), ...Array(10).fill(0)])).toBe(false);
    expect(bodyCovered([])).toBe(false);
  });

  it("tells a finer drawing of the same thing from a piece with its print missing", () => {
    const [w, h] = [32, 32];
    const print = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) print.set([((i * 37) % 7) * 30 + 40, 90, 60, 255], i * 4);
    // the same, a few levels off everywhere, as a finer drawing brought down to size is
    const finer = print.map((v, i) => (i % 4 === 3 ? v : Math.min(255, v + 6)));
    expect(blockDiff(print, finer, w, h).off).toBe(0);
    // white cloth where the print should be, in one corner
    const white = new Uint8ClampedArray(print);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) white.set([250, 248, 244, 255], (y * w + x) * 4);
    const d = blockDiff(print, white, w, h);
    expect(d.off).toBe(4);
    expect(d.worst).toBeGreaterThan(40);
    // nothing drawn at all: every block off
    expect(blockDiff(print, new Uint8ClampedArray(w * h * 4), w, h).off).toBe(16);
  });

  it("weighs colour by opacity: two empty corners of different colours are the same", () => {
    const a = new Uint8ClampedArray(8 * 8 * 4).fill(0);
    const b = new Uint8ClampedArray(8 * 8 * 4);
    for (let i = 0; i < 64; i++) b.set([255, 255, 255, 0], i * 4);
    expect(blockDiff(a, b, 8, 8).worst).toBe(0);
  });

  it("plans the sharp picture's pieces over the figure only, in rows from the top", () => {
    const all = planPieces(1656, 2584, 256);
    expect(all).toHaveLength(7 * 11);
    expect(all.every((p) => p.w <= 256 && p.h <= 256 && p.x + p.w <= 1656 && p.y + p.h <= 2584)).toBe(true);
    expect(all.reduce((n, p) => n + p.w * p.h, 0)).toBe(1656 * 2584);
    // the empty stage either side of the figure left out
    const figure = planPieces(1656, 2584, 256, (p) => p.x + p.w <= 400 || p.x >= 1300);
    expect(figure.length).toBeLessThan(all.length);
    expect(figure.every((p) => p.x + p.w > 400 && p.x < 1300)).toBe(true);
    // from the top down, each row left to right: the bodice's masks drawn before the skirt's
    expect(all.every((p, i) => i === 0 || p.y > all[i - 1].y || (p.y === all[i - 1].y && p.x > all[i - 1].x))).toBe(true);
  });

  it("takes a glow lying on the figure, and not a white square over it", () => {
    const n = 1000;
    const on = glowOnFigure(Array(n).fill(200), Array(n).fill(255));
    expect(on.ok).toBe(true);
    // its soft edge a few points past the figure
    expect(glowOnFigure(Array(n).fill(200), [...Array(n - 10).fill(255), ...Array(10).fill(0)]).ok).toBe(true);
    // a square: most of it where there is no figure
    const square = glowOnFigure(Array(n).fill(255), [...Array(300).fill(255), ...Array(700).fill(0)]);
    expect(square.ok).toBe(false);
    expect(square.off).toBe(700);
  });

  it("zooms the phone to 3× with the 2× picture", () => {
    expect([PHONE_MOST_ZOOM, SHARP_TIMES]).toEqual([3, 2]);
  });

  it("takes a second drawing at half the size as the same picture, and not one with a strap left blank", () => {
    const [W, H] = [64, 64];
    const [w, h] = [W * AGREE_SCALE, H * AGREE_SCALE];
    // a printed piece of cloth at half size, and the picture brought down to it: a few levels apart everywhere, as in the lab
    const second = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) second.set([((i * 37) % 7) * 30 + 40, 90, 60, 255], i * 4);
    const picture = second.map((v, i) => (i % 4 === 3 ? v : Math.min(255, v + 14)));
    expect(agree(picture, second, w, h).ok).toBe(true);
    // a strap left white in the picture, 10 of its pixels wide down one block column
    const strap = new Uint8ClampedArray(picture);
    for (let y = 0; y < h; y++) for (let x = 8; x < 16; x++) strap.set([248, 246, 240, 255], (y * w + x) * 4);
    const d = agree(strap, second, w, h);
    expect(d.ok).toBe(false);
    expect(d.off).toBe(h / 8);
    // nothing to compare is never agreement
    expect(agree(new Uint8ClampedArray(0), new Uint8ClampedArray(0), 0, 0).ok).toBe(false);
  });

  it("cuts a document Safari draws whole at every piece into rows the picture's width, not squares", () => {
    /* her comfy dress's soft picture: 24 squares, or 6 rows */
    expect(planPieces(828, 1316, 240).length).toBe(24);
    const rows = planPieces(828, 1316, 240, undefined, 828);
    expect(rows.map((p) => [p.x, p.y, p.w, p.h])).toEqual([0, 240, 480, 720, 960, 1200].map((y) => [0, y, 828, y === 1200 ? 116 : 240]));
    /* the rows with nothing of the figure are left out as the squares are */
    expect(planPieces(828, 1316, 240, (p) => p.y === 0, 828).length).toBe(5);
    /* an image inside a filter — a gathered skirt's gathers — and nothing else */
    expect(HEAVY.test('<filter id="w"><feGaussianBlur stdDeviation="16"/><feImage href="data:image/svg+xml,x" result="gathers"/></filter>')).toBe(true);
    expect(HEAVY.test('<filter id="w"><feGaussianBlur stdDeviation="16"/><feDisplacementMap in="SourceGraphic"/></filter><image href="x.webp"/>')).toBe(false);
  });
});

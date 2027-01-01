import { describe, expect, it } from "vitest";
import { bodyById } from "@/lib/mannequin/bodies";
import { profileFor } from "@/lib/mannequin/profile";
import { frameFor, type Viewport } from "@/lib/mannequin/frame";
import { centreOf, composeMoves, coveringMove, cssTransform, flatBox, frameOf, isStill, movedView, nextZoom, partView, STILL, stillCovers, transformBetween, viewForPart, WHOLE_VIEW, MOST_ZOOM, type PictureMove, type StageView } from "./stageView";

/** The phone stage the layout leaves on an iPhone 13 in Safari, and one held sideways. */
const PORTRAIT: Viewport = { width: 390, height: 366, inset: [10, 10, 10, 10] };
const LANDSCAPE: Viewport = { width: 380, height: 330, inset: [10, 10, 10, 10] };
const inFrame = (f: { x: number; y: number; w: number; h: number }, [x, y]: readonly [number, number]) =>
  x >= f.x && x <= f.x + f.w && y >= f.y && y <= f.y + f.h;

describe("the phone stage: zoom to the part", () => {
  it("frames each part on the body it is worn on, and the whole figure for the rest", () => {
    for (const body of ["female", "male"] as const) {
      const a = bodyById(body).anchors;
      const p = profileFor(body);
      for (const viewport of [PORTRAIT, LANDSCAPE]) {
        const shows = (part: string, points: [number, number][]) => {
          const v = partView(part, body);
          expect(v, part).not.toBeNull();
          expect(v!.zoom, part).toBeGreaterThan(1);
          expect(v!.zoom, part).toBeLessThanOrEqual(MOST_ZOOM);
          const f = frameFor(v!.zoom, v!.focus, [0, 0], viewport);
          for (const pt of points) expect(inFrame(f, pt), `${body} ${part} shows ${pt}`).toBe(true);
          return f;
        };
        // the neckline: chin to bust, shoulder to shoulder — and close: at 2×, about half the figure's height
        const neck = shows("neckline", [[a.centerX, a.chinY], [a.centerX, a.bustY], [a.shoulderX.left, a.shoulderY], [a.shoulderX.right, a.shoulderY]]);
        expect(neck.h).toBeLessThan((a.floorY - a.crownY) * 0.6);
        // the sleeves: both shoulders down to both wrists
        shows("sleeve", [[a.shoulderX.left, a.shoulderY], [a.shoulderX.right, a.shoulderY], [a.centerX - 110, p.wristY], [a.centerX + 110, p.wristY]]);
        // the waist and the belt: the waist and the hip; the belt also a sash's tails, 36 cm under it
        shows("waist", [[a.centerX, a.waistY], [a.centerX, a.hipY]]);
        shows("belt", [[a.centerX, a.waistY], [a.centerX, a.waistY + 36 / 0.19 - 20]]);
        shows("cuff", [[a.centerX - 110, p.wristY], [a.centerX + 110, p.wristY]]);
        shows("collar", [[a.centerX, a.shoulderY - 30], [a.centerX, a.shoulderY + 40]]);
        // what reads only as a whole stays whole
        for (const part of ["pieces", "skirt", "front", "leg", "stripes", "fabrics"]) expect(partView(part, body), part).toBeNull();
      }
    }
    // a part's own focus, a collar's or a tie's, wins
    expect(partView("collar", "female", [300, 190])!.focus).toEqual([300, 190]);
  });

  it("never moves a view the viewer set; there is always a way back to the whole figure", () => {
    const neck = partView("neckline", "female")!;
    const belt = partView("belt", "female")!;
    // the app follows the categories
    let view = viewForPart(WHOLE_VIEW, neck);
    expect(view).toEqual({ zoom: neck.zoom, centre: neck.focus, by: "app" });
    view = viewForPart(view, belt);
    expect(view.centre).toEqual(belt.focus);
    view = viewForPart(view, null);
    expect(view).toEqual(WHOLE_VIEW);
    // the viewer zooms in themselves: the next category leaves their view where it is
    const theirs: StageView = { zoom: 2.6, centre: [250, 600], by: "viewer" };
    expect(viewForPart(theirs, neck)).toBe(theirs);
    expect(viewForPart(theirs, null)).toBe(theirs);
    // back at the whole figure — the way back — the categories frame their parts again
    expect(viewForPart(WHOLE_VIEW, neck).by).toBe("app");
    expect(frameOf(WHOLE_VIEW, PORTRAIT)).toEqual(frameFor(1, null, [0, 0], PORTRAIT));
  });

  it("the zoom button steps 2×, 4×, and back to the whole figure", () => {
    expect([1, 2, 4].map(nextZoom)).toEqual([2, 4, 1]);
    // from a pinch in between, to the next step up
    expect([1.4, 2.6, 7].map(nextZoom)).toEqual([2, 4, 1]);
  });

  it("a pinch keeps the point under the fingers under them, and stays on the figure", () => {
    const start: StageView = { zoom: 2, centre: [300, 300], by: "app" };
    const f0 = frameOf(start, PORTRAIT);
    const s0 = PORTRAIT.width / f0.w;
    const from: [number, number] = [150, 200];
    const to: [number, number] = [170, 180];
    const under = [f0.x + from[0] / s0, f0.y + from[1] / s0];
    const moved = movedView(start, PORTRAIT, from, to, 1.5);
    expect(moved.by).toBe("viewer");
    expect(moved.zoom).toBeCloseTo(3);
    const f1 = frameOf(moved, PORTRAIT);
    const s1 = PORTRAIT.width / f1.w;
    expect(f1.x + to[0] / s1).toBeCloseTo(under[0], 6);
    expect(f1.y + to[1] / s1).toBeCloseTo(under[1], 6);
    // a drag far past the edge stops at it: the stored centre is the frame's own
    const dragged = movedView(moved, PORTRAIT, [100, 100], [5000, 5000], 1);
    expect(dragged.centre).toEqual(centreOf(frameOf(dragged, PORTRAIT)));
    // pinched out past the whole figure, it is the whole figure — the app's again
    expect(movedView(start, PORTRAIT, from, to, 0.3)).toEqual(WHOLE_VIEW);
    // and never closer than the closest zoom
    expect(movedView(start, PORTRAIT, from, to, 50).zoom).toBe(MOST_ZOOM);
  });
});

describe("the phone stage: the picture carried to a new view", () => {
  const where = (s: { view: StageView; viewport: Viewport }, u: [number, number]): [number, number] => {
    const f = frameOf(s.view, s.viewport);
    const px = s.viewport.width / f.w;
    return [(u[0] - f.x) * px, (u[1] - f.y) * px];
  };
  it("puts every canvas point of the old picture where the new picture will draw it — zoom, move, a smaller stage", () => {
    const cases: [{ view: StageView; viewport: Viewport }, { view: StageView; viewport: Viewport }][] = [
      // whole → the neckline at 3×
      [{ view: WHOLE_VIEW, viewport: PORTRAIT }, { view: viewForPart(WHOLE_VIEW, partView("neckline", "female")), viewport: PORTRAIT }],
      // a close-up moved and zoomed further
      [{ view: { zoom: 2, centre: [300, 420], by: "viewer" }, viewport: PORTRAIT }, { view: { zoom: 4, centre: [280, 300], by: "viewer" }, viewport: PORTRAIT }],
      // the fabrics panel rising: the same whole figure on a shorter stage
      [{ view: WHOLE_VIEW, viewport: PORTRAIT }, { view: WHOLE_VIEW, viewport: { width: 390, height: 221, inset: [10, 10, 10, 10] } }],
      // held sideways
      [{ view: { zoom: 3, centre: [300, 250], by: "app" }, viewport: LANDSCAPE }, { view: WHOLE_VIEW, viewport: LANDSCAPE }],
    ];
    for (const [from, to] of cases) {
      const t = transformBetween(from, to);
      for (const u of [[300, 250], [180, 400], [420, 800], [250, 120]] as [number, number][]) {
        const [x0, y0] = where(from, u);
        const [x1, y1] = where(to, u);
        expect(x0 * t.k + t.tx).toBeCloseTo(x1, 6);
        expect(y0 * t.k + t.ty).toBeCloseTo(y1, 6);
      }
    }
    // no change, no movement
    expect(transformBetween({ view: WHOLE_VIEW, viewport: PORTRAIT }, { view: WHOLE_VIEW, viewport: PORTRAIT })).toEqual({ k: 1, tx: 0, ty: 0 });
    expect(cssTransform({ k: 2, tx: -10, ty: 4.5 })).toBe("translate(-10px, 4.5px) scale(2)");
  });
});

describe("the phone stage: the flat picture while it moves (2026-12-31)", () => {
  const at = (t: PictureMove, p: [number, number]): [number, number] => [p[0] * t.k + t.tx, p[1] * t.k + t.ty];
  it("moves the picture by one move after another as by the two in one", () => {
    const a = { k: 2, tx: -30, ty: 12 };
    const b = { k: 0.5, tx: 8, ty: -4 };
    for (const p of [[0, 0], [100, 40], [-20, 300]] as [number, number][]) {
      const [x, y] = at(composeMoves(a, b), p);
      const [x1, y1] = at(a, at(b, p));
      expect(x).toBeCloseTo(x1, 9);
      expect(y).toBeCloseTo(y1, 9);
    }
    expect(isStill(composeMoves(STILL, STILL))).toBe(true);
    expect(isStill({ k: 1, tx: 0.004, ty: -0.004 })).toBe(true);
    expect(isStill({ k: 1, tx: 1, ty: 0 })).toBe(false);
    expect(isStill({ k: 1.01, tx: 0, ty: 0 })).toBe(false);
  });
  it("tells a zoom in, which still covers the stage, from a drag or a zoom out, which show past the picture's edges", () => {
    const box = { width: 400, height: 640 };
    // zoomed in round the middle: covers
    expect(stillCovers({ k: 2, tx: -200, ty: -320 }, box, box)).toBe(true);
    expect(stillCovers(STILL, box, box)).toBe(true);
    // dragged a few pixels, or zoomed out: past the edge
    expect(stillCovers({ k: 1, tx: 0, ty: -3 }, box, box)).toBe(false);
    expect(stillCovers({ k: 1, tx: 5, ty: 0 }, box, box)).toBe(false);
    expect(stillCovers({ k: 0.8, tx: 40, ty: 64 }, box, box)).toBe(false);
    // zoomed in, then dragged past the picture's own edge
    expect(stillCovers({ k: 2, tx: 10, ty: -320 }, box, box)).toBe(false);
    // a taller stage than the box it was drawn for: the box no longer covers it unmoved
    expect(stillCovers(STILL, box, { width: 400, height: 700 })).toBe(false);
  });
  it("holds a move to what still covers the stage, and leaves one that does as it is", () => {
    const box = { width: 400, height: 640 };
    for (const t of [{ k: 1, tx: 30, ty: -50 }, { k: 0.6, tx: 80, ty: 120 }, { k: 3, tx: 100, ty: -2000 }, { k: 1.5, tx: -100, ty: -100 }]) {
      const held = coveringMove(t, box, box);
      expect(stillCovers(held, box, box)).toBe(true);
      if (stillCovers(t, box, box)) expect(held).toEqual(t);
    }
    expect(coveringMove({ k: 1.5, tx: -100, ty: -100 }, box, box)).toEqual({ k: 1.5, tx: -100, ty: -100 });
  });
  it("lays the flat picture's canvas units exactly where the stage draws them, at any view", () => {
    const flat = { x: 56, y: 6, w: 488, h: 986 };
    const box = { width: PORTRAIT.width, height: PORTRAIT.height };
    for (const view of [WHOLE_VIEW, { zoom: 3, centre: [300, 640], by: "viewer" } as StageView, viewForPart(WHOLE_VIEW, partView("neckline", "female"))]) {
      const shown = { view, viewport: PORTRAIT };
      const f = frameOf(view, PORTRAIT);
      const px = PORTRAIT.width / f.w;
      const b = flatBox(flat, shown, box);
      for (const u of [[56, 6], [300, 500], [544, 992], [120, 870]] as [number, number][]) {
        // the flat picture's own pixel for u, carried by its box, and the stage's
        const fx = b.left + ((u[0] - flat.x) / flat.w) * b.width;
        const fy = b.top + ((u[1] - flat.y) / flat.h) * b.height;
        expect(fx).toBeCloseTo((u[0] - f.x) * px, 6);
        expect(fy).toBeCloseTo((u[1] - f.y) * px, 6);
      }
    }
  });
});

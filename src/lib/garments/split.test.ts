import { describe, expect, it } from "vitest";
import { garmentById } from "@/lib/data/garments";
import type { ButtonsId, SkirtChoice } from "@/types";
import type { GarmentChoice } from "./art";
import { choiceOf, cutFrom, setButtons, setCollar, setNeckline, wear } from "./outfit";
import { BAND_FOOT_Y, splitHalfAt, standFrontEdges, standOpenEdges } from "./art/female/yoke";
import { SPLIT_DEPTH, SPLIT_HALF, drawnBodice, seamAt } from "./art/female/dressCut";
import { mandarinCollarFront } from "./art/female/collars/mandarin";
import { ringsOf } from "./stripes";

/*
  Her mandarin's split: on her dress, the high cut under her mandarin is
  opened down the centre front in a V — see `splitCut` in
  `art/female/dressCut.ts` and `Collar.splitOn` — and the band opens with
  it: its ends stand apart, square to its top edge, and the V starts at their
  lower corners — see `standOpenEdges`.
*/

const D = "female-dress";
const MANDARIN = "female-mandarin-collar";

/** Her dress, cut to a neck, with a collar on it or none, buttoned or not — as the stage is handed it. */
function dress(cut: string, collar?: string, buttons: ButtonsId = "none") {
  let w = wear([], cutFrom(garmentById(D)!, "fb-royal-blue"));
  w = setNeckline(w, D, `female-${cut}-neckline`);
  w = setCollar(w, D, collar);
  w = setButtons(w, D, buttons);
  return choiceOf(w.find((x) => x.garmentId === D)!);
}

describe("her mandarin's split", () => {
  it("is cut on her dress's high neck under her mandarin, unbuttoned, and nowhere else", () => {
    expect(dress("high", MANDARIN).split).toBe(true);
    /* buttoned, its placket is the opening; a keyhole has its own; another collar, or none, no split */
    expect(dress("high", MANDARIN, "waist").split).toBeUndefined();
    expect(dress("high", MANDARIN, "hem").split).toBeUndefined();
    expect(dress("keyhole", MANDARIN).split).toBeUndefined();
    expect(dress("high", "female-turtleneck-collar").split).toBeUndefined();
    expect(dress("high").split).toBeUndefined();
    /* her mandarin on a top: the band as it always was */
    for (const top of ["female-blouse", "female-t-shirt"]) {
      const w = setCollar(wear([], cutFrom(garmentById(top)!, "fb-royal-blue")), top, MANDARIN);
      expect(choiceOf(w[0]).split, top).toBeUndefined();
    }
  });

  it("runs from under the band to a point on the centre line, clear of the seam at every waist", () => {
    for (const waist of ["yoke", "none", "empire", "natural", "dropped"] as const) {
      const skirt: SkirtChoice = { shape: "aline", length: "maxi", waist };
      const choice: GarmentChoice = { neckline: "high", opening: "high", sleeve: { type: "set-in", length: "sleeveless" }, skirt };
      const shut = drawnBodice(choice);
      const open = drawnBodice({ ...choice, split: true });
      const centre = shut.cut.neck!.center;
      /* the band is sewn to the high cut's own seam and opening: only the edge below it is cut */
      expect(open.cut.neck, waist).toEqual(shut.cut.neck);
      expect(open.cut.seam, waist).toBe(shut.cut.seam);
      expect(open.cut.edge, waist).not.toBe(shut.cut.edge);
      const v = ringsOf(open.pieces[0]).flat().filter(([x, y]) => y > BAND_FOOT_Y - 10 && y < BAND_FOOT_Y + SPLIT_DEPTH + 5 && Math.abs(x - centre) < SPLIT_HALF + 2);
      const point = v.reduce((a, p) => (p[1] > a[1] ? p : a));
      expect(point[1], waist).toBeCloseTo(BAND_FOOT_Y + SPLIT_DEPTH, 1);
      /* to the tenth of a unit a path is written to */
      expect(Math.abs(point[0] - centre), waist).toBeLessThanOrEqual(0.06);
      expect(point[1], waist).toBeLessThan(seamAt(waist) - 10);
      /* open SPLIT_HALF either side of the centre where it leaves the band's foot */
      const foot = v.filter(([, y]) => Math.abs(y - BAND_FOOT_Y) < 1.5);
      expect(Math.min(...foot.map(([x]) => x)), waist).toBeCloseTo(centre - SPLIT_HALF, 0);
      expect(Math.max(...foot.map(([x]) => x)), waist).toBeCloseTo(centre + SPLIT_HALF, 0);
      /* its sides straight: every point of it below the band's foot on them, to the tenth a path is written to */
      for (const [x, y] of v.filter(([, y]) => y > BAND_FOOT_Y)) expect(Math.abs(Math.abs(x - centre) - splitHalfAt(y)), `${waist} at ${y}`).toBeLessThan(0.15);
    }
  });

  it("opens the band with it: its ends stand apart, cut square to its top edge, and the V starts at their lower corners", () => {
    const high: GarmentChoice = { neckline: "high", opening: "high" };
    /* anywhere else, the band as it always was */
    expect(mandarinCollarFront.cut?.(high)?.collar).toBeUndefined();
    const open = mandarinCollarFront.cut?.({ ...high, split: true })?.collar;
    expect(open).toBeDefined();
    expect(open).not.toBe(mandarinCollarFront.regions.collar);
    const band = standFrontEdges(14);
    const centre = (band.top[0][0] + band.top[band.top.length - 1][0]) / 2;
    const topY = band.top.map(([, y]) => y);
    /* the band's top edge: a half ellipse dipping at centre front — its slope at x */
    const hw = (band.top[band.top.length - 1][0] - band.top[0][0]) / 2;
    const dip = Math.max(...topY) - band.top[0][1];
    const slopeAt = (x: number) => {
      const c = (x - centre) / hw;
      return (-dip * c) / (hw * Math.sqrt(1 - c * c));
    };
    const ends = standOpenEdges(14);
    expect(ends).toHaveLength(2);
    ends.forEach(({ side, top, end, foot }, i) => {
      const sign = i === 0 ? -1 : 1;
      const [corner, low] = [end[0], end[end.length - 1]];
      /* the V starts at its lower corner: on the V's side, on the band's foot */
      expect(sign * (low[0] - centre)).toBeCloseTo(splitHalfAt(low[1]), 6);
      expect(low[1]).toBeGreaterThan(BAND_FOOT_Y - 4);
      /* its top corner on the band's top edge */
      expect(corner[1]).toBeGreaterThanOrEqual(Math.min(...topY));
      expect(corner[1]).toBeLessThanOrEqual(Math.max(...topY));
      /* the end cut straight up, at a right angle to the top edge there — within half a degree — the band keeping its shape */
      const [ex, ey] = [low[0] - corner[0], low[1] - corner[1]];
      const s = slopeAt(corner[0]);
      expect(Math.abs(ex + s * ey) / (Math.hypot(ex, ey) * Math.hypot(1, s))).toBeLessThan(Math.sin(Math.PI / 360));
      expect(Math.abs(ex / ey)).toBeLessThan(0.15);
      /* standing apart: the band's front on either side of the gap */
      expect(sign * (corner[0] - centre)).toBeGreaterThan(10);
      expect(sign * (corner[0] - centre)).toBeLessThan(hw - 8);
      /* and the band's own side, top and foot otherwise, round to its side again */
      expect(top[0]).toEqual(side[side.length - 1]);
      expect(foot[foot.length - 1]).toEqual(side[0]);
    });
    /* the two ends a mirror of each other */
    expect(ends[0].end[0][0] + ends[1].end[0][0]).toBeCloseTo(2 * centre, 6);
    expect(ends[0].end[1][0] + ends[1].end[1][0]).toBeCloseTo(2 * centre, 6);
  });
});

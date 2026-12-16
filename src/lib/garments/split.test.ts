import { describe, expect, it } from "vitest";
import { garmentById } from "@/lib/data/garments";
import type { ButtonsId, SkirtChoice } from "@/types";
import type { GarmentChoice } from "./art";
import { choiceOf, cutFrom, setButtons, setCollar, setNeckline, wear } from "./outfit";
import { BAND_FOOT_Y } from "./art/female/yoke";
import { SPLIT_DEPTH, SPLIT_HALF, drawnBodice, seamAt } from "./art/female/dressCut";
import { ringsOf } from "./stripes";

/*
  Her mandarin's split: on her dress, the high cut under her mandarin is
  opened down the centre front in a V from under the band — see `splitCut` in
  `art/female/dressCut.ts` and `Collar.splitOn`. The band itself is as it is
  anywhere else.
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
    }
  });
});

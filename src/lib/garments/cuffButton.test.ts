import { describe, expect, it } from "vitest";
import { across, bodiceFor } from "@/lib/garments/art/female/dressCut";

/* the bishop's own cuff, buttoned — photo 4's: see `SleeveCut.bandButtons` */
describe("a bishop's cuff button", () => {
  it("buttons the bishop's own cuff near its outer side, half way down it, one on each band shown, mirrored", () => {
    for (const length of ["three-quarter", "long"] as const)
      for (const waist of ["natural", "empire", "dropped"] as const) {
        const what = `${length} · ${waist}`;
        const b = bodiceFor("round", { type: "bishop", length }, waist);
        const at = b.bandButtons ?? [];
        expect(at.length, what).toBe(2);
        expect(at.length, what).toBe(b.ends?.length);
        at.forEach(([x, y], i) => {
          const band = b.ends![i];
          /* its rows: where the band is, a quarter unit at a time */
          const ys: number[] = [];
          for (let r = y - 30; r <= y + 30; r += 0.25) if (across(band, r)) ys.push(r);
          expect(y, what).toBeCloseTo((Math.min(...ys) + Math.max(...ys)) / 2, 0);
          const [x0, x1] = across(band, y)!;
          expect(x - 2.4, what).toBeGreaterThan(x0);
          expect(x + 2.4, what).toBeLessThan(x1);
          /* on its outer side: the left sleeve's nearer its left end, the right's its right */
          expect(i === 0 ? x - x0 < x1 - x : x1 - x < x - x0, what).toBe(true);
        });
        expect(at[0][0] + at[1][0], what).toBeCloseTo(600, 6);
      }
  });

  it("puts none on any other sleeve's band: a puff's, or a cuff of the cuff row's", () => {
    expect(bodiceFor("round", { type: "puff", length: "short" }, "natural").bandButtons).toBeUndefined();
    expect(bodiceFor("round", { type: "set-in", length: "long", cuff: "plain" }, "natural").bandButtons).toBeUndefined();
  });
});

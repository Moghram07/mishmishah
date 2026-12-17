import { describe, expect, it } from "vitest";
import { garmentById } from "@/lib/data/garments";
import { DEFAULT_SKIN_TONE } from "@/lib/data/skinTones";
import { designPayload, readDesign } from "@/lib/share/designLink";
import type { Outfit, SkirtChoice, SkirtShapeId, WaistId } from "@/types";
import { HEM_AT, NOT_HUNG, ONE_PIECE_SHAPES, shapeFitsWaist, shapeLengths } from "./skirts";
import { sidesAt, skirtFor as dressSkirtFor } from "./art/female/dressCut";
import { skirtFor as skirtSkirtFor } from "./art/female/skirtCut";
import { cutFrom, setNeckline, setSkirt, setSleeve, skirtOf, wear } from "./outfit";

/*
  A half circle «نص كلوش» is always fuller than an A-line and never as full
  as a whole circle «كلوش»: wherever two of them are offered, at every waist
  and length, the hem is wider in that order — see `SHAPES` in `skirts.ts`.
  And «كلوش» hangs as cloth from every waist, above hers too and in one
  piece — straight from its seam to its hem — so it is offered at each: see
  `NOT_HUNG`.
*/

const ORDER: readonly SkirtShapeId[] = ["aline", "flared", "circle"];
const D = "female-dress";

describe("the hem from «A لاين» to «كلوش»", () => {
  it("goes «A لاين» < «نص كلوش» < «كلوش» wherever they are offered, on her dress and her skirt", () => {
    for (const [id, cut] of [
      [D, (skirt: SkirtChoice) => dressSkirtFor(undefined, skirt)],
      ["female-skirt", (skirt: SkirtChoice) => skirtSkirtFor(undefined, skirt)],
    ] as const) {
      const offer = garmentById(id)!.skirt!;
      const waists: (WaistId | undefined)[] = offer.waists ? [...offer.waists, ...(offer.yoke ? (["yoke", "none"] as const) : [])] : [undefined];
      let pairs = 0;
      for (const waist of waists) {
        for (const length of offer.lengths) {
          const shapes = ORDER.filter(
            (shape) =>
              offer.shapes.includes(shape) &&
              shapeLengths(shape, offer.lengths).includes(length) &&
              shapeFitsWaist(shape, waist) &&
              (waist !== "none" || ONE_PIECE_SHAPES.includes(shape))
          );
          const hems = shapes.map((shape) => {
            const [l, r] = sidesAt(cut({ shape, length, ...(waist ? { waist } : {}) }).path)(HEM_AT[length] - 2);
            return r - l;
          });
          /* fuller by more than four units — under a centimetre a side is a difference no one sees */
          for (let i = 0; i + 1 < hems.length; i++, pairs++)
            expect(hems[i + 1] - hems[i], `${id} ${waist ?? ""} ${length}: ${shapes[i]} ${hems[i].toFixed(1)}, ${shapes[i + 1]} ${hems[i + 1].toFixed(1)}`).toBeGreaterThan(4);
        }
      }
      expect(pairs, id).toBeGreaterThan(0);
    }
  });

  it("cuts «كلوش» at every waist now it hangs: above her waist and in one piece too, and a link asking for it there opens in it", () => {
    expect([...NOT_HUNG]).toEqual([]);
    for (const waist of ["yoke", "empire", "natural", "dropped", "none", undefined] as const) expect(shapeFitsWaist("circle", waist), String(waist)).toBe(true);
    expect(ONE_PIECE_SHAPES).toContain("circle");
    /* worn so, it is cut «كلوش» at that waist */
    let w = wear([], cutFrom(garmentById(D)!, "fb-royal-blue"));
    w = setNeckline(w, D, "female-round-neckline");
    w = setSleeve(w, D, { type: "set-in", length: "short" });
    for (const waist of ["yoke", "empire", "natural", "dropped", "none"] as const)
      expect(skirtOf(setSkirt(w, D, { shape: "circle", length: "maxi", waist })[0]), waist).toEqual({ shape: "circle", length: "maxi", waist });
    /* a link with «كلوش» above the bust opens above the bust in «كلوش», nothing in it skipped */
    const outfit: Outfit = { bodyType: "female", skinTone: DEFAULT_SKIN_TONE, direction: 0, worn: setSkirt(w, D, { shape: "circle", length: "maxi", waist: "yoke" }) };
    const payload = designPayload(outfit, "fb-royal-blue");
    expect(payload).toContain("k.circle.maxi.yoke");
    const opened = readDesign(payload, "fb-royal-blue");
    expect(opened.skipped).toBe(0);
    expect(skirtOf(opened.design!.worn.find((x) => x.garmentId === D)!)).toEqual({ shape: "circle", length: "maxi", waist: "yoke" });
  });
});

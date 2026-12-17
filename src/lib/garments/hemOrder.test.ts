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
  And «كلوش» is not yet cut hanging from above her waist, where it balloons:
  dimmed there, and asked for there by an old link, cut «نص كلوش» — see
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

  it("does not cut «كلوش» hanging from above her waist: dimmed there, and an old link asking for it opens in «نص كلوش»", () => {
    expect([...NOT_HUNG]).toEqual(["circle"]);
    for (const waist of ["yoke", "empire", "none"] as const) expect(shapeFitsWaist("circle", waist), waist).toBe(false);
    for (const waist of ["natural", "dropped", undefined] as const) expect(shapeFitsWaist("circle", waist), String(waist)).toBe(true);
    for (const shape of ["aline", "flared", "gathered"] as const) expect(shapeFitsWaist(shape, "yoke"), shape).toBe(true);
    /* worn so — an old link, or a design from before — it is cut «نص كلوش» at that waist; at her own waist, «كلوش» */
    let w = wear([], cutFrom(garmentById(D)!, "fb-royal-blue"));
    w = setNeckline(w, D, "female-round-neckline");
    w = setSleeve(w, D, { type: "set-in", length: "short" });
    for (const waist of ["yoke", "empire", "none"] as const)
      expect(skirtOf(setSkirt(w, D, { shape: "circle", length: "maxi", waist })[0]), waist).toEqual({ shape: "flared", length: "maxi", waist });
    expect(skirtOf(setSkirt(w, D, { shape: "circle", length: "maxi", waist: "natural" })[0])?.shape).toBe("circle");
    /* a link from before, «كلوش» above the bust: opened above the bust in «نص كلوش», nothing in it skipped */
    const outfit: Outfit = { bodyType: "female", skinTone: DEFAULT_SKIN_TONE, direction: 0, worn: setSkirt(w, D, { shape: "flared", length: "maxi", waist: "yoke" }) };
    const payload = designPayload(outfit, "fb-royal-blue");
    expect(payload).toContain("k.flared.maxi.yoke");
    const old = readDesign(payload.replace("k.flared.maxi.yoke", "k.circle.maxi.yoke"), "fb-royal-blue");
    expect(old.skipped).toBe(0);
    expect(skirtOf(old.design!.worn.find((x) => x.garmentId === D)!)).toEqual({ shape: "flared", length: "maxi", waist: "yoke" });
  });
});

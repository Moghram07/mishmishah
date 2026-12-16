import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { garmentById, garments } from "@/lib/data/garments";
import { pocketsFor } from "@/lib/data/pockets";
import { choiceOf, cutFrom, pocketsOf, setPockets, setSkirt } from "@/lib/garments/outfit";
import { POCKET_IN, pocketSlits, seamAt, sidesAt, skirtFor } from "@/lib/garments/art/female/dressCut";
import { dressFront } from "@/lib/garments/art/female/dress";
import { line } from "@/lib/garments/fit";
import { designPayload, readDesign } from "@/lib/share/designLink";
import { DEFAULT_SKIN_TONE } from "@/lib/data/skinTones";
import type { Outfit, SkirtChoice, WaistId } from "@/types";

const DRESS = "female-dress";
const CLOTH = "fb-royal-blue";
const dress = (skirt?: Partial<SkirtChoice>) => {
  const w = [cutFrom(garmentById(DRESS)!, CLOTH)];
  return skirt ? setSkirt(w, DRESS, { shape: "aline", length: "maxi", waist: "natural", ...skirt }) : w;
};

describe("side pockets «جيوب جانبية»", () => {
  it("are a dress's alone, and it arrives without them", () => {
    for (const g of garments) {
      const worn = cutFrom(g, CLOTH);
      if (g.id === DRESS) {
        expect(pocketsFor(g).map((p) => p.id)).toEqual(["none", "side"]);
        expect(pocketsFor(g).map((p) => p.name)).toEqual([{ en: "None", ar: "بدون" }, { en: "Side pockets", ar: "جيوب جانبية" }]);
        expect(pocketsOf(worn)).toBe("none");
      } else {
        expect(pocketsFor(g), g.id).toEqual([]);
        expect(pocketsOf(worn), g.id).toBeUndefined();
      }
    }
  });

  it("are put in and taken out, and drawn only while worn: a slit at each hip, on the skirt's own edge", () => {
    const plain = dress({ shape: "gathered", waist: "empire" });
    const pocketed = setPockets(plain, DRESS, "side");
    expect(pocketsOf(pocketed[0])).toBe("side");
    expect(choiceOf(pocketed[0]).pockets).toBe("side");
    expect(choiceOf(setPockets(pocketed, DRESS, "none")[0]).pockets).toBeUndefined();
    expect(choiceOf(plain[0]).pockets).toBeUndefined();

    const skirt: SkirtChoice = { shape: "gathered", length: "maxi", waist: "empire" };
    const slits = pocketSlits(skirtFor(undefined, skirt), "empire");
    const lips = `${line(slits.left)} ${line(slits.right)}`;
    const edgeOf = (choice: ReturnType<typeof choiceOf>) => renderToStaticMarkup(<>{dressFront.cut!(choice).bottom!.edge!()}</>);
    expect(edgeOf(choiceOf(pocketed[0]))).toContain(lips);
    expect(edgeOf(choiceOf(plain[0]))).not.toContain(lips);
    /* the skirt the dress arrives in, with pockets, is drawn anew — without them it is the one it always was */
    expect(dressFront.cut!(choiceOf(setPockets(dress(), DRESS, "side")[0])).bottom).toBeDefined();
    expect(dressFront.cut!(choiceOf(dress()[0])).bottom).toBeUndefined();
  });

  it("sit at her hip at every waist, below its seam, in from each side alike", () => {
    const tops: Partial<Record<WaistId, number>> = {};
    for (const waist of ["yoke", "none", "empire", "natural", "dropped"] as const) {
      const sk = skirtFor(undefined, { shape: "aline", length: "maxi", waist });
      const { left, right, top, bottom } = pocketSlits(sk, waist);
      tops[waist] = top;
      expect(top, waist).toBeGreaterThan(seamAt(waist) + 20);
      expect(bottom - top, waist).toBe(80);
      const sides = sidesAt(sk.path);
      for (let i = 0; i < left.length; i++) {
        const [l, r] = sides(left[i][1]);
        expect(left[i][0] - l, `${waist} ${i}`).toBeGreaterThanOrEqual(POCKET_IN - 0.01);
        expect(right[i][0], `${waist} ${i}`).toBeCloseTo(600 - left[i][0], 6);
        expect(r - right[i][0], `${waist} ${i}`).toBeCloseTo(left[i][0] - l, 0);
      }
    }
    /* sewn high, they are still where her hands are; sewn low, under its seam */
    expect(new Set([tops.yoke, tops.none, tops.empire, tops.natural]).size).toBe(1);
    expect(tops.dropped!).toBeGreaterThan(tops.natural!);
  });

  it("are sent in a share link and opened again; a link without them reads as it always has", () => {
    const outfit = (worn: Outfit["worn"]): Outfit => ({ bodyType: "female", skinTone: DEFAULT_SKIN_TONE, direction: 0, worn });
    const plain = dress({ shape: "gathered", waist: "empire" });
    const sent = designPayload(outfit(setPockets(plain, DRESS, "side")), CLOTH);
    expect(sent).toContain("_p.side");
    const read = readDesign(sent, CLOTH);
    expect(read.skipped).toBe(0);
    expect(pocketsOf(read.design!.worn[0])).toBe("side");
    /* none is how a dress arrives, and is not written */
    const without = designPayload(outfit(plain), CLOTH);
    expect(without).not.toContain("_p.");
    expect(pocketsOf(readDesign(without, CLOTH).design!.worn[0])).toBe("none");
    /* a pocket the dress does not have is left out, and counted */
    const odd = readDesign(sent.replace("_p.side", "_p.front"), CLOTH);
    expect(odd.skipped).toBe(1);
    expect(pocketsOf(odd.design!.worn[0])).toBe("none");
  });
});

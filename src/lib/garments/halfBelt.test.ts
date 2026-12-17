import { describe, expect, it } from "vitest";
import { garmentById } from "@/lib/data/garments";
import { beltsFor } from "@/lib/data/closures";
import { BELT_ABOVE_SEAM } from "@/lib/garments/closures";
import { HEM_AT } from "@/lib/garments/skirts";
import { necktieTo } from "@/lib/garments/art/shirtTies";
import { HALF_BELT_IN, across, beltCover, beltFor, coveredShare, frontButtons, halfBeltFor, seamAt, shownButtons, skirtFor } from "@/lib/garments/art/female/dressCut";
import type { GarmentChoice } from "@/lib/garments/art";
import type { SkirtChoice, WaistId } from "@/types";

/*
  «نصف حزام», the half belt — photo 4's: two tabs from the side seams, a
  button near each inner end, an inverted pleat below each, and nothing
  across her centre front.
*/
const WAISTS: WaistId[] = ["natural", "empire", "dropped", "yoke"];
const skirtAt = (waist: WaistId): SkirtChoice => ({ shape: "aline", length: "maxi", waist });

describe("«نصف حزام», the half belt", () => {
  it("is offered on the dress, named", () => {
    const dress = garmentById("female-dress")!;
    expect(dress.belts?.offered).toContain("half");
    expect(beltsFor(dress, "round").find((b) => b.id === "half")?.name).toEqual({ en: "Half belt", ar: "نصف حزام" });
  });

  it("is two tabs on the belt's rows, from her sides two fifths of the way to her front, mirrored, a button on each and no buckle", () => {
    for (const waist of WAISTS) {
      const skirt = skirtAt(waist);
      const h = halfBeltFor(skirt);
      const b = beltFor(skirt);
      expect([h.top, h.bottom, h.mid], waist).toEqual([b.top, b.bottom, b.mid]);
      const [side, inner] = across(h.tabs[0], h.mid)!;
      expect(inner, waist).toBeCloseTo(h.inner, 1);
      expect((inner - side) / (300 - side), waist).toBeCloseTo(HALF_BELT_IN, 1);
      const [rIn, rSide] = across(h.tabs[1], h.mid)!;
      expect(rIn + inner, waist).toBeCloseTo(600, 1);
      expect(rSide + side, waist).toBeCloseTo(600, 1);
      /* each button on its tab, near its inner end, and mirrored */
      expect(h.buttons[0][0] + h.r, waist).toBeLessThan(h.inner);
      expect(h.buttons[0][0] - h.r, waist).toBeGreaterThan(side + 10);
      expect(h.buttons[0][0] + h.buttons[1][0], waist).toBeCloseTo(600, 6);
      /* what it lays over the dress: the tabs, and nothing at her centre front — no buckle */
      const cover = beltCover({ belt: "half", skirt });
      expect(coveredShare(cover, h.buttons[0], h.r), waist).toBe(1);
      expect(coveredShare(cover, [300, h.mid], 4), waist).toBe(0);
    }
  });

  it("hides none of the buttons down her front: nothing of it crosses them", () => {
    for (const waist of ["natural", "empire", "dropped"] as const) {
      const choice: GarmentChoice = { buttons: "hem", skirt: skirtAt(waist) };
      const count = (c: GarmentChoice, f: typeof frontButtons) => f(c).groups.reduce((n, g) => n + g.at.length, 0);
      expect(count({ ...choice, belt: "half" }, shownButtons), waist).toBe(count(choice, frontButtons));
      /* where a whole belt covers the one at her waist */
      expect(count({ ...choice, belt: "self" }, shownButtons), waist).toBeLessThan(count(choice, frontButtons));
    }
  });

  it("lets an inverted pleat into the skirt below each tab's inner end, out with its flare to the hem", () => {
    for (const waist of WAISTS)
      for (const shape of ["aline", "flared"] as const) {
        const skirt: SkirtChoice = { shape, length: "maxi", waist };
        const h = halfBeltFor(skirt);
        const sk = skirtFor(undefined, skirt);
        const [left, right] = h.pleats;
        expect(left[0], `${shape} · ${waist}`).toEqual([h.inner, h.bottom]);
        for (let k = 1; k < left.length; k++) {
          const [x, y] = left[k];
          const span = across(sk.path, y)!;
          expect(x, `${shape} · ${waist}, y ${y}`).toBeGreaterThan(span[0]);
          expect(x, `${shape} · ${waist}, y ${y}`).toBeLessThan(300);
          expect(x, `${shape} · ${waist}, y ${y}`).toBeLessThanOrEqual(left[k - 1][0] + 0.05);
          expect(right[k][0] + x, `${shape} · ${waist}, y ${y}`).toBeCloseTo(600, 6);
        }
        expect(left[left.length - 1][1], `${shape} · ${waist}`).toBeGreaterThan(HEM_AT.maxi - 24);
      }
  });

  it("leaves a necktie reaching the seam, as with no belt: nothing of it at her centre front", () => {
    for (const waist of ["natural", "empire", "dropped"] as const) {
      const skirt = skirtAt(waist);
      expect(necktieTo("female", { skirt, belt: "half" }), waist).toBe(seamAt(waist));
      expect(necktieTo("female", { skirt, belt: "self" }), waist).toBe(seamAt(waist) - BELT_ABOVE_SEAM);
    }
  });
});

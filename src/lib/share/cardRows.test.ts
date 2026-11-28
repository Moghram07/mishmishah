import { describe, expect, it } from "vitest";
import { LOOKS } from "@/lib/data/looks";
import { garmentById } from "@/lib/data/garments";
import { fabricById, offeredFabrics } from "@/lib/data/fabrics";
import { clothOf, cutFrom, setBelt, setCollar, setNeckline, setSleeve, setStripes, setTie, visibleStack, wornOn } from "@/lib/garments/outfit";
import type { BodyType, Fabric, Localized, WornGarment } from "@/types";
import { cardList } from "./cardRows";

/**
 * The share picture's list: one row per fabric, the parts cut from it in
 * small words — and never more than four rows.
 */

const FALLBACK = offeredFabrics[0];
const listOf = (body: BodyType, worn: WornGarment[], lang: "ar" | "en") => {
  const shown = visibleStack(wornOn(worn, body));
  const cloth = (garmentId: string, region: Parameters<typeof clothOf>[1]): Fabric =>
    fabricById(clothOf(shown.find((e) => e.garment.id === garmentId)!.worn, region) ?? "") ?? FALLBACK;
  const list = cardList(shown, cloth, (w: Localized) => w[lang]);
  return { more: list.more, rows: list.rows.map((r) => `${r.fabric.name[lang]}: ${r.parts.join(lang === "ar" ? "، " : ", ")}`) };
};
const look = (id: string) => LOOKS.find((l) => l.id === id)!;

describe("the share picture's list", () => {
  it("groups one garment's parts by fabric, as the user wrote it", () => {
    // the picture sent: a sailor-collared dress in apricot linen, its stripes and tie in black crepe
    const D = "female-dress";
    let w = [cutFrom(garmentById(D)!, "fb-apricot-linen")];
    w = setNeckline(w, D, "female-square-neckline");
    w = setCollar(w, D, "female-sailor-collar");
    w = setSleeve(w, D, { type: "puff", length: "short", cuff: "band" });
    w = setBelt(w, D, "self");
    w = setStripes(w, D, "two", "fb-black-crepe");
    w = setTie(w, D, "knot", "fb-black-crepe");
    w = w.map((x) => ({ ...x, fabrics: { ...x.fabrics, tie: "fb-black-crepe", cuff: "fb-apricot-linen", belt: "fb-apricot-linen" } }));
    expect(listOf("female", w, "ar")).toEqual({
      rows: ["كتّان بستان المشمش: الأعلى، الأسفل، الياقة، الكبك، الحزام", "كريب أسود: الشرائط، الربطة"],
      more: 0,
    });
    expect(listOf("female", w, "en").rows).toEqual(["Apricot Grove Linen: Top, Bottom, Collar, Cuff, Belt", "Black Crepe: Stripes, Tie"]);
  });

  it("names the garments when there are several: the suit, his linen, her open abaya", () => {
    expect(listOf("male", look("suit").worn(), "ar").rows).toEqual([
      `${fabricById("fb-navy-pinstripe")!.name.ar}: جاكيت، بنطلون`,
      `${fabricById("fb-snow-white")!.name.ar}: قميص`,
      `${fabricById("fb-burgundy-satin")!.name.ar}: قميص · الربطة`,
    ]);
    expect(listOf("male", look("suit").worn(), "en").rows).toEqual([
      `${fabricById("fb-navy-pinstripe")!.name.en}: Jacket, Trousers`,
      `${fabricById("fb-snow-white")!.name.en}: Shirt`,
      `${fabricById("fb-burgundy-satin")!.name.en}: Shirt · Tie`,
    ]);
    expect(listOf("male", look("summer-linen").worn(), "en").rows).toEqual([
      `${fabricById("fb-sky-linen")!.name.en}: Shirt`,
      `${fabricById("fb-natural-linen")!.name.en}: Trousers`,
    ]);
    // the abaya first, over the dress it is worn with — closed or open
    expect(listOf("female", look("abaya").worn(), "en").rows).toEqual([`${fabricById("fb-black-crepe-satin")!.name.en}: Abaya`, `${fabricById("fb-black-crepe")!.name.en}: Dress`]);
    const open = look("abaya").worn().map((x) => (x.garmentId === "female-abaya" ? { ...x, front: "open" as const } : x));
    expect(listOf("female", open, "ar").rows).toEqual([`${fabricById("fb-black-crepe-satin")!.name.ar}: عباية`, `${fabricById("fb-black-crepe")!.name.ar}: فستان`]);
  });

  it("lists the thobe's parts in its one fabric", () => {
    expect(listOf("male", look("white-thobe").worn(), "ar").rows).toEqual([`${fabricById("fb-snow-white")!.name.ar}: الجسم، شريط الأزرار، الياقة`]);
  });

  it("shows four fabrics at most: past four, the first three and how many more", () => {
    const D = "female-dress";
    const cloths = offeredFabrics.slice(0, 7).map((f) => f.id);
    let w = [cutFrom(garmentById(D)!, cloths[0])];
    w = setNeckline(w, D, "female-boat-neckline");
    w = setCollar(w, D, "female-sailor-collar");
    w = setSleeve(w, D, { type: "puff", length: "short", cuff: "band" });
    w = setBelt(w, D, "self");
    w = setStripes(w, D, "two", cloths[5]);
    w = setTie(w, D, "knot", cloths[6]);
    w = w.map((x) => ({ ...x, fabrics: { ...x.fabrics, bottom: cloths[1], collar: cloths[2], cuff: cloths[3], belt: cloths[4], trim: cloths[5], tie: cloths[6] } }));
    const list = listOf("female", w, "en");
    expect(list.more).toBe(4);
    expect(list.rows).toHaveLength(3);
    // four exactly: all four shown
    const four = w.map((x) => ({ ...x, fabrics: { ...x.fabrics, cuff: cloths[0], belt: cloths[1], trim: cloths[2], tie: cloths[3] } }));
    expect(listOf("female", four, "en")).toMatchObject({ more: 0, rows: { length: 4 } });
  });
});

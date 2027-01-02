import { describe, expect, it } from "vitest";
import { garmentById } from "@/lib/data/garments";
import { regionLabel } from "@/lib/data/fabricRegions";
import { cutFrom, regionsOf } from "@/lib/garments/outfit";
import type { FabricRegionId } from "@/types";
import { clickTodo, rowFor, type PanelGroup } from "./clickPart";
import { partWords, tapTarget, type TapHit, type TapPoint } from "./tapPart";

/*
  A click on desktop's figure (2027-01-02), for her and for him, in both
  languages: the part found as the phone finds it (`tapTarget`), named as
  its bubble names it (`partWords`), and what the panel does with it
  (`clickTodo`, `rowFor`). The garments are the real ones, as they arrive on
  the figure; the rows are those desktop's panel has for each.
*/

type Lang = "ar" | "en";

/* a click that found `hit`: the part and its words, in `lang` — `more`, regions a garment has on (a belt, a tie) */
const clickOn = (hit: TapHit | null, lang: Lang, more: string[] = []): TapPoint | null => {
  if (!hit) return null;
  const g = hit.garmentId ? garmentById(hit.garmentId) : undefined;
  const target = tapTarget(hit, g);
  if (!target) return null;
  const garment = g ? { name: g.name, regions: [...(regionsOf(g, cutFrom(g, "fb-test")) as string[]), ...more] } : null;
  const words = partWords(target, hit, garment, (w) => w[lang], (r) => regionLabel(r as FabricRegionId));
  return { target, ...words, at: { x: 0, y: 0 } };
};
const on = (garmentId: string, over: Partial<TapHit>): TapHit => ({ kind: "garment", garmentId, layer: "cloth", zones: [], ...over });

/* desktop's rows for each garment, as its panel has them */
const ROWS: Record<string, { cut: string[]; extras: string[] }> = {
  "female-dress": { cut: ["neckline", "sleeve", "skirt", "waist"], extras: ["collar", "stripes", "tie", "buttons", "belt", "pockets", "buttonColor", "cuff"] },
  "female-trousers": { cut: ["waist", "leg"], extras: ["belt", "pockets"] },
  "female-jacket": { cut: ["sleeve"], extras: ["buttons", "pockets"] },
  "male-thobe": { cut: ["sleeve", "front"], extras: ["collar", "stripes", "buttons", "pockets", "cuff"] },
  "male-trousers": { cut: ["waist", "leg"], extras: ["belt", "pockets"] },
};

/** What the click does on `group`, and the words it shows: the part's name, and on «الأقمشة» its cloth's. */
const click = (hit: TapHit | null, group: PanelGroup, lang: Lang, more: string[] = []) => {
  const tap = clickOn(hit, lang, more);
  const todo = clickTodo(tap, group);
  const row = todo?.kind === "design" ? rowFor(todo.open, ROWS[todo.garmentId]) : null;
  return { name: tap?.name ?? null, todo, row };
};
const both = (f: (lang: Lang) => void) => (["ar", "en"] as const).forEach(f);

describe("a click on her figure, on desktop", () => {
  it("the sleeve opens «الكم» in «القصّة» — the sleeve told from the top it is cut with by the arm", () => {
    const hit = on("female-dress", { region: "top", zones: ["upperArm", "torso"] });
    both((lang) => {
      const c = click(hit, "cut", lang);
      expect(c.row).toEqual({ group: "cut", id: "sleeve" });
      expect(c.name).toBe({ ar: "الكم", en: "Sleeve" }[lang]);
    });
  });

  it("the top opens «فتحة الرقبة»", () => {
    both((lang) => {
      const c = click(on("female-dress", { region: "top", zones: ["torso"] }), "cut", lang);
      expect(c.row).toEqual({ group: "cut", id: "neckline" });
      expect(c.name).toBe({ ar: "الأعلى", en: "Top" }[lang]);
    });
  });

  it("the skirt opens its shape and length, from «الإضافات» too", () => {
    both((lang) => {
      for (const group of ["cut", "extras"] as const) {
        const c = click(on("female-dress", { region: "bottom", zones: ["thigh"] }), group, lang);
        expect(c.row).toEqual({ group: "cut", id: "skirt" });
        expect(c.name).toBe({ ar: "التنورة", en: "Skirt" }[lang]);
      }
    });
  });

  it("her trousers open their shape and length", () => {
    both((lang) => {
      const c = click(on("female-trousers", { region: "body", zones: ["calf"] }), "cut", lang);
      expect(c.row).toEqual({ group: "cut", id: "leg" });
      expect(c.name).toBe({ ar: "بنطلون", en: "Trousers" }[lang]);
    });
  });

  it("a belt, a tie and a collar open their own, in «الإضافات», from «القصّة»", () => {
    both((lang) => {
      const belt = click(on("female-dress", { layer: "belt", region: "top", zones: ["torso"] }), "cut", lang, ["belt"]);
      expect(belt.row).toEqual({ group: "extras", id: "belt" });
      expect(belt.name).toBe({ ar: "الحزام", en: "Belt" }[lang]);
      const tie = click(on("female-dress", { layer: "tie", region: "tie", zones: ["torso"] }), "cut", lang, ["tie"]);
      expect(tie.row).toEqual({ group: "extras", id: "tie" });
      expect(tie.name).toBe({ ar: "الربطة", en: "Tie" }[lang]);
      const collar = click(on("female-dress", { layer: "collar", region: "collar", zones: ["neck"] }), "cut", lang, ["collar"]);
      expect(collar.row).toEqual({ group: "extras", id: "collar" });
      expect(collar.name).toBe({ ar: "الياقة", en: "Collar" }[lang]);
    });
  });

  it("a cuff opens its own, and the placket the buttons", () => {
    both((lang) => {
      const cuff = click(on("female-dress", { layer: "cuffs", zones: ["forearm"] }), "cut", lang, ["cuff"]);
      expect(cuff.row).toEqual({ group: "extras", id: "cuff" });
      expect(cuff.name).toBe({ ar: "الكبك", en: "Cuff" }[lang]);
      const placket = click(on("female-dress", { region: "placket", zones: ["torso"] }), "cut", lang, ["placket"]);
      expect(placket.row).toEqual({ group: "extras", id: "buttons" });
      expect(placket.name).toBe({ ar: "شريط الأزرار", en: "Placket" }[lang]);
    });
  });

  it("her jacket, wherever it is clicked, opens the jacket's own", () => {
    both((lang) => {
      for (const zones of [["upperArm"], ["torso"]] as const) {
        const c = click(on("female-jacket", { region: "body", zones: [...zones] }), "cut", lang);
        expect(c.todo).toEqual({ kind: "design", garmentId: "female-jacket", open: { kind: "custom" } });
        expect(c.row).toBeNull();
        expect(c.name).toBe({ ar: "جاكيت", en: "Jacket" }[lang]);
      }
    });
  });

  it("on «الأقمشة» a part chooses its cloth, and says which — «قماش الأعلى» for the sleeve", () => {
    both((lang) => {
      const sleeve = click(on("female-dress", { region: "top", zones: ["upperArm"] }), "fabrics", lang);
      expect(sleeve.todo).toEqual({ kind: "cloth", garmentId: "female-dress", region: "top", label: { ar: "قماش الأعلى", en: "Top fabric" }[lang] });
      const skirt = click(on("female-dress", { region: "bottom", zones: ["thigh"] }), "fabrics", lang);
      expect(skirt.todo).toEqual({ kind: "cloth", garmentId: "female-dress", region: "bottom", label: { ar: "قماش الأسفل", en: "Bottom fabric" }[lang] });
      const jacket = click(on("female-jacket", { region: "body", zones: ["torso"] }), "fabrics", lang);
      /* the jacket is cut in more than one cloth: its body's named, as the phone's bubble names it */
      expect(jacket.todo).toEqual({ kind: "cloth", garmentId: "female-jacket", region: "body", label: { ar: "قماش الجسم", en: "Body fabric" }[lang] });
    });
  });

  it("the skin points to the skin tone, on every group", () => {
    both((lang) => {
      for (const group of ["cut", "extras", "fabrics"] as const) {
        const c = click({ kind: "skin", zones: ["head"] }, group, lang);
        expect(c.todo).toEqual({ kind: "skin" });
        expect(c.name).toBe({ ar: "البشرة", en: "Skin" }[lang]);
      }
    });
  });

  it("the empty background does nothing", () => {
    for (const group of ["cut", "extras", "fabrics"] as const) expect(click(null, group, "ar")).toEqual({ name: null, todo: null, row: null });
  });
});

describe("a click on his figure, on desktop", () => {
  it("his sleeve opens «الكم»", () => {
    both((lang) => {
      const c = click(on("male-thobe", { region: "body", zones: ["forearm"] }), "cut", lang);
      expect(c.row).toEqual({ group: "cut", id: "sleeve" });
      expect(c.name).toBe({ ar: "الكم", en: "Sleeve" }[lang]);
    });
  });

  it("the thobe's top, with no neckline of its own, opens its collar", () => {
    both((lang) => {
      const c = click(on("male-thobe", { region: "body", zones: ["torso"] }), "cut", lang);
      expect(c.row).toEqual({ group: "extras", id: "collar" });
      expect(c.name).toBe({ ar: "ثوب", en: "Thobe" }[lang]);
    });
  });

  it("his collar opens «الياقة», and the thobe's placket its buttons", () => {
    both((lang) => {
      const collar = click(on("male-thobe", { layer: "collar", region: "collar", zones: ["neck"] }), "cut", lang);
      expect(collar.row).toEqual({ group: "extras", id: "collar" });
      expect(collar.name).toBe({ ar: "الياقة", en: "Collar" }[lang]);
      const placket = click(on("male-thobe", { region: "placket", zones: ["torso"] }), "cut", lang);
      expect(placket.row).toEqual({ group: "extras", id: "buttons" });
      expect(placket.name).toBe({ ar: "شريط الأزرار", en: "Placket" }[lang]);
    });
  });

  it("the thobe below the waist, with no skirt or legs of its own, opens the thobe's own", () => {
    both((lang) => {
      const c = click(on("male-thobe", { region: "body", zones: ["thigh", "knee"] }), "cut", lang);
      expect(c.todo).toEqual({ kind: "design", garmentId: "male-thobe", open: { kind: "part", ids: ["skirt", "leg"] } });
      expect(c.row).toBeNull();
      expect(c.name).toBe({ ar: "ثوب", en: "Thobe" }[lang]);
    });
  });

  it("his trousers open their shape and length", () => {
    both((lang) => {
      const c = click(on("male-trousers", { region: "body", zones: ["knee"] }), "extras", lang);
      expect(c.row).toEqual({ group: "cut", id: "leg" });
      expect(c.name).toBe({ ar: "بنطلون", en: "Trousers" }[lang]);
    });
  });

  it("on «الأقمشة» his sleeve chooses the thobe's body cloth, and says so", () => {
    both((lang) => {
      const c = click(on("male-thobe", { region: "body", zones: ["upperArm"] }), "fabrics", lang);
      expect(c.todo).toEqual({ kind: "cloth", garmentId: "male-thobe", region: "body", label: { ar: "قماش الجسم", en: "Body fabric" }[lang] });
    });
  });

  it("his skin points to the skin tone", () => {
    both((lang) => {
      const c = click({ kind: "skin", zones: ["forearm"] }, "fabrics", lang);
      expect(c.todo).toEqual({ kind: "skin" });
      expect(c.name).toBe({ ar: "البشرة", en: "Skin" }[lang]);
    });
  });
});

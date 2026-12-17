import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { garmentById } from "@/lib/data/garments";
import { waistsFor } from "@/lib/data/skirts";
import {
  beltOf,
  buttonsOf,
  choiceOf,
  cutFrom,
  onePiece,
  onePieceOffered,
  regionsOf,
  setBelt,
  setNeckline,
  setSkirt,
  setSleeve,
  setStripeEdges,
  setStripes,
  skirtOf,
  tiePlacesOf,
  wear,
  withCloth,
  yokeUnder,
  yokeWorn,
} from "@/lib/garments/outfit";
import { ONE_PIECE_CUTS, ONE_PIECE_SHAPES, WAISTS, YOKE_CUTS, YOKE_SLEEVES, onePieceFits } from "@/lib/garments/skirts";
import { bodiceFor, dressStripes, seamAt } from "@/lib/garments/art/female/dressCut";
import { dressFront, skirtFolds } from "@/lib/garments/art/female/dress";
import { BUST } from "@/lib/garments/art/female/yoke";
import { designPayload, readDesign } from "@/lib/share/designLink";
import { DEFAULT_SKIN_TONE } from "@/lib/data/skinTones";
import type { Outfit, SkirtChoice, WaistId, WornGarment } from "@/types";

/*
  A dress in one piece, «بدون قصّة»: no seam, the cloth hanging from her
  shoulders to its hem as an abaya's does — see `onePieceFits`. Offered where
  a seam above the bust is, on the shapes that hang from her shoulders.
*/

const dress = garmentById("female-dress")!;
const worn = (skirt: Partial<SkirtChoice> = {}, neckline = "female-round-neckline", sleeve = { type: "bishop", length: "long" }): WornGarment[] => {
  let w = wear([], cutFrom(dress, "fb-yellow-floral-cotton"));
  w = setNeckline(w, dress.id, neckline);
  w = setSleeve(w, dress.id, sleeve as never);
  return setSkirt(w, dress.id, { shape: "aline", length: "maxi", waist: "none", ...skirt } as SkirtChoice);
};
/** The runs of a stitch path lying level along a row, all of each within `near` of it. */
const levelAt = (stitch: string, row: number, near = 10) =>
  stitch.split(/(?=M)/).filter((run) => {
    const ys = (run.match(/-?\d+(\.\d+)?/g) ?? []).map(Number).filter((_, i) => i % 2 === 1);
    return ys.length > 0 && ys.every((y) => Math.abs(y - row) <= near);
  });

describe("a dress in one piece", () => {
  it("is the fifth waist in the row, last, named «بدون قصّة»", () => {
    expect(WAISTS).toEqual(["yoke", "empire", "natural", "dropped", "none"]);
    expect(waistsFor(dress).map((w) => w.id)).toEqual(["yoke", "empire", "natural", "dropped", "none"]);
    expect(waistsFor(dress).at(-1)!.name).toEqual({ en: "No seam", ar: "بدون قصّة" });
    /* only on a dress that takes a seam above the bust */
    for (const id of ["female-skirt", "female-jacket"]) {
      const g = garmentById(id);
      if (g?.skirt) expect(waistsFor(g).map((w) => w.id), id).not.toContain("none");
    }
  });

  it("is offered on the necks a seam above the bust is and a keyhole, with its sleeves, with an A-line, a half circle or a circle, and nowhere else", () => {
    expect([...ONE_PIECE_SHAPES]).toEqual(["aline", "flared", "circle"]);
    expect([...ONE_PIECE_CUTS].sort()).toEqual([...YOKE_CUTS, "keyhole"].sort());
    for (const cut of ONE_PIECE_CUTS)
      for (const type of YOKE_SLEEVES)
        for (const shape of ONE_PIECE_SHAPES) expect(onePieceFits(cut, { type, length: "short" }, shape), `${cut} ${type} ${shape}`).toBe(true);
    for (const shape of ["gathered", "pencil", "pleated", "tiered", "mermaid"] as const) expect(onePieceFits("round", { type: "set-in", length: "short" }, shape)).toBe(false);
    /* a V's point is below the row its skirt hangs from — not drawn there yet */
    expect(onePieceFits("v", { type: "set-in", length: "short" }, "aline")).toBe(false);
    expect(onePieceFits("keyhole", { type: "set-in", length: "sleeveless" }, "flared")).toBe(true);
    expect(onePieceFits("round", { type: "kimono", length: "short" }, "aline")).toBe(false);
    expect(onePieceFits("round", { type: "set-in", length: "sleeveless" }, "flared")).toBe(true);
    /* «كلوش» too: it hangs from her underarm as cloth, straight to its hem — see `NOT_HUNG` */
    expect(onePieceFits("round", { type: "set-in", length: "sleeveless" }, "circle")).toBe(true);

    const fits = worn();
    expect(onePieceOffered(fits[0])).toBe(true);
    expect(skirtOf(fits[0])).toEqual({ shape: "aline", length: "maxi", waist: "none" });
    expect(onePiece(fits[0])).toBe(true);
    /* where it cannot be cut so, the dress is sewn under the bust — and what was asked for is kept, to come back */
    const gathered = worn({ shape: "gathered" });
    expect(onePieceOffered(gathered[0])).toBe(false);
    expect(skirtOf(gathered[0])?.waist).toBe("empire");
    expect(gathered[0].skirt?.waist).toBe("none");
    const v = worn({}, "female-v-neckline");
    expect(skirtOf(v[0])?.waist).toBe("empire");
    expect(skirtOf(setNeckline(v, dress.id, "female-round-neckline")[0])?.waist).toBe("none");
  });

  it("is one part, of one cloth: its skirt cut with its top", () => {
    const w = worn()[0];
    expect(regionsOf(dress, w)).not.toContain("bottom");
    expect(regionsOf(dress, w)).toContain("top");
    const blue = withCloth(w, "top", "fb-royal-blue");
    expect(blue.fabrics.top).toBe("fb-royal-blue");
    expect(blue.fabrics.bottom).toBe("fb-royal-blue");
    /* sewn at a seam, the two are cut apart again */
    const sewn = setSkirt([w], dress.id, { shape: "aline", length: "maxi", waist: "natural" })[0];
    expect(regionsOf(dress, sewn)).toContain("bottom");
    expect(withCloth(sewn, "top", "fb-royal-blue").fabrics.bottom).toBe(w.fabrics.bottom);
  });

  it("is drawn as one piece: its body and its skirt one outline in the top's cloth, no seam stitched or folded across her", () => {
    for (const shape of ONE_PIECE_SHAPES)
      for (const sleeve of [{ type: "bishop", length: "long" }, { type: "set-in", length: "sleeveless" }]) {
        const what = `${shape} · ${sleeve.type} ${sleeve.length}`;
        const bottom = dressFront.cut!(choiceOf(worn({ shape }, "female-round-neckline", sleeve)[0])).bottom!;
        expect(bottom.cloth, what).toBe("top");
        const markup = renderToStaticMarkup(<svg>{bottom.shape("url(#cloth)")}</svg>);
        expect(markup.match(/<path/g)?.length, what).toBe(1);
        expect(levelAt(bottom.stitch ?? "", seamAt("none")), what).toEqual([]);
      }
    /* sewn above the bust, the same dress has its seam, stitched */
    const yoke = dressFront.cut!(choiceOf(worn({ waist: "yoke" })[0])).bottom!;
    expect(yoke.cloth).toBeUndefined();
  });

  it("has no band of light and shadow over the bust: with no seam it would read as one — only its fall from the shoulders", () => {
    for (const shape of ONE_PIECE_SHAPES) {
      const above = skirtFolds(undefined, { shape, length: "maxi", waist: "yoke" });
      const whole = skirtFolds(undefined, { shape, length: "maxi", waist: "none" });
      /* sewn above the bust, the cloth falls over it from the seam, as it did: lit on the bust, shadowed under it — first of its folds, one over each side */
      const overBust = above.slice(0, BUST.points.length);
      for (const fold of overBust) expect(whole, shape).not.toContainEqual(fold);
    }
  });

  it("draws a square neck as above the bust: shallower, with room under it for stripes", () => {
    const sleeve = { type: "puff", length: "short" } as const;
    const ys = (d: string) => d.split(/[^0-9.-]+/).filter(Boolean).map(Number).filter((_, i) => i % 2 === 1);
    const foot = (waist: WaistId) => Math.max(...ys(bodiceFor("square", sleeve, waist).cut.edge));
    expect(foot("none")).toBe(foot("yoke"));
    expect(foot("none")).toBeLessThan(foot("natural"));
  });

  it("carries the stripes along its neck: sewn on its body, they are drawn with it", () => {
    const striped = setStripeEdges(setStripes(worn(), dress.id, "three", "fb-royal-blue"), dress.id, ["neckline"]);
    const laid = dressStripes(choiceOf(striped[0]));
    expect(laid.bottom.length).toBeGreaterThan(0);
    expect(laid.top.filter((s) => s.piece === 0)).toEqual([]);
    /* sewn at a seam, they are the bodice's */
    const sewn = dressStripes(choiceOf(setSkirt(striped, dress.id, { shape: "aline", length: "maxi", waist: "natural" })[0]));
    expect(sewn.top.length).toBe(laid.bottom.length);
    expect(sewn.bottom).toEqual([]);
  });

  it("takes no belt, no buttons and no tie on a belt yet", () => {
    const belted = setBelt(worn(), dress.id, "self");
    expect(beltOf(belted[0])).toBe("none");
    expect(buttonsOf(belted[0])).toBeUndefined();
    expect(tiePlacesOf(belted[0]).filter((p) => p.startsWith("belt"))).toEqual([]);
  });

  it("is not worn under a jacket, for now — the dress is sewn under the bust there — but is under an abaya", () => {
    const whole = worn();
    const jacket = wear(whole, cutFrom(garmentById("female-jacket")!, "fb-black-crepe"));
    expect(yokeUnder(jacket)).toBe(false);
    expect(skirtOf(yokeWorn(jacket).find((w) => w.garmentId === dress.id)!)?.waist).toBe("empire");
    expect(jacket.find((w) => w.garmentId === dress.id)!.skirt?.waist).toBe("none");
    const abaya = wear(whole, cutFrom(garmentById("female-abaya")!, "fb-black-crepe"));
    expect(yokeUnder(abaya)).toBe(true);
    expect(skirtOf(yokeWorn(abaya).find((w) => w.garmentId === dress.id)!)?.waist).toBe("none");
  });

  it("is sent in a share link and opened again as it was", () => {
    const sent: Outfit = { bodyType: "female", skinTone: DEFAULT_SKIN_TONE, direction: 0, worn: worn({ shape: "flared", length: "midi" }) };
    const read = readDesign(designPayload(sent, "fb-yellow-floral-cotton"), "fb-yellow-floral-cotton");
    expect(read.skipped).toBe(0);
    expect(skirtOf(read.design!.worn[0])).toEqual({ shape: "flared", length: "midi", waist: "none" });
  });
});

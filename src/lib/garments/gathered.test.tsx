import { describe, expect, it } from "vitest";
import { garmentById } from "@/lib/data/garments";
import { waistsFor } from "@/lib/data/skirts";
import { beltOf, buttonsOf, cutFrom, setBelt, setNeckline, setSkirt, setSleeve, skirtOf, tiePlacesOf, wear, yokeOffered, yokeUnder, yokeWorn } from "@/lib/garments/outfit";
import { SKIRT_LENGTHS, WAIST_DROP, YOKE_CUTS, YOKE_SLEEVES, fallOf, shapeLengths, yokeFits } from "@/lib/garments/skirts";
import type { Fold } from "@/lib/garments/folds";
import { renderToStaticMarkup } from "react-dom/server";
import { bodiceFor, covers, seamAt, skirtFor, yokeArmhole } from "@/lib/garments/art/female/dressCut";
import { dressFront, skirtFolds } from "@/lib/garments/art/female/dress";
import { BUST } from "@/lib/garments/art/female/yoke";
import { enclosesFor } from "@/lib/garments/art/female/abayaCut";
import { designPayload, readDesign } from "@/lib/share/designLink";
import { DEFAULT_SKIN_TONE } from "@/lib/data/skinTones";
import type { Outfit, SkirtChoice, WaistId, WornGarment } from "@/types";

/*
  A gathered skirt and a seam above the bust — see `gatheredFolds` and
  `yokeFits`. The print on a gathered skirt is laid whole, at its own size,
  and bends along its folds; it is never cut or resized.
*/

const WAISTS: WaistId[] = ["yoke", "empire", "natural", "dropped"];
const GATHERED: SkirtChoice[] = WAISTS.flatMap((waist) => SKIRT_LENGTHS.map((length) => ({ shape: "gathered" as const, length, waist })));

/** The folds as drawn, each once: `crisply` lays two over one ridge. */
const ridgesOf = (folds: Fold[]): Fold[] => [...new Map(folds.map((f) => [f.ridge, f])).values()];
const points = (d: string): [number, number][] => {
  const n = (d.match(/-?\d*\.?\d+/g) ?? []).map(Number);
  return Array.from({ length: n.length / 2 }, (_, i) => [n[2 * i], n[2 * i + 1]]);
};
/** How many folds cross a row. */
const crossing = (folds: Fold[], y: number) => folds.filter((f) => f.ridge[0][1] <= y && f.ridge[f.ridge.length - 1][1] >= y).length;

describe("gathered skirts", () => {
  it("lays its print whole, at its own size: one piece of cloth, bent a little along its gathers, never cut into faces or resized", () => {
    for (const skirt of GATHERED) {
      const bottom = dressFront.cut!({ skirt }).bottom!;
      const markup = renderToStaticMarkup(<svg>{bottom.shape("url(#cloth)")}</svg>);
      /* the cloth, once, as the skirt is cut — no piece of it moved or turned */
      expect(markup.match(/url\(#cloth\)/g)?.length, `${skirt.waist} ${skirt.length}`).toBe(1);
      expect(markup, `${skirt.waist} ${skirt.length}`).not.toMatch(/transform=/);
      /* moved only by its gathers, a little, as a tiered skirt's is */
      expect(bottom.surface?.gathers, `${skirt.waist} ${skirt.length}`).toBeTruthy();
    }
  });

  it("gathers as cloth gathers: many small folds at its seam, merging into fewer below, the main ones unevenly apart and deep to a hem uneven within each half", () => {
    const { waves = [], waveDepths = [] } = fallOf("gathered");
    /*
      its main folds where they reach the hem: not evenly apart and not alike
      in depth, but mirrored about her centre, as every outline is — the hem's
      waves sit where they do — so uneven within each half
    */
    const gaps = waves.slice(1).map((t, i) => t - waves[i]);
    expect(Math.max(...gaps) / Math.min(...gaps)).toBeGreaterThan(1.3);
    waves.forEach((t, i) => expect(t + waves[waves.length - 1 - i]).toBeCloseTo(1, 9));
    waveDepths.forEach((d, i) => expect(d).toBeCloseTo(waveDepths[waveDepths.length - 1 - i], 9));
    expect(Math.max(...waveDepths) / Math.min(...waveDepths)).toBeGreaterThan(1.6);
    for (const skirt of GATHERED) {
      const folds = ridgesOf(skirtFolds(undefined, skirt));
      const top = skirtFor(undefined, skirt).waistY;
      const hem = skirtFor(undefined, skirt).hemLeft[1];
      const [atSeam, below, low] = [crossing(folds, top + 8), crossing(folds, top + 130), crossing(folds, hem - 20)];
      expect(atSeam, `${skirt.waist} ${skirt.length} at its seam`).toBeGreaterThanOrEqual(20);
      expect(below, `${skirt.waist} ${skirt.length} lower`).toBeLessThan(atSeam / 2);
      /* the main folds reach the hem, every one */
      expect(low, `${skirt.waist} ${skirt.length} at its hem`).toBeGreaterThanOrEqual(waves.length);
      /* what is drawn inside the outline is not mirrored: a fold to the hem opens where it does, not where its mirror image's does */
      const opens = folds.filter((f) => f.ridge[f.ridge.length - 1][1] >= hem - 20).map((f) => f.ridge[0]);
      const mirrored = opens.filter(([x, y], i) => opens.some(([u, v], j) => j !== i && Math.abs(600 - u - x) < 2 && Math.abs(v - y) < 2));
      expect(mirrored.length, `${skirt.waist} ${skirt.length} mirrored inside`).toBeLessThan(opens.length / 2);
    }
  });

  it("draws its folds crisp — no blur — and small and narrow at its seam, so at a close look they are cloth, not a grey haze over the print", () => {
    for (const skirt of GATHERED) {
      const folds = skirtFolds(undefined, skirt);
      const top = skirtFor(undefined, skirt).waistY;
      expect(folds.length, `${skirt.waist} ${skirt.length}`).toBeGreaterThan(40);
      for (const f of folds) {
        expect(f.crisp, `${skirt.waist} ${skirt.length}`).toBe(true);
        /* within 3 cm of its seam, no flank wider than 3 units: small gathers, not bands */
        const n = f.ridge.length - 1;
        f.ridge.forEach(([, y], i) => {
          if (y <= top + 16) expect(f.width[0] + ((f.width[1] - f.width[0]) * i) / n, `${skirt.waist} ${skirt.length}`).toBeLessThanOrEqual(3);
        });
      }
      /* its folds unlike one another in depth, as gathers fall — alike, they read as pleats */
      const deep = ridgesOf(folds).map((f) => f.shadow);
      expect(Math.max(...deep) / Math.min(...deep), `${skirt.waist} ${skirt.length}`).toBeGreaterThan(3);
    }
  });

  it("waves at its hem unevenly, under its main folds, and only ever down: its corners stay on their row", () => {
    for (const skirt of GATHERED) {
      const sk = skirtFor(undefined, skirt);
      const [first, last] = [sk.hem[0], sk.hem[sk.hem.length - 1]];
      expect(Math.abs(first[1] - sk.hemLeft[1]), `${skirt.waist} ${skirt.length}`).toBeLessThan(0.5);
      expect(Math.abs(last[1] - sk.hemLeft[1]), `${skirt.waist} ${skirt.length}`).toBeLessThan(0.5);
      /* and nowhere above the row its corners are on, but where its own sag lifts the middle: it waves down */
      expect(sk.hem.every(([, y]) => y >= sk.hemLeft[1] - 0.5), `${skirt.waist} ${skirt.length}`).toBe(true);
    }
  });
});

describe("a seam above the bust", () => {
  const dress = garmentById("female-dress")!;
  const worn = (neckline: string, sleeve: { type: string; length: string }): WornGarment[] => {
    let w = wear([], cutFrom(dress, "fb-yellow-floral-cotton"));
    w = setNeckline(w, dress.id, neckline);
    w = setSleeve(w, dress.id, sleeve as never);
    return setSkirt(w, dress.id, { shape: "gathered", length: "maxi", waist: "yoke" });
  };

  it("is sewn above the apex of her bust, at her underarm", () => {
    expect(seamAt("yoke")).toBe(254);
    expect(seamAt("yoke")).toBeLessThan(BUST.points[0][1]);
    expect(WAIST_DROP.yoke).toBeLessThan(WAIST_DROP.empire);
  });

  it("is offered on a crew, high, boat or square neck, with a sleeve set into an armhole or none, and nowhere else", () => {
    expect([...YOKE_CUTS].sort()).toEqual(["boat", "high", "round", "square"]);
    for (const cut of YOKE_CUTS) for (const type of YOKE_SLEEVES) expect(yokeFits(cut, { type, length: "short" })).toBe(true);
    for (const cut of YOKE_CUTS) expect(yokeFits(cut, { type: "set-in", length: "sleeveless" })).toBe(true);
    for (const cut of ["v", "scoop", "sweetheart", "wrap", "cowl", "halter"]) expect(yokeFits(cut, { type: "set-in", length: "short" })).toBe(false);
    for (const cut of ["v", "scoop", "sweetheart"]) expect(yokeFits(cut, { type: "set-in", length: "sleeveless" })).toBe(false);
    for (const type of ["kimono", "dolman", "drop", "cap", "raglan"]) expect(yokeFits("round", { type, length: "short" })).toBe(false);
  });

  it("is always in the waist row, first, and where it cannot be sewn the dress falls back to under the bust", () => {
    /* and last, the dress in one piece — see onePiece.test.tsx */
    expect(waistsFor(dress).map((w) => w.id)).toEqual(["yoke", "empire", "natural", "dropped", "none"]);
    expect(waistsFor(dress).map((w) => w.name.ar)).toEqual(["فوق الصدر", "تحت الصدر", "طبيعي", "منخفض", "بدون قصّة"]);
    expect(waistsFor(dress).map((w) => w.name.en)).toEqual(["Above bust", "Under bust", "Natural", "Dropped", "No seam"]);
    const fits = worn("female-round-neckline", { type: "bishop", length: "long" });
    expect(yokeOffered(fits[0])).toBe(true);
    expect(skirtOf(fits[0])?.waist).toBe("yoke");
    /* under a V neck it is not offered — dimmed in the row — and the dress is sewn under the bust */
    const v = worn("female-v-neckline", { type: "bishop", length: "long" });
    expect(yokeOffered(v[0])).toBe(false);
    expect(skirtOf(v[0])?.waist).toBe("empire");
    /* asked for, it stays asked for: a neck that takes it brings it back */
    expect(v[0].skirt?.waist).toBe("yoke");
    expect(skirtOf(setNeckline(v, dress.id, "female-round-neckline")[0])?.waist).toBe("yoke");
  });

  it("works with no sleeve: the armhole runs on through the yoke and the skirt's top, and no corner of the skirt shows past it", () => {
    const sleeveless = worn("female-round-neckline", { type: "set-in", length: "sleeveless" });
    expect(yokeOffered(sleeveless[0])).toBe(true);
    expect(skirtOf(sleeveless[0])?.waist).toBe("yoke");
    const sleeve = { type: "set-in", length: "sleeveless" } as const;
    for (const cut of YOKE_CUTS) {
      const armhole = yokeArmhole(cut as never, sleeve, "yoke")!;
      expect(armhole, cut).toBeDefined();
      /* it ends at her underarm, on the seam */
      expect(armhole.at(-1)![1]).toBe(seamAt("yoke"));
      for (const skirt of GATHERED.filter((s) => s.waist === "yoke")) {
        const path = skirtFor(undefined, skirt, false, armhole).path;
        /* no cloth of the skirt outside the armhole, above the underarm */
        for (const [x, y] of armhole.filter(([, y]) => y > seamAt("yoke") - 8)) {
          expect(covers(path, x - 0.6, y), `${cut} ${skirt.length} ${x.toFixed(1)},${y.toFixed(1)}`).toBe(false);
        }
        /* and its folds start inside it: none on her arm */
        for (const f of skirtFolds(undefined, skirt, false, armhole)) {
          const [x, y] = f.ridge[0];
          expect(covers(path, x, y + 0.5) || y > seamAt("yoke"), `${cut} fold ${x.toFixed(1)},${y.toFixed(1)}`).toBe(true);
        }
      }
    }
    /* none with a sleeve, nor at any other seam */
    expect(yokeArmhole("round", { type: "set-in", length: "short" }, "yoke")).toBeUndefined();
    expect(yokeArmhole("round", sleeve, "empire")).toBeUndefined();
    /* her bare arm hangs in front of the skirt flaring from her underarm — see `armsBehind` */
    expect(dressFront.armsBehind!({ sleeve, skirt: { shape: "gathered", length: "maxi", waist: "yoke" } })).toBe(true);
    expect(dressFront.armsBehind!({ sleeve, skirt: { shape: "gathered", length: "maxi", waist: "empire" } })).toBe(false);
    expect(dressFront.armsBehind!({ sleeve, skirt: { shape: "gathered", length: "maxi", waist: "yoke" }, inside: { x: 236, y: 880 } })).toBe(false);
  });

  it("draws a square neck shallower on it, and the square exactly as it was at every other seam", () => {
    const sleeve = { type: "puff", length: "short" } as const;
    const foot = (waist: WaistId) => Math.max(...points(bodiceFor("square", sleeve, waist).cut.edge).map(([, y]) => y));
    /* a band of yoke under the square, above the seam: its foot 35 units over it, less the 3 its middle sags */
    expect(foot("yoke")).toBeLessThanOrEqual(seamAt("yoke") - 32);
    /* everywhere else the square's foot is where it always was: the same at every seam */
    expect(foot("empire")).toBe(foot("natural"));
    expect(foot("dropped")).toBe(foot("natural"));
    expect(foot("natural")).toBeGreaterThan(foot("yoke") + 10);
  });

  it("is not worn under a jacket, for now — the dress is sewn under the bust there — but is under an abaya", () => {
    const yoke = worn("female-round-neckline", { type: "bishop", length: "long" });
    const jacket = wear(yoke, cutFrom(garmentById("female-jacket")!, "fb-black-crepe"));
    expect(yokeUnder(jacket)).toBe(false);
    const sewn = yokeWorn(jacket).find((w) => w.garmentId === dress.id)!;
    expect(skirtOf(sewn)?.waist).toBe("empire");
    /* what was asked for stays in the outfit, to come back when the jacket is off */
    expect(jacket.find((w) => w.garmentId === dress.id)!.skirt?.waist).toBe("yoke");
    const abaya = wear(yoke, cutFrom(garmentById("female-abaya")!, "fb-black-crepe"));
    expect(yokeUnder(abaya)).toBe(true);
    expect(yokeWorn(abaya)).toBe(abaya);
    expect(skirtOf(yokeWorn(abaya).find((w) => w.garmentId === dress.id)!)?.waist).toBe("yoke");
  });

  it("comes out from under an abaya's hem no wider than it: a full skirt sewn this high is held inside the hem it ends at", () => {
    const hem = enclosesFor({ front: "open" }).hem;
    /* the widest the skirt's hem reaches below the abaya's, on its left: no more than the checker's step past the corner */
    const below = (skirt: SkirtChoice) => Math.min(...skirtFor(hem, skirt).hem.filter(([, y]) => y >= hem.y - 1.5).map(([x]) => x));
    let atHem = 0;
    for (const shape of dress.skirt!.shapes!)
      for (const length of shapeLengths(shape, dress.skirt!.lengths!)) {
        const skirt = { ...dress.skirt!.default, waist: "yoke" as WaistId, shape, length };
        if (Math.abs(skirtFor(hem, skirt).hemLeft[1] - hem.y) > 24) continue;
        atHem++;
        expect(below(skirt), `${shape} ${length}`).toBeGreaterThanOrEqual(hem.x - 2);
      }
    expect(atHem).toBeGreaterThan(0);
    /* the circle at maxi: drawn as it was sewn under the bust, its hem's curve stood 4 px out past the abaya's */
    const circle = { shape: "circle", length: "maxi", waist: "yoke" } as SkirtChoice;
    expect(below(circle)).toBeGreaterThanOrEqual(hem.x - 2);
    /*
      cut to hang as cloth, «كلوش» is as wide at every waist, and its hem's curve came out past the abaya's at her waist too,
      24 px: held there as well; one whose hem stays inside the abaya's — «نص كلوش» — is left as it is, as drawn with nothing over it
    */
    for (const waist of dress.skirt!.waists!) {
      expect(below({ ...circle, waist }), `circle ${waist}`).toBeGreaterThanOrEqual(hem.x - 2);
      const flared = { ...circle, shape: "flared", waist } as SkirtChoice;
      expect(skirtFor(hem, flared).path, `flared ${waist}`).toBe(skirtFor(undefined, flared).path);
    }
  });

  it("is sent in a share link and opened again as it was, gathered skirt and all", () => {
    const sent: Outfit = { bodyType: "female", skinTone: DEFAULT_SKIN_TONE, direction: 0, worn: worn("female-round-neckline", { type: "bishop", length: "long" }) };
    const read = readDesign(designPayload(sent, "fb-yellow-floral-cotton"), "fb-yellow-floral-cotton");
    expect(read.skipped).toBe(0);
    expect(skirtOf(read.design!.worn[0])).toEqual({ shape: "gathered", length: "maxi", waist: "yoke" });
  });

  it("takes no belt, no buttons and no tie on a belt yet: each would stop at its seam, high on her chest", () => {
    const yoke = setBelt(worn("female-round-neckline", { type: "bishop", length: "long" }), dress.id, "self");
    const empire = setSkirt(yoke, dress.id, { shape: "gathered", length: "maxi", waist: "empire" });
    /* the same dress sewn under the bust takes all three */
    expect(beltOf(empire[0])).toBeDefined();
    expect(buttonsOf(empire[0])).toBeDefined();
    expect(tiePlacesOf(empire[0]).filter((p) => p.startsWith("belt")).length).toBeGreaterThan(0);
    expect(beltOf(yoke[0])).toBeUndefined();
    expect(buttonsOf(yoke[0])).toBeUndefined();
    expect(tiePlacesOf(yoke[0]).filter((p) => p.startsWith("belt"))).toEqual([]);
    /* sleeveless too */
    const bare = setBelt(worn("female-round-neckline", { type: "set-in", length: "sleeveless" }), dress.id, "self");
    expect(beltOf(bare[0])).toBeUndefined();
    expect(tiePlacesOf(bare[0]).filter((p) => p.startsWith("belt"))).toEqual([]);
  });
});

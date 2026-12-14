import { describe, expect, it } from "vitest";
import { garmentById } from "@/lib/data/garments";
import { waistsFor } from "@/lib/data/skirts";
import { beltOf, buttonsOf, cutFrom, setBelt, setNeckline, setSkirt, setSleeve, skirtOf, tiePlacesOf, wear, yokeOffered, yokeUnder, yokeWorn } from "@/lib/garments/outfit";
import { SKIRT_LENGTHS, WAIST_DROP, YOKE_CUTS, YOKE_SLEEVES, shapeLengths, yokeFits } from "@/lib/garments/skirts";
import { bodiceFor, covers, seamAt, skirtFor, yokeArmhole } from "@/lib/garments/art/female/dressCut";
import { dressFront, facesOf, gatheredOf, skirtFolds } from "@/lib/garments/art/female/dress";
import { BUST } from "@/lib/garments/art/female/yoke";
import { enclosesFor } from "@/lib/garments/art/female/abayaCut";
import { designPayload, readDesign } from "@/lib/share/designLink";
import { DEFAULT_SKIN_TONE } from "@/lib/data/skinTones";
import type { Outfit, SkirtChoice, WaistId, WornGarment } from "@/types";

/*
  A gathered skirt and a seam above the bust — see `gatheredFaces` and
  `yokeFits`. The print on a gathered skirt is laid face by face between its
  folds: moved and turned, never resized, with what the folds hide skipped
  over rather than squeezed in.
*/

const WAISTS: WaistId[] = ["yoke", "empire", "natural", "dropped"];
const GATHERED: SkirtChoice[] = WAISTS.flatMap((waist) => SKIRT_LENGTHS.map((length) => ({ shape: "gathered" as const, length, waist })));

const numbers = (d: string) => (d.match(/-?\d*\.?\d+/g) ?? []).map(Number);
const points = (d: string): [number, number][] => {
  const n = numbers(d);
  return Array.from({ length: n.length / 2 }, (_, i) => [n[2 * i], n[2 * i + 1]]);
};

/** The face's transform as a matrix: translate · rotate · translate. */
function matrix(transform: string): [number, number, number, number] {
  const rotate = Number(/rotate\((-?[\d.]+)\)/.exec(transform)![1]);
  const r = (rotate * Math.PI) / 180;
  return [Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r)];
}

describe("gathered skirts", () => {
  it("lays the print on every face at its true size: moved and turned, never resized", () => {
    for (const skirt of GATHERED) {
      const faces = facesOf(undefined, skirt);
      expect(faces.length, `${skirt.waist} ${skirt.length}`).toBe(13);
      for (const f of faces) {
        /* only translate and rotate, and a rotation keeps every length */
        expect(f.transform).toMatch(/^translate\([-\d. ]+\) rotate\([-\d.]+\) translate\([-\d. ]+\)$/);
        const [a, b, c, d] = matrix(f.transform);
        expect(a * d - b * c).toBeCloseTo(1, 9);
        expect(Math.hypot(a, b)).toBeCloseTo(1, 9);
        /* turned no further than its fold leans: under 20° */
        expect(Math.abs(f.turn)).toBeLessThan(20);
        /* the face in the print's frame is the face on the figure, moved and turned: the same size */
        const [on, local] = [points(f.d), points(f.local)];
        expect(local.length).toBe(on.length);
        const len = (p: [number, number][], i: number, j: number) => Math.hypot(p[i][0] - p[j][0], p[i][1] - p[j][1]);
        expect(len(local, 0, local.length - 1)).toBeCloseTo(len(on, 0, on.length - 1), 0);
      }
      /* under a jacket or an open abaya none: what shows of it there lies whole, as any other skirt's print */
      expect(facesOf({ x: 236, y: 880 }, skirt), `${skirt.waist} ${skirt.length} inside`).toEqual([]);
    }
  });

  it("hides cloth at every fold — never stretches it — from its seam down to the maxi's hem, where it hangs spread", () => {
    for (const skirt of GATHERED) {
      const faces = facesOf(undefined, skirt);
      const spec = gatheredOf(undefined, skirt)!;
      expect(spec.ratio, `${skirt.waist}`).toBeGreaterThan(1.6);
      /* the cloth at each face's top corners, in the print's frame: the next face starts at or after where this one ends */
      for (let j = 0; j + 1 < faces.length; j++) {
        const right = points(faces[j].local).at(-1)!;
        const left = points(faces[j + 1].local)[0];
        const hidden = left[0] - right[0];
        expect(hidden, `${skirt.waist} ${skirt.length} fold ${j}`).toBeGreaterThan(0);
      }
    }
  });

  it("keeps every face inside the skirt's own outline, corners and the edges between them", () => {
    for (const skirt of GATHERED) {
      const path = skirtFor(undefined, skirt).path;
      for (const f of facesOf(undefined, skirt)) {
        const pts = points(f.d);
        /* each corner, and a point every 2 units along each edge to the next */
        const along = pts.flatMap(([x0, y0], i) => {
          const [x1, y1] = pts[(i + 1) % pts.length];
          const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 2));
          return Array.from({ length: n }, (_, k): [number, number] => [x0 + ((x1 - x0) * k) / n, y0 + ((y1 - y0) * k) / n]);
        });
        for (const [x, y] of along) expect(covers(path, x, y), `${skirt.waist} ${skirt.length} ${x.toFixed(1)},${y.toFixed(1)}`).toBe(true);
      }
    }
  });

  it("draws its folds small and crisp — no blur, narrow — so at a close look they are cloth, not a grey haze over the print", () => {
    for (const skirt of GATHERED) {
      const folds = skirtFolds(undefined, skirt);
      const top = seamAt(skirt.waist) - 8;
      expect(folds.length, `${skirt.waist} ${skirt.length}`).toBeGreaterThan(40);
      /* every fold within 32 cm of its seam crisp and narrow; the soft drape lower down only */
      for (const f of folds) {
        if (f.crisp) expect(Math.max(...f.width), `${skirt.waist} ${skirt.length}`).toBeLessThanOrEqual(4.4);
        else expect(Math.min(...f.ridge.map(([, y]) => y)), `${skirt.waist} ${skirt.length}`).toBeGreaterThanOrEqual(top + 170);
      }
      /* and its valleys unlike one another, as gathers fall — alike, they read as pleats */
      const deep = folds.filter((f) => f.crisp && f.ridge.length > 3).map((f) => f.shadow);
      expect(Math.max(...deep) / Math.min(...deep), `${skirt.waist} ${skirt.length}`).toBeGreaterThan(3);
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
    expect(waistsFor(dress).map((w) => w.id)).toEqual(["yoke", "empire", "natural", "dropped"]);
    expect(waistsFor(dress).map((w) => w.name.ar)).toEqual(["فوق الصدر", "تحت الصدر", "طبيعي", "منخفض"]);
    expect(waistsFor(dress).map((w) => w.name.en)).toEqual(["Above bust", "Under bust", "Natural", "Dropped"]);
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
        /* and its faces inside it */
        for (const f of facesOf(undefined, skirt, false, armhole)) {
          for (const [x, y] of points(f.d)) expect(covers(path, x, y) || y > seamAt("yoke"), `${cut} face ${x.toFixed(1)},${y.toFixed(1)}`).toBe(true);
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
    /* and only there: sewn anywhere else, one ending at its hem is left as it is — as it was drawn with nothing over it */
    for (const waist of dress.skirt!.waists!) expect(skirtFor(hem, { ...circle, waist }).path).toBe(skirtFor(undefined, { ...circle, waist }).path);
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

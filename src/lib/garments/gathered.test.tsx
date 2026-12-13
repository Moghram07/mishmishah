import { describe, expect, it } from "vitest";
import { garmentById } from "@/lib/data/garments";
import { waistsFor } from "@/lib/data/skirts";
import { beltOf, buttonsOf, cutFrom, setNeckline, setSkirt, setSleeve, skirtOf, wear, yokeOffered } from "@/lib/garments/outfit";
import { SKIRT_LENGTHS, WAIST_DROP, YOKE_CUTS, YOKE_SLEEVES, yokeFits } from "@/lib/garments/skirts";
import { covers, seamAt, skirtFor } from "@/lib/garments/art/female/dressCut";
import { facesOf, gatheredOf } from "@/lib/garments/art/female/dress";
import { BUST } from "@/lib/garments/art/female/yoke";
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

  it("is offered on a crew, high or boat neck with a sleeve set into an armhole, and nowhere else", () => {
    for (const cut of YOKE_CUTS) for (const type of YOKE_SLEEVES) expect(yokeFits(cut, { type, length: "short" })).toBe(true);
    for (const cut of ["v", "scoop", "square", "sweetheart", "wrap", "cowl", "halter"]) expect(yokeFits(cut, { type: "set-in", length: "short" })).toBe(false);
    for (const type of ["kimono", "dolman", "drop", "cap", "raglan"]) expect(yokeFits("round", { type, length: "short" })).toBe(false);
    expect(yokeFits("round", { type: "set-in", length: "sleeveless" })).toBe(false);
  });

  it("shows in the waist row first, only where it fits, and falls back to the empire where it does not", () => {
    const fits = worn("female-round-neckline", { type: "bishop", length: "long" });
    expect(yokeOffered(fits[0])).toBe(true);
    expect(skirtOf(fits[0])?.waist).toBe("yoke");
    expect(waistsFor(dress, true).map((w) => w.id)).toEqual(["yoke", "empire", "natural", "dropped"]);
    expect(waistsFor(dress, true)[0].name.ar).toBe("فوق الصدر");
    const v = worn("female-v-neckline", { type: "bishop", length: "long" });
    expect(yokeOffered(v[0])).toBe(false);
    expect(skirtOf(v[0])?.waist).toBe("empire");
    expect(waistsFor(dress, false).map((w) => w.id)).toEqual(["empire", "natural", "dropped"]);
  });

  it("is sent in a share link and opened again as it was, gathered skirt and all", () => {
    const sent: Outfit = { bodyType: "female", skinTone: DEFAULT_SKIN_TONE, direction: 0, worn: worn("female-round-neckline", { type: "bishop", length: "long" }) };
    const read = readDesign(designPayload(sent, "fb-yellow-floral-cotton"), "fb-yellow-floral-cotton");
    expect(read.skipped).toBe(0);
    expect(skirtOf(read.design!.worn[0])).toEqual({ shape: "gathered", length: "maxi", waist: "yoke" });
  });

  it("takes no belt and no buttons yet: both would stop at its seam, high on her chest", () => {
    const yoke = worn("female-round-neckline", { type: "bishop", length: "long" });
    const empire = setSkirt(yoke, dress.id, { shape: "gathered", length: "maxi", waist: "empire" });
    /* the same dress sewn under the bust takes both */
    expect(beltOf(empire[0])).toBeDefined();
    expect(buttonsOf(empire[0])).toBeDefined();
    expect(beltOf(yoke[0])).toBeUndefined();
    expect(buttonsOf(yoke[0])).toBeUndefined();
  });
});

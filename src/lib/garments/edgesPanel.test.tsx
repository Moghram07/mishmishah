import { describe, expect, it } from "vitest";
import { garmentById } from "@/lib/data/garments";
import { fabricById } from "@/lib/data/fabrics";
import { necklinesForGarment } from "@/lib/data/necklines";
import { sleeveCuffsFor, sleeveLengthsFor, sleeveTypesFor } from "@/lib/data/sleeves";
import { skirtLengthsFor, skirtShapesFor, waistsFor } from "@/lib/data/skirts";
import { buttonsFor } from "@/lib/data/closures";
import { DRESS_EDGE_SPECS, DRESS_POINT_SPEC, dressEdges, dressPoints } from "./art/female/dressCut";
import { STRIPES, ringsOf, stripesAlong } from "./stripes";
import { choiceOf, collarsFitting, cutFrom, necklineOf, setButtons, setCollar, setNeckline, setSkirt, setSleeve, wear } from "./outfit";
import type { SleeveTypeId, WornGarment } from "@/types";
import type { Pt } from "./fit";

const dress = garmentById("female-dress")!;

/** The farthest any point of one set of rows lies from the matching row of the other — infinite if they differ in number. */
function rowsApart(a: { d: string }[], b: { d: string }[]): number {
  if (a.length !== b.length) return Infinity;
  const toLine = (p: Pt, q: Pt[]) =>
    Math.min(
      ...q.map((x, i) => {
        const y = q[(i + 1) % q.length];
        const [dx, dy] = [y[0] - x[0], y[1] - x[1]];
        const t = Math.max(0, Math.min(1, ((p[0] - x[0]) * dx + (p[1] - x[1]) * dy) / (dx * dx + dy * dy || 1e-9)));
        return Math.hypot(p[0] - x[0] - t * dx, p[1] - x[1] - t * dy);
      })
    );
  let m = 0;
  a.forEach((row, i) => {
    const [p, q] = [ringsOf(row.d)[0] ?? [], ringsOf(b[i].d)[0] ?? []];
    for (const x of p) m = Math.max(m, toLine(x, q));
    for (const x of q) m = Math.max(m, toLine(x, p));
  });
  return m;
}

/** A seeded random number in [0, 1): the same outfits every run. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The dress's edges shaped by nothing they do not declare, on dresses made in
 * the panel's own way: split from edges.test.tsx on 2027-01-02, what it checks
 * unchanged.
 */

describe("the dress's edges", () => {
  it("are shaped by nothing they do not declare, on dresses made in the panel's own way", () => {
    const linen = fabricById("fb-apricot-linen")!;
    const next = rng(18);
    const pick = <T,>(list: readonly T[]): T => list[Math.floor(next() * list.length)];
    const one = (worn: WornGarment[]) => worn.find((w) => w.garmentId === dress.id)!;
    let compared = 0;
    for (let n = 0; n < 40; n++) {
      /* each choice the panel would offer, as the panel offers it */
      let worn = setNeckline(wear([], cutFrom(dress, linen.id)), dress.id, pick(necklinesForGarment(dress)).id);
      const neckline = necklineOf(one(worn));
      const types = sleeveTypesFor(dress, neckline);
      const type: SleeveTypeId = types.length ? pick(types) : "set-in";
      const length = pick(sleeveLengthsFor(type, neckline, dress));
      const cuffs = sleeveCuffsFor(dress, { type, length });
      worn = setSleeve(worn, dress.id, { type, length, ...(cuffs.length ? { cuff: pick(cuffs) } : {}) });
      const shape = pick(skirtShapesFor(dress)).id;
      worn = setSkirt(worn, dress.id, { shape, length: pick(skirtLengthsFor(dress, shape)).id, waist: pick(waistsFor(dress)).id });
      const buttons = buttonsFor(dress, neckline?.cut, shape);
      if (buttons.length) worn = setButtons(worn, dress.id, pick(buttons).id);
      const collars = collarsFitting(dress, one(worn));
      if (collars.length && next() < 0.5) worn = setCollar(worn, dress.id, pick(collars).id);
      const choice = choiceOf(one(worn));
      const full = dressEdges(choice);
      for (const spec of DRESS_EDGE_SPECS) {
        const mine = full.filter((e) => e.kind === spec.kind);
        const declared = dressEdges(spec.choiceFor(spec.shapedBy(choice))).filter((e) => e.kind === spec.kind);
        const what = `${spec.kind} of ${JSON.stringify(choice)}`;
        expect(declared.length, what).toBe(mine.length);
        mine.forEach((e, i) => {
          expect(declared[i].line, what).toEqual(e.line);
          expect(declared[i].room, what).toBe(e.room);
          /* the same rows, to a tenth of a centimetre: where a row is cut to its cloth, the cut is found to a few hundredths */
          expect(rowsApart(stripesAlong(declared[i], STRIPES.three), stripesAlong(e, STRIPES.three)), what).toBeLessThan(0.5);
          compared++;
        });
      }
      expect(dressPoints(choice)).toEqual(dressPoints(DRESS_POINT_SPEC.choiceFor(DRESS_POINT_SPEC.shapedBy(choice))));
    }
    expect(compared).toBeGreaterThan(60);
  }, 120_000);
});

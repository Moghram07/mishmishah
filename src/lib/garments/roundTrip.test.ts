import { describe, expect, it } from "vitest";
import { LOOKS } from "@/lib/data/looks";
import { garmentById, garmentsFor } from "@/lib/data/garments";
import { necklinesForGarment } from "@/lib/data/necklines";
import { DEFAULT_SKIN_TONE } from "@/lib/data/skinTones";
import { designPayload } from "@/lib/share/designLink";
import { wearWhole } from "@/lib/visualizer/fabricParts";
import { lookIn } from "@/lib/visualizer/lookInFabric";
import { choiceOf, clothOf, collarOf, cutFrom, setCollar, setNeckline, setTie, tieOf } from "./outfit";
import type { BodyType, WornGarment } from "@/types";

/*
  A neckline and back (round 4, the user's ask). On the sailor look a
  square neck, a high one, then the square again gave another dress: the
  high cut took the sailor collar off, and the square did not put it back —
  its braid went round the bare neck instead. Going back must give exactly
  the design it left: the link it writes, and what its drawing is cut to.
*/

const D = "female-dress";
const design = (body: BodyType, worn: WornGarment[]) => designPayload({ bodyType: body, skinTone: DEFAULT_SKIN_TONE, worn, direction: 0 }, "fb-navy");
/** A value as text, its keys in order — the order they were set in is nothing drawn. */
const canon = (v: unknown): string =>
  JSON.stringify(v, (_k, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([p], [q]) => p.localeCompare(q))) : x));
/** Everything drawn of a design: the link, and each garment as its drawing takes it, with its cloths. */
const drawn = (body: BodyType, worn: WornGarment[]) =>
  canon([design(body, worn), worn.map((w) => [w.garmentId, choiceOf(w), collarOf(w)?.id, w.fabrics, w.stitch])]);

/** Every ready-made look, and every garment cut plain — each garment in it with a choice of neckline. */
const designs = (): { name: string; body: BodyType; worn: WornGarment[] }[] => [
  ...LOOKS.map((l) => ({ name: l.id, body: l.body, worn: l.worn() })),
  ...(["female", "male"] as const).flatMap((body) => garmentsFor(body).map((g) => ({ name: `plain ${g.id}`, body, worn: [cutFrom(g, "fb-navy")] }))),
];
const cutsOf = (w: WornGarment) => necklinesForGarment(garmentById(w.garmentId)!).map((n) => n.id);

describe("a neckline and back", () => {
  it("gives every look and every plain garment back exactly as it was, whatever cut it went to", () => {
    const off: string[] = [];
    let trips = 0;
    for (const d of designs()) {
      const before = drawn(d.body, d.worn);
      for (const w of d.worn) {
        for (const cut of cutsOf(w)) {
          if (cut === w.necklineId) continue;
          const back = setNeckline(setNeckline(d.worn, w.garmentId, cut), w.garmentId, w.necklineId);
          trips++;
          if (drawn(d.body, back) !== before) off.push(`${d.name}: ${w.garmentId} via ${cut}`);
        }
      }
    }
    expect(off).toEqual([]);
    expect(trips).toBeGreaterThan(150);
  });

  it("gives a cut back as it first came, after another on the way — the sailor's square, high and square again", () => {
    const off: string[] = [];
    for (const d of designs()) {
      for (const w of d.worn) {
        const cuts = cutsOf(w);
        for (const a of cuts) {
          const first = setNeckline(d.worn, w.garmentId, a);
          const once = drawn(d.body, first);
          for (const b of cuts) {
            if (b === a) continue;
            const again = setNeckline(setNeckline(first, w.garmentId, b), w.garmentId, a);
            if (drawn(d.body, again) !== once) off.push(`${d.name}: ${w.garmentId} ${a} → ${b} → ${a}`);
          }
        }
      }
    }
    expect(off).toEqual([]);
    /* the user's own trip */
    const sailor = lookIn(LOOKS.find((l) => l.id === "sailor")!, "fb-yellow-floral-cotton");
    const square = setNeckline(sailor, D, "female-square-neckline");
    const high = setNeckline(square, D, "female-high-neckline");
    expect(collarOf(high[0])).toBeUndefined();
    const back = setNeckline(high, D, "female-square-neckline");
    expect(collarOf(back[0])?.id).toBe("female-sailor-collar");
    expect(back).toEqual(square);
  });

  it("puts a held collar back in the garment's cloth as it is then, if it was cut from it — its own cloths kept", () => {
    const sailor = lookIn(LOOKS.find((l) => l.id === "sailor")!, "fb-yellow-floral-cotton");
    const high = setNeckline(sailor, D, "female-high-neckline");
    const red = high.map((w) => (w.garmentId === D ? wearWhole(w, garmentById(D)!, "fb-red") : w));
    const back = setNeckline(red, D, "female-boat-neckline")[0];
    expect(collarOf(back)?.id).toBe("female-sailor-collar");
    expect(clothOf(back, "collar")).toBe("fb-red");
    /* the braid's white and the scarf's red are cloths of their own */
    expect(clothOf(back, "trim")).toBe(sailor[0].fabrics.trim);
    expect(tieOf(back)).toBe(tieOf(sailor[0]));
    expect(back.fabrics.tie).toBe(sailor[0].fabrics.tie);
  });

  it("never puts back over a collar or a tie chosen since", () => {
    const sailor = LOOKS.find((l) => l.id === "sailor")!.worn();
    const high = setNeckline(sailor, D, "female-high-neckline");
    /* a collar chosen — none — and the square: bare, as chosen */
    const bare = setNeckline(setCollar(high, D, undefined), D, "female-square-neckline");
    expect(collarOf(bare[0])).toBeUndefined();
    expect(bare[0].held).toBeUndefined();
    /* a tie chosen — none — and the boat: the collar back, untied, as chosen */
    const untied = setNeckline(setTie(high, D, "none"), D, "female-boat-neckline");
    expect(collarOf(untied[0])?.id).toBe("female-sailor-collar");
    expect(tieOf(untied[0])).toBe("none");
  });
});

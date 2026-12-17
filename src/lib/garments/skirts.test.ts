import { describe, expect, it } from "vitest";
import { garmentById } from "@/lib/data/garments";
import { effectiveCoverage, skirtOf } from "./outfit";
import { HEM_AT, SKIRT_LENGTHS, SKIRT_SHAPES, WAISTS, WAIST_DROP, besideArms, fallOf, fallReach, shapeLengths } from "./skirts";
import { skirtLengthsFor, skirtShapes, skirtShapesFor } from "@/lib/data/skirts";
import { DEFAULT_SKIRT as DRESS_DEFAULT, WAIST_Y, details, seamAt, skirtFor as dressSkirt } from "./art/female/dressCut";
import { DEFAULT_SKIRT as SKIRT_DEFAULT, cloth, skirtFor } from "./art/female/skirtCut";
import { BUST } from "./art/female/yoke";
import { COVER as BLOUSE_COVER } from "./art/female/blouse";
import { COVER as TEE_COVER } from "./art/female/tShirt";
import { draft } from "./fit";
import { BODY_CANVAS } from "../mannequin/bodies";

/** A closed outline's leftmost x on a row. */
const leftAt = (path: string, y: number): number => {
  const n = (path.match(/-?[0-9]*[.]?[0-9]+/g) ?? []).map(Number);
  let left = Infinity;
  for (let i = 0; i + 3 < n.length; i += 2) {
    const [ax, ay, bx, by] = [n[i], n[i + 1], n[i + 2], n[i + 3]];
    if ((ay <= y && by > y) || (by <= y && ay > y)) left = Math.min(left, ax + ((y - ay) * (bx - ax)) / (by - ay));
  }
  return left;
};

/**
 * A closed outline's leftmost x on a row, through the points it passes
 * through and not its curves' handles — which stand off the side wherever it
 * turns, as a tiered skirt's does at each seam.
 */
const throughAt = (path: string, y: number): number => leftAt(`M${onCurve(path).map((p) => p.join(" ")).join(" L")}`, y);

/** The points a path passes through, in order, without its curves' handles. */
const onCurve = (path: string): [number, number][] => {
  const pts: [number, number][] = [];
  for (const [, cmd, args] of path.matchAll(/([MLCQ])([^MLCQZ]*)/g)) {
    const n = (args.match(/-?[0-9]*[.]?[0-9]+/g) ?? []).map(Number);
    const per = cmd === "C" ? 6 : cmd === "Q" ? 4 : 2;
    for (let i = per - 2; i + 1 < n.length; i += per) pts.push([n[i], n[i + 1]]);
  }
  return pts;
};

/** A skirt's left side as it is cut: the points its outline passes through, from its top edge down to its hem's corner. */
const leftSide = (path: string, hemY: number): [number, number][] => {
  const pts = onCurve(path);
  return pts.slice(0, pts.findIndex(([, y]) => y >= hemY - 0.01) + 1);
};

/** The points an outline passes through below the knee: its hem's, and the bottom of its sides. */
const hemPoints = (path: string): [number, number][] => {
  const n = (path.match(/-?[0-9]*[.]?[0-9]+/g) ?? []).map(Number);
  const pts: [number, number][] = [];
  for (let i = 0; i + 1 < n.length; i += 2) if (n[i + 1] > 690) pts.push([n[i], n[i + 1]]);
  return pts;
};

describe("skirts", () => {
  it("draws each garment's skirt as its record says it arrives", () => {
    expect(garmentById("female-dress")!.skirt!.default).toEqual(DRESS_DEFAULT);
    expect(garmentById("female-skirt")!.skirt!.default).toEqual(SKIRT_DEFAULT);
  });

  it("resolves a skirt to what its garment offers", () => {
    expect(skirtOf({ garmentId: "female-dress", fabrics: {}, stitch: {} })).toEqual(DRESS_DEFAULT);
    expect(
      skirtOf({ garmentId: "female-dress", skirt: { shape: "flared", length: "maxi" }, fabrics: {}, stitch: {} })
    ).toEqual({ ...DRESS_DEFAULT, length: "maxi" });
    /* a skirt sits on its own band: it takes no waist */
    expect(
      skirtOf({ garmentId: "female-skirt", skirt: { shape: "flared", length: "knee", waist: "natural" }, fabrics: {}, stitch: {} })
    ).toEqual({ ...SKIRT_DEFAULT, length: "knee" });
    expect(skirtOf({ garmentId: "female-blouse", fabrics: {}, stitch: {} })).toBeUndefined();
  });

  it("ends every shape at every length it is cut at on its row, the same on both garments", () => {
    for (const shape of SKIRT_SHAPES) {
      for (const length of shapeLengths(shape, SKIRT_LENGTHS)) {
        expect(dressSkirt(undefined, { ...DRESS_DEFAULT, shape, length }).hemLeft[1], `${shape} ${length}`).toBe(HEM_AT[length]);
        expect(skirtFor(undefined, { ...SKIRT_DEFAULT, shape, length }).hemLeft[1], `${shape} ${length}`).toBe(HEM_AT[length]);
      }
    }
  });

  it("cuts each shape the same at every length: a shorter skirt is the longer one cut short", () => {
    /*
      Where the shortest length ends, the maxi is as wide, to a few
      millimetres: the side hangs taut from the hip to wherever its hem is, so
      a longer skirt's side runs a hair inside a shorter one's corner.
    */
    for (const shape of SKIRT_SHAPES) {
      const [shortest] = shapeLengths(shape, SKIRT_LENGTHS);
      const short = dressSkirt(undefined, { ...DRESS_DEFAULT, shape, length: shortest }).hemLeft;
      const maxi = dressSkirt(undefined, { ...DRESS_DEFAULT, shape, length: "maxi" }).path;
      expect(Math.abs(leftAt(maxi, short[1] - 0.01) - short[0]), shape).toBeLessThan(2);
    }
  });

  it("offers a mermaid at midi and maxi only, and cuts one asked for at the knee at midi", () => {
    const dress = garmentById("female-dress")!;
    expect(skirtLengthsFor(dress, "mermaid").map((l) => l.id)).toEqual(["midi", "maxi"]);
    expect(skirtLengthsFor(dress, "pencil").map((l) => l.id)).toEqual(["knee", "midi", "maxi"]);
    expect(skirtLengthsFor(dress).map((l) => l.id)).toEqual(["knee", "midi", "maxi"]);
    expect(
      skirtOf({ garmentId: "female-dress", skirt: { shape: "mermaid", length: "knee", waist: "empire" }, fabrics: {}, stitch: {} })
    ).toEqual({ shape: "mermaid", length: "midi", waist: "empire" });
    expect(skirtOf({ garmentId: "female-skirt", skirt: { shape: "mermaid", length: "knee" }, fabrics: {}, stitch: {} })).toEqual({
      shape: "mermaid",
      length: "midi",
    });
    /* and back to a shape cut at the knee, the knee it was asked for */
    expect(skirtOf({ garmentId: "female-skirt", skirt: { shape: "pencil", length: "knee" }, fabrics: {}, stitch: {} })!.length).toBe("knee");
  });

  it("hangs a pencil from the hip, leaning in, and never closer to her than its ease", () => {
    const d = draft("female");
    const pencil = (length: "knee" | "midi" | "maxi") => dressSkirt(undefined, { ...DRESS_DEFAULT, shape: "pencil", length }).path;
    const her = (y: number) => (y < d.crotchY ? d.sideAt(y, 0) : d.legOutAt(y, 0));
    for (const length of ["knee", "midi", "maxi"] as const) {
      const hem = HEM_AT[length];
      /* narrower at the hem than at the hip: it leans in, never out */
      expect(leftAt(pencil(length), hem - 1), length).toBeGreaterThan(leftAt(pencil(length), d.hipY) + 8);
      for (let y = d.hipY; y < hem; y += 10) {
        expect(her(y) - leftAt(pencil(length), y), `${length} y ${y}`).toBeGreaterThan(3.5);
      }
    }
    /* and far narrower than a flared skirt at its hem */
    expect(leftAt(pencil("midi"), 750)).toBeGreaterThan(leftAt(dressSkirt(undefined, DRESS_DEFAULT).path, 750) + 50);
  });

  it("fits a mermaid to her down to the knee, and flares it below", () => {
    const d = draft("female");
    const mermaid = dressSkirt(undefined, { ...DRESS_DEFAULT, shape: "mermaid", length: "maxi" }).path;
    /* close to her thighs: within its ease and the cloth's bridge of her outer leg */
    for (let y = d.crotchY + 10; y <= 650; y += 20) {
      expect(d.legOutAt(y, 0) - leftAt(mermaid, y), `y ${y}`).toBeLessThan(8);
    }
    /* narrowest by her knee, and widest at the hem — wider each step down */
    const at = (y: number) => 300 - leftAt(mermaid, y);
    expect(at(650)).toBeLessThan(at(d.hipY));
    for (let y = 660; y + 30 < 890; y += 30) expect(at(y + 30), `y ${y + 30}`).toBeGreaterThan(at(y));
    expect(at(885) - at(650)).toBeGreaterThan(50);
  });

  it("cuts an A-line straight from where it leaves her, never closer than its ease", () => {
    const d = draft("female");
    const her = (y: number) => (y < d.crotchY ? d.sideAt(y, 0) : d.legOutAt(y, 0));
    for (const waist of ["empire", "natural", "dropped"] as const) {
      const sk = dressSkirt(undefined, { ...DRESS_DEFAULT, shape: "aline", length: "maxi", waist });
      const from = sk.leaves!;
      /*
        from its seam where she narrows below it, a dropped one's; at her own waist, from her high hip, where
        she widens faster than the line — and at an empire's, which falls close to her to the waist first
      */
      if (waist === "dropped") expect(Math.abs(from - seamAt(waist)), waist).toBeLessThan(13);
      else expect(from, waist).toBeGreaterThan(seamAt("natural") + 30);
      /* one straight line from there to the hem, 22 out in every 100 down */
      for (let y = from + 20; y < 880; y += 40) {
        const slope = (leftAt(sk.path, from + 10) - leftAt(sk.path, y)) / (y - from - 10);
        expect(slope, `${waist} y ${y}`).toBeCloseTo(0.22, 2);
      }
      for (let y = from; y < 885; y += 10) expect(her(y) - leftAt(sk.path, y), `${waist} y ${y}`).toBeGreaterThan(3.5);
    }
    /* not as full as «نص كلوش» at the hem — see hemOrder.test.ts — and beside her arms, as it is: a sleeve hangs in front of both */
    expect(leftAt(dressSkirt(undefined, { ...DRESS_DEFAULT, shape: "aline" }).path, 755)).toBeGreaterThan(leftAt(dressSkirt(undefined, DRESS_DEFAULT).path, 755) + 10);
    expect(besideArms({ shape: "aline", length: "midi" })).toBe(true);
    expect(besideArms({ shape: "flared", length: "midi" })).toBe(true);
  });

  it("hangs a circle as cloth: straight from its seam, or her hip, to a wide hem at every waist and length, never bowing out, its hem waving under its folds", () => {
    const d = draft("female");
    const her = (y: number) => (y < d.crotchY ? d.sideAt(y, 0) : d.legOutAt(y, 0));
    const reach = fallReach("circle")!;
    for (const waist of WAISTS) {
      const floor = dressSkirt(undefined, { ...DRESS_DEFAULT, shape: "circle", length: "maxi", waist });
      const from = floor.leaves!;
      const fx = leftAt(floor.path, from);
      const line = (y: number) => fx + ((floor.hemLeft[0] - fx) * (y - from)) / (floor.hemLeft[1] - from);
      /* it leaves her at its seam — above her waist too, as cloth hung from it stands out at once — or lower, where she is wider than the line, never below her hip */
      if (WAIST_DROP[waist] < 0) expect(from - seamAt(waist), waist).toBeLessThan(1);
      else expect(from >= seamAt(waist) - 1 && from <= d.hipY, `${waist} leaves at ${from}`).toBe(true);
      /* its hem at the floor as wide at every waist: `reach.half` out from her centre */
      expect(300 - floor.hemLeft[0], waist).toBeCloseTo(reach.half, 0);
      for (const length of SKIRT_LENGTHS) {
        const sk = length === "maxi" ? floor : dressSkirt(undefined, { ...DRESS_DEFAULT, shape: "circle", length, waist });
        const what = `${waist} ${length}`;
        /* a shorter one is the floor-length one cut shorter, on the same line — never a steeper skirt */
        expect(Math.abs(sk.hemLeft[0] - line(sk.hemLeft[1])), what).toBeLessThan(0.75);
        /* straight from where it leaves her to its hem: never out past that line — no bell — and clear of her all the way */
        for (let y = from + 4; y < sk.hemLeft[1] - 6; y += 4) {
          expect(line(y) - leftAt(sk.path, y), `${what} y ${y}`).toBeLessThan(0.75);
          expect(her(y) - leftAt(sk.path, y), `${what} y ${y}`).toBeGreaterThan(3.5);
        }
      }
    }
    /* and fuller than an A-line at every length */
    for (const length of ["knee", "midi", "maxi"] as const) {
      const hemAt = (shape: "circle" | "aline") => leftAt(dressSkirt(undefined, { ...DRESS_DEFAULT, shape, length }).path, HEM_AT[length] - 1);
      expect(hemAt("circle"), length).toBeLessThan(hemAt("aline") - 15);
    }
    /* its hem dips under each of its folds, and nowhere above its row */
    const { waves } = fallOf("circle");
    const hem = dressSkirt(undefined, { ...DRESS_DEFAULT, shape: "circle" });
    const lowest = (x: number) => Math.max(...hemPoints(hem.path).filter(([px]) => Math.abs(px - x) < 5).map(([, y]) => y));
    const across = (t: number) => hem.hemLeft[0] + (600 - 2 * hem.hemLeft[0]) * t;
    for (const t of waves!) expect(lowest(across(t)) - (HEM_AT.midi + 22 * Math.sin(Math.PI * t)), `fold at ${t.toFixed(2)}`).toBeGreaterThan(4);
    expect(besideArms({ shape: "circle", length: "midi" })).toBe(true);
  });

  it("cuts a pleated skirt as an A-line, its hem stepped at its pleats and level with the A-line's at the sides", () => {
    for (const garment of ["dress", "skirt"] as const) {
      for (const length of ["knee", "midi", "maxi"] as const) {
        const cut = (shape: "pleated" | "aline") =>
          garment === "dress" ? dressSkirt(undefined, { ...DRESS_DEFAULT, shape, length }) : skirtFor(undefined, { ...SKIRT_DEFAULT, shape, length });
        const [pleated, aline] = [cut("pleated"), cut("aline")];
        /* the same outline down to its hem: the same corners, and the same side above them — but for the last few rows, where the side turns into its own hem */
        expect(pleated.hemLeft, `${garment} ${length}`).toEqual(aline.hemLeft);
        for (let y = pleated.waistY + 12; y < HEM_AT[length] - 10; y += 20) expect(leftAt(pleated.path, y), `${garment} ${length} y ${y}`).toBeCloseTo(leftAt(aline.path, y), 1);
      }
    }
    /* a step up at every pleat line, as deep as the drop to the pleat's fold */
    const { pleats } = fallOf("pleated");
    expect(pleats).toHaveLength(13);
    const sk = dressSkirt(undefined, { ...DRESS_DEFAULT, shape: "pleated" });
    const pts = hemPoints(sk.path);
    const width = 600 - 2 * sk.hemLeft[0];
    const steps = pleats!.filter((t) => Math.abs(t - 0.5) > 0.01).map((t) => {
      const x = sk.hemLeft[0] + width * t;
      const ys = pts.filter(([px]) => Math.abs(px - x) < 0.11).map(([, y]) => y);
      return Math.max(...ys) - Math.min(...ys);
    });
    for (const step of steps) expect(step).toBeCloseTo(1.6, 0);
    expect(besideArms({ shape: "pleated", length: "midi" })).toBe(true);
  });

  it("cuts a tiered skirt on the A-line's line in three tiers, kinking out under half a centimetre at each seam, its hem waving under its lowest folds", () => {
    for (const garment of ["dress", "skirt"] as const) {
      for (const waist of garment === "dress" ? (["empire", "natural", "dropped"] as const) : (["natural"] as const)) {
        for (const length of ["knee", "midi", "maxi"] as const) {
          const name = `${garment}, ${waist}, ${length}`;
          const cut = (shape: "tiered" | "aline") =>
            garment === "dress" ? dressSkirt(undefined, { ...DRESS_DEFAULT, shape, length, waist }) : skirtFor(undefined, { ...SKIRT_DEFAULT, shape, length });
          const [sk, aline] = [cut("tiered"), cut("aline")];
          /* sewn on at a dress's seam, or at the foot of a skirt's band: three tiers, each longer than the one above */
          const sewn = garment === "dress" ? seamAt(waist) : sk.waistY + 18;
          expect(sk.tiers?.at, name).toHaveLength(2);
          const [a, b] = sk.tiers!.at;
          expect(a - sewn, name).toBeGreaterThan(0);
          expect(b - a, name).toBeGreaterThan(a - sewn);
          expect(HEM_AT[length] - b, name).toBeGreaterThan(b - a);
          /* how far out of the A-line's line it stands, point by point down its side — the two are cut on the same rows: nothing above its first seam, never less lower down */
          const [own, line] = [leftSide(sk.path, HEM_AT[length]), leftSide(aline.path, HEM_AT[length])];
          expect(own.map(([, y]) => y), name).toEqual(line.map(([, y]) => y));
          let last = 0;
          own.forEach(([x, y], i) => {
            const out = line[i][0] - x;
            if (y <= a) expect(Math.abs(out), `${name}, y ${y}`).toBeLessThanOrEqual(0.05);
            else expect(out, `${name}, y ${y}`).toBeGreaterThanOrEqual(last - 0.05);
            last = out;
          });
          const off = (y: number) => throughAt(aline.path, y) - throughAt(sk.path, y);
          /* and at each seam a kink, not a step: out by more than a millimetre and no more than half a centimetre */
          for (const seam of [a, b]) {
            const kink = (off(seam + 12) - off(seam - 2)) * BODY_CANVAS.cmPerUnit;
            expect(kink, `${name}, seam at y ${seam}`).toBeGreaterThan(0.1);
            expect(kink, `${name}, seam at y ${seam}`).toBeLessThanOrEqual(0.5);
          }
        }
      }
    }
    /* its hem dips under each of its lowest tier's folds, softly */
    const { waves } = fallOf("tiered");
    const hem = dressSkirt(undefined, { ...DRESS_DEFAULT, shape: "tiered" });
    const lowest = (x: number) => Math.max(...hemPoints(hem.path).filter(([px]) => Math.abs(px - x) < 5).map(([, y]) => y));
    const across = (t: number) => hem.hemLeft[0] + (600 - 2 * hem.hemLeft[0]) * t;
    for (const t of waves!) {
      const dips = lowest(across(t)) - (HEM_AT.midi + 22 * Math.sin(Math.PI * t));
      expect(dips, `fold at ${t.toFixed(2)}`).toBeGreaterThan(1.5);
      expect(dips, `fold at ${t.toFixed(2)}`).toBeLessThan(3);
    }
    expect(besideArms({ shape: "tiered", length: "midi" })).toBe(true);
  });

  it("draws a skirt in under a top it would show past, as under a jacket, and leaves one that does not as it is", () => {
    for (const [name, cover] of [
      ["blouse", BLOUSE_COVER({ type: "set-in", length: "long", cuff: "formal" })],
      ["t-shirt", TEE_COVER({ type: "set-in", length: "short" })],
    ] as const) {
      const at = (y: number) => {
        for (let i = 1; i < cover.side.length; i++) {
          const [[x0, y0], [x1, y1]] = [cover.side[i - 1], cover.side[i]];
          if (y1 >= y) return x0 + ((x1 - x0) * (y - y0)) / (y1 - y0 || 1);
        }
        return cover.x;
      };
      /* a skirt that lies within the top already is the very same cut */
      for (const shape of ["pencil", "mermaid"] as const) {
        expect(skirtFor(undefined, { shape, length: "midi" }, cover), `${name} over ${shape}`).toBe(skirtFor(undefined, { shape, length: "midi" }));
      }
      /* a full one — «نص كلوش», «كلوش» — drawn in under it */
      for (const shape of ["flared", "circle"] as const) {
        for (const length of ["knee", "midi", "maxi"] as const) {
          const own = skirtFor(undefined, { shape, length });
          const under = skirtFor(undefined, { shape, length }, cover);
          const what = `${name}, ${shape} ${length}`;
          /*
            inside the top's side above its hem, and no wider than its corner where it comes out — to within the
            half unit `tucked` leaves as the two drafts' rounding (TUCK_SLACK, fit.ts): «نص كلوش» lies 0.4 past
            a blouse's side for one row, under its outline
          */
          for (let y = under.waistY + 4; y <= cover.y; y += 4) expect(leftAt(under.path, y), `${what}, y ${y}`).toBeGreaterThanOrEqual(at(y) - 0.5);
          /* then out again, row by row, to its own hem, which stays where it was */
          for (let y = cover.y + 4; y + 4 < HEM_AT[length]; y += 4) expect(leftAt(under.path, y + 4), `${what}, y ${y}`).toBeLessThanOrEqual(leftAt(under.path, y) + 0.05);
          expect(under.hemLeft, what).toEqual(own.hemLeft);
        }
      }
    }
  });

  it("offers the shapes by name, in the picker's order, on the dress and the skirt alike — the gathered on the dress alone, so far", () => {
    expect(skirtShapesFor(garmentById("female-dress")!).map((s) => s.id)).toEqual(["aline", "flared", "circle", "pencil", "pleated", "tiered", "gathered", "mermaid"]);
    expect(skirtShapesFor(garmentById("female-skirt")!).map((s) => s.id)).toEqual(["aline", "flared", "circle", "pencil", "pleated", "tiered", "mermaid"]);
    expect(skirtShapes.map((s) => s.name.ar)).toEqual(["A لاين", "نص كلوش", "كلوش", "قلم", "بليسيه", "طبقات", "مزموم", "سمكة"]);
  });

  it("hides more of the leg the longer it is", () => {
    const zones = (length: "knee" | "midi" | "maxi") =>
      effectiveCoverage(garmentById("female-dress")!, { garmentId: "female-dress", skirt: { ...DRESS_DEFAULT, length }, fabrics: {}, stitch: {} });
    /* the dress as it arrives hides exactly what it always has: its short sleeve leaves the upper arm */
    expect(zones("midi")).toEqual(["shoulderCap", "torso", "hip", "thigh"]);
    expect(zones("maxi")).toEqual(expect.arrayContaining(["thigh", "knee", "calf"]));
    expect(zones("knee")).not.toContain("calf");
  });

  it("sews a dropped waist's skirt on at its seam, 13 cm below her own", () => {
    expect(seamAt("dropped")).toBe(WAIST_Y + 70);
    /* the skirt starts under the bodice's hem, as at her own waist */
    expect(dressSkirt(undefined, { ...DRESS_DEFAULT, waist: "dropped" }).waistY).toBe(seamAt("dropped") - 8);
    expect(dressSkirt(undefined, DRESS_DEFAULT).waistY).toBe(WAIST_Y - 8);
  });

  it("sews an empire waist's skirt on just under the bust, and lets it fall close to her past her waist to the hip", () => {
    /* 2–3 cm under the lower curve of her bust, so the bodice covers all of it */
    expect(seamAt("empire")).toBe(WAIST_Y - 36);
    const under = (seamAt("empire") - BUST.underY) * BODY_CANVAS.cmPerUnit;
    expect(under).toBeGreaterThanOrEqual(2);
    expect(under).toBeLessThanOrEqual(3);
    const empire = dressSkirt(undefined, { ...DRESS_DEFAULT, waist: "empire" });
    const natural = dressSkirt(undefined, DRESS_DEFAULT);
    expect(empire.waistY).toBe(seamAt("empire") - 8);
    /* straight down from the seam past her waist: no further out there than at the seam, and close to her */
    expect(leftAt(empire.path, WAIST_Y)).toBeCloseTo(leftAt(empire.path, seamAt("empire") + 1), 1);
    expect(leftAt(natural.path, WAIST_Y) - leftAt(empire.path, WAIST_Y)).toBeLessThan(6);
    /* never back in toward it, from the seam down to the hip */
    const { hipY } = draft("female");
    for (let y = seamAt("empire") + 6; y <= hipY; y += 6) {
      expect(leftAt(empire.path, y), `y ${y}`).toBeLessThanOrEqual(leftAt(empire.path, y - 6) + 0.1);
    }
    /*
      and on the hip, as the skirt sewn at her waist is, and the same below it — a skirt fitted to the hip,
      a pencil: the dress's own «نص كلوش» now leaves her at her waist, from the empire's looser fall there
    */
    const [empirePencil, naturalPencil] = (["empire", "natural"] as const).map((waist) => dressSkirt(undefined, { ...DRESS_DEFAULT, shape: "pencil", waist }));
    for (const y of [hipY, 600, 750]) expect(Math.abs(leftAt(empirePencil.path, y) - leftAt(naturalPencil.path, y)), `y ${y}`).toBeLessThan(0.5);
  });

  it("moves the bodice's details with its waist", () => {
    for (const waist of ["empire", "natural", "dropped"] as const) {
      const seam = seamAt(waist);
      expect(details("wrap", waist).tie![1], waist).toBe(seam);
      const buttons = details("collared", waist).buttons!;
      expect(Math.max(...buttons.at.map(([, y]) => y)) + buttons.r, waist).toBeLessThan(seam);
    }
    /* the buttons run down the bodice to its seam: up under the bust, or on down a dropped one */
    const low = (waist: "empire" | "natural" | "dropped") => Math.max(...details("collared", waist).buttons!.at.map(([, y]) => y));
    expect(low("dropped")).toBeGreaterThan(low("natural") + 60);
    expect(low("empire")).toBeLessThan(low("natural") - 25);
  });

  it("draws the skirt's band, except under a jacket, which hides it", () => {
    expect(cloth()).toHaveLength(2);
    expect(cloth({ inside: { y: 513, x: 190 } })).toHaveLength(1);
  });
});

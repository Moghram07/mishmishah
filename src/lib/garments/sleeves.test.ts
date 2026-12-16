import { describe, expect, it } from "vitest";
import { garmentById, garments } from "@/lib/data/garments";
import { sleeveLengthsFor, sleeveTypesFor } from "@/lib/data/sleeves";
import { necklineById } from "@/lib/data/necklines";
import { choiceOf, cutFrom, effectiveCoverage, setNeckline, setSkirt, setSleeve, sleeveOf } from "./outfit";
import { SLEEVE_KINDS, cuffsOffered, hemRow, top, wideFlare } from "./sleeves";
import { draft, type Pt } from "./fit";
import { SLEEVE_FINISH, bodiceFor } from "./art/female/dressCut";
import { dressFront } from "./art/female/dress";
import * as femaleYoke from "./art/female/yoke";
import * as maleYoke from "./art/male/yoke";
import { DEFAULT_SLEEVE as DRESS_DEFAULT } from "./art/female/dressCut";
import { DEFAULT_SLEEVE as F_TEE } from "./art/female/tShirt";
import { DEFAULT_SLEEVE as F_BLOUSE } from "./art/female/blouse";
import { DEFAULT_SLEEVE as M_TEE } from "./art/male/tShirt";
import { DEFAULT_SLEEVE as M_SHIRT } from "./art/male/shirt";
import { DEFAULT_SLEEVE as M_POLO } from "./art/male/polo";
import { DEFAULT_SLEEVE as M_THOBE } from "./art/male/thobe";
import type { BodyType, SleeveChoice } from "@/types";
import type { ReactElement } from "react";
import type { GarmentArt } from "./art/index";
import { BODY_CANVAS } from "@/lib/mannequin/bodies";

/** The lowest and outermost points of a path, read off its numbers. */
function extent(d: string) {
  const n = (d.match(/-?[0-9]*[.]?[0-9]+/g) ?? []).map(Number);
  const xs = n.filter((_, i) => i % 2 === 0);
  const ys = n.filter((_, i) => i % 2 === 1);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), maxY: Math.max(...ys) };
}

const drafts: Record<BodyType, ReturnType<typeof top>> = {
  female: top("female", {
    tip: [femaleYoke.TIP_LEFT[0], femaleYoke.TIP_LEFT[1]],
    neck: [femaleYoke.NECK_LEFT[0], femaleYoke.NECK_LEFT[1]],
    neckRight: [femaleYoke.NECK_RIGHT[0], femaleYoke.NECK_RIGHT[1]],
    shoulderEase: femaleYoke.SHOULDER_EASE,
    ease: 4,
    hemY: 498,
    dip: 10,
    sleeve: [4, 5],
    inner: [2, 4],
  }),
  male: top("male", {
    tip: [maleYoke.TIP_LEFT[0], maleYoke.TIP_LEFT[1]],
    neck: [maleYoke.NECK_LEFT[0], maleYoke.NECK_LEFT[1]],
    neckRight: [maleYoke.NECK_RIGHT[0], maleYoke.NECK_RIGHT[1]],
    shoulderEase: maleYoke.SHOULDER_EASE,
    ease: 4,
    hemY: 500,
    dip: 10,
    sleeve: [4, 5],
    inner: [2, 4],
  }),
};
const openings = { female: femaleYoke.opening(34).front, male: maleYoke.opening(32).front };

describe("the records and the drawings agree", () => {
  it("arrives in the sleeve its record names", () => {
    const pairs: [string, SleeveChoice][] = [
      ["female-t-shirt", F_TEE],
      ["female-blouse", F_BLOUSE],
      ["female-dress", DRESS_DEFAULT],
      ["male-t-shirt", M_TEE],
      ["male-shirt", M_SHIRT],
      ["male-polo", M_POLO],
      ["male-thobe", M_THOBE],
    ];
    for (const [id, drawn] of pairs) {
      expect(garmentById(id)!.sleeves!.default, id).toEqual(drawn);
    }
  });

  it("offers each body only the sleeves made for it", () => {
    for (const g of garments) {
      if (!g.sleeves) continue;
      for (const t of g.sleeves.types) {
        expect(SLEEVE_KINDS[t].bodies, `${g.id} / ${t}`).toContain(g.gender);
      }
      const d = g.sleeves.default;
      expect(sleeveLengthsFor(d.type), g.id).toContain(d.length);
    }
    // the jackets keep their own sleeve: it is what makes them jackets
    expect(garmentById("female-jacket")!.sleeves).toBeUndefined();
    expect(garmentById("male-jacket")!.sleeves).toBeUndefined();
  });
});

describe("lengths come from the arm", () => {
  it("run shoulder to wrist in order, on each body's own rows", () => {
    for (const body of ["female", "male"] as const) {
      const rows = (["short", "elbow", "three-quarter", "long"] as const).map(
        (length) => hemRow(body, { type: "set-in", length })!
      );
      expect([...rows].sort((a, b) => a - b), body).toEqual(rows);
    }
    // his elbow and wrist are his, not hers
    expect(hemRow("male", { type: "set-in", length: "elbow" })).not.toBe(
      hemRow("female", { type: "set-in", length: "elbow" })
    );
    expect(hemRow("female", { type: "set-in", length: "sleeveless" })).toBeNull();
  });

  it("ends every sleeve on its landmark row, and the right one mirrors the left", () => {
    for (const body of ["female", "male"] as const) {
      const T = drafts[body];
      for (const type of Object.keys(SLEEVE_KINDS) as (keyof typeof SLEEVE_KINDS)[]) {
        if (!SLEEVE_KINDS[type].bodies.includes(body)) continue;
        // an off-shoulder sleeve hangs from its cut's band, and is drafted there
        if (SLEEVE_KINDS[type].construction === "band") continue;
        for (const length of SLEEVE_KINDS[type].lengths) {
          const c = { type, length };
          const k = T.cut(c, T.frame(openings[body], c));
          if (k.sleeves.length === 0) continue;
          const row = hemRow(body, c)!;
          const left = extent(k.sleeves[0]);
          const right = extent(k.sleeves[1]);
          // a banded sleeve's hem is its band; the sleeve blouses just over it
          const hemAt = k.bands.length ? extent(k.bands[0]).maxY : left.maxY;
          expect(Math.abs(hemAt - row), `${body} ${type} ${length}`).toBeLessThan(8);
          expect(Math.abs(left.minX - (600 - right.maxX)), `${body} ${type} ${length}`).toBeLessThan(2);
        }
      }
    }
  });
});

describe("a choice that no longer fits is resolved, not drawn", () => {
  const dress = garmentById("female-dress")!;
  const worn = () => cutFrom(dress, "fb-apricot-linen");

  it("keeps a sleeve inside the lengths its type comes in", () => {
    const w = setSleeve([worn()], dress.id, { type: "bishop", length: "short" })[0];
    expect(sleeveOf(w)).toEqual({ type: "bishop", length: "three-quarter" });
  });

  it("offers one-shouldered cuts only sleeves that leave the shoulder alone", () => {
    const types = sleeveTypesFor(dress, necklineById("female-asymmetrical-neckline"));
    expect(types).toContain("puff");
    expect(types).not.toContain("raglan");
    expect(types).not.toContain("kimono");
    const w = setNeckline(
      setSleeve([worn()], dress.id, { type: "raglan", length: "elbow" }),
      dress.id,
      "female-asymmetrical-neckline"
    )[0];
    expect(sleeveOf(w)!.type).toBe("set-in");
  });

  it("offers no sleeve at all on a cut that has none", () => {
    const w = setNeckline([worn()], dress.id, "female-sweetheart-neckline")[0];
    expect(sleeveOf(w)).toBeUndefined();
  });

  it("never gives him a sleeve that is not made for him", () => {
    const tee = garmentById("male-t-shirt")!;
    const w = setSleeve([cutFrom(tee, "fb-apricot-linen")], tee.id, { type: "puff", length: "short" })[0];
    expect(sleeveOf(w)!.type).toBe("set-in");
  });

  it("claims the arm only as far as the sleeve reaches", () => {
    const tee = garmentById("female-t-shirt")!;
    const short = cutFrom(tee, "fb-apricot-linen");
    expect(effectiveCoverage(tee, short)).not.toContain("upperArm");
    const elbow = setSleeve([short], tee.id, { type: "set-in", length: "elbow" })[0];
    expect(effectiveCoverage(tee, elbow)).toContain("upperArm");
    const none = setSleeve([short], tee.id, { type: "set-in", length: "sleeveless" })[0];
    expect(effectiveCoverage(tee, none)).not.toContain("shoulderCap");
  });
});

describe("a cuff is a long sleeve's choice", () => {
  const thobe = garmentById("male-thobe")!;
  const worn = () => cutFrom(thobe, "fb-apricot-linen");
  const long: SleeveChoice = { type: "set-in", length: "long" };

  it("arrives in a plain cuff, and can be taken off", () => {
    expect(sleeveOf(worn())).toEqual({ ...long, cuff: "plain" });
    const bare = setSleeve([worn()], thobe.id, { ...long, cuff: "none" })[0];
    expect(sleeveOf(bare)).toEqual({ ...long, cuff: "none" });
  });

  it("offers no cuff on a shorter sleeve", () => {
    for (const length of ["short", "elbow", "three-quarter"] as const) {
      const w = setSleeve([worn()], thobe.id, { type: "set-in", length, cuff: "plain" })[0];
      expect(sleeveOf(w)).toEqual({ type: "set-in", length });
    }
  });

  it("offers it on every long sewn sleeve and the dolman, and never on a loose one", () => {
    for (const type of ["set-in", "drop", "raglan"] as const) {
      const w = setSleeve([worn()], thobe.id, { type, length: "long", cuff: "none" })[0];
      expect(sleeveOf(w)).toEqual({ type, length: "long", cuff: "none" });
      const fresh = setSleeve([worn()], thobe.id, { type, length: "long" })[0];
      expect(sleeveOf(fresh)!.cuff).toBe("plain");
    }
    for (const type of ["puff", "bishop", "bell", "flutter", "kimono", "cap"] as const) {
      expect(cuffsOffered(["none", "plain"], { type, length: "long" })).toEqual([]);
    }
    /* her dolman narrows to the wrist, so it takes a cuff */
    expect(cuffsOffered(["none", "plain"], { type: "dolman", length: "long" })).toEqual(["none", "plain"]);
  });

  it("offers a knit only its rib: never a shirt's cuff", () => {
    const tee = garmentById("male-t-shirt")!;
    const w = setSleeve([cutFrom(tee, "fb-apricot-linen")], tee.id, { ...long, cuff: "formal" })[0];
    expect(sleeveOf(w)).toEqual({ ...long, cuff: "none" });
    const polo = garmentById("male-polo")!;
    const p = setSleeve([cutFrom(polo, "fb-apricot-linen")], polo.id, long)[0];
    expect(sleeveOf(p)).toEqual({ ...long, cuff: "rib" });
  });

  it("arrives in each garment's own cuff", () => {
    const own = (id: string) => sleeveOf(cutFrom(garmentById(id)!, "fb-apricot-linen"));
    expect(own("male-shirt")).toEqual({ ...long, cuff: "formal" });
    expect(own("female-blouse")).toEqual({ ...long, cuff: "formal" });
    expect(own("male-thobe")).toEqual({ ...long, cuff: "plain" });
  });

  it("draws the cuff as a band of its own, and no band without one", async () => {
    const { CLOTH } = await import("./art/male/thobe");
    // body, two sleeves, and two cuffs — or no cuffs
    expect(CLOTH({ ...long, cuff: "plain" }, false)).toHaveLength(5);
    expect(CLOTH({ ...long, cuff: "none" }, false)).toHaveLength(3);
    // without one the sleeve runs on to the hem row, and ends there
    const hem = hemRow("male", long)!;
    const [, bare] = CLOTH({ ...long, cuff: "none" }, false);
    expect(extent(bare).maxY).toBeCloseTo(hem, 0);
  });
});

describe("a jacket's sleeve buttons", () => {
  /** The buttons at the sleeves' ends, read off the jacket's hardware as drawn: centre and radius. */
  const buttonsOf = async (art: GarmentArt) => {
    const { renderToStaticMarkup } = await import("react-dom/server");
    const markup = renderToStaticMarkup(art.trim as ReactElement);
    return [...markup.matchAll(/<circle cx="([-\d.]+)" cy="([-\d.]+)" r="([\d.]+)" fill="#2b211b"/g)].map(
      ([, x, y, r]) => ({ x: Number(x), y: Number(y), r: Number(r) })
    );
  };
  const cm = (u: number) => u * BODY_CANVAS.cmPerUnit;

  it.each([
    ["male", 4, 1.5],
    ["female", 3, 1.4],
  ] as const)("sews %s's in a touching row just above each sleeve's end", async (body, count, wide) => {
    const art = body === "male" ? (await import("./art/male/jacket")).maleJacketFront : (await import("./art/female/jacket")).jacketFront;
    const all = await buttonsOf(art);
    for (const side of [all.filter((b) => b.x < 300), all.filter((b) => b.x > 300)]) {
      expect(side).toHaveLength(count);
      const row = [...side].sort((a, b) => b.y - a.y);
      for (const b of row) expect(cm(2 * b.r)).toBeCloseTo(wide, 2);
      // each touches the one below: centres a button's width apart
      for (let i = 1; i < row.length; i++) {
        expect(Math.hypot(row[i].x - row[i - 1].x, row[i].y - row[i - 1].y)).toBeCloseTo(2 * row[i].r, 1);
      }
      // the lowest a little above the end of the sleeve, which the cuff under it shows below
      const held = art.encloses!;
      const gap = cm((typeof held === "function" ? held({}) : held).cuff - (row[0].y + row[0].r));
      expect(gap).toBeGreaterThan(1.5);
      expect(gap).toBeLessThan(2.5);
    }
    // the two rows one mirrored
    const left = all.filter((b) => b.x < 300).map((b) => [b.x, b.y]).sort((a, b) => a[1] - b[1]);
    const right = all.filter((b) => b.x > 300).map((b) => [600 - b.x, b.y]).sort((a, b) => a[1] - b[1]);
    left.forEach(([x, y], i) => {
      expect(right[i][0]).toBeCloseTo(x, 1);
      expect(right[i][1]).toBeCloseTo(y, 1);
    });
  });
});

describe("the dress's wide kimono «كيمونو واسع»", () => {
  it("is cut at three-quarter as well, on the dress alone — the dolman keeps its own lengths", () => {
    const dress = garmentById("female-dress")!;
    expect(sleeveLengthsFor("kimono", undefined, dress)).toEqual(["sleeveless", "short", "elbow", "three-quarter"]);
    for (const id of ["female-t-shirt", "female-blouse", "male-t-shirt", "male-thobe"]) {
      expect(sleeveLengthsFor("kimono", undefined, garmentById(id)!), id).toEqual(["sleeveless", "short", "elbow"]);
    }
    expect(sleeveLengthsFor("dolman", undefined, dress)).toEqual(["sleeveless", "three-quarter", "long"]);
  });

  it("is cut wide at three-quarter alone: its short and elbow ones, and every dolman, are cut as they always were", () => {
    const spec = {
      tip: [femaleYoke.TIP_LEFT[0], femaleYoke.TIP_LEFT[1]] as [number, number],
      neck: [femaleYoke.NECK_LEFT[0], femaleYoke.NECK_LEFT[1]] as [number, number],
      neckRight: [femaleYoke.NECK_RIGHT[0], femaleYoke.NECK_RIGHT[1]] as [number, number],
      shoulderEase: femaleYoke.SHOULDER_EASE,
      ease: 4,
      hemY: 498,
      dip: 10,
      sleeve: [4, 5] as [number, number],
      inner: [2, 4] as [number, number],
    };
    const close = top("female", spec);
    const wide = top("female", { ...spec, finish: { wide: ["three-quarter"] } });
    const cut = (T: ReturnType<typeof top>, c: SleeveChoice) => T.cut(c, T.frame(openings.female, c));
    const kept: SleeveChoice[] = [
      { type: "kimono", length: "short" },
      { type: "kimono", length: "elbow" },
      { type: "dolman", length: "three-quarter" },
      { type: "dolman", length: "long" },
    ];
    for (const c of kept) {
      expect(cut(wide, c).body, `${c.type} ${c.length}`).toBe(cut(close, c).body);
      expect(cut(wide, c).hanging, `${c.type} ${c.length}`).toBeUndefined();
      expect(wideFlare(c, SLEEVE_FINISH), `${c.type} ${c.length}`).toBe(0);
    }
    const tq: SleeveChoice = { type: "kimono", length: "three-quarter" };
    expect(cut(wide, tq).hanging).toBeDefined();
    expect(cut(close, tq).hanging).toBeUndefined();
    /* the checker lets it widen below its underarm by what it is cut to flare, and no other sleeve at all — see `sleeveGrowth` */
    expect(wideFlare(tq, SLEEVE_FINISH)).toBeGreaterThan(0);
    expect(wideFlare(tq)).toBe(0);
  });

  /** A run's x at a row, read along it. */
  const xOn = (run: Pt[], y: number): number => {
    if (y <= run[0][1]) return run[0][0];
    for (let i = 1; i < run.length; i++) {
      if (run[i][1] < y) continue;
      const [x0, y0] = run[i - 1];
      const [x1, y1] = run[i];
      return x0 + ((x1 - x0) * (y - y0)) / (y1 - y0 || 1);
    }
    return run[run.length - 1][0];
  };

  it("hangs as a bell at every waist: on her shoulder no wider than the close kimono, angling out all the way to its hem, opening both ways below her elbow, its hem slanting down toward her", () => {
    const arm = draft("female");
    for (const waist of ["empire", "natural", "dropped"] as const) {
      const k = bodiceFor("round", { type: "kimono", length: "three-quarter" }, waist).sleeveCut!;
      const { out, inner, hem } = k.left.cutOn!;
      /* over her shoulder, no wider than the close kimono */
      const close = bodiceFor("round", { type: "kimono", length: "elbow" }, waist).sleeveCut!.left.cutOn!.out;
      for (const [x, y] of out.filter(([, y]) => y <= arm.armpitY)) {
        expect(x, `${waist}: shoulder at ${y.toFixed(0)}`).toBeGreaterThanOrEqual(xOn(close, y) - 0.5);
      }
      /* its outside angles out all the way down — never back in — and well past the arm's own lean: no straight drop */
      out.slice(1).forEach(([x, y], i) => expect(x, `${waist}: outside at ${y.toFixed(0)}`).toBeLessThanOrEqual(out[i][0] + 0.01));
      const lean = (at: (y: number) => number, a: number, b: number) => (at(a) - at(b)) / (b - a);
      const outside = (y: number) => xOn(out, y);
      const above = lean(outside, arm.armpitY, arm.elbowY);
      expect(above, waist).toBeGreaterThan(2 * lean((y) => arm.armOutAt(y, 0), arm.armpitY, arm.elbowY));
      /* so its room over the arm grows all the way: narrowest at her shoulder, widest at its hem */
      const room = out.slice(1).map(([x, y]) => arm.armOutAt(y, 0) - x);
      room.slice(1).forEach((r, i) => expect(r, `${waist}: room at ${out[i + 2][1].toFixed(0)}`).toBeGreaterThanOrEqual(room[i] - 0.5));
      /* below her elbow it opens as a bell, both ways: outside faster than above it, and inside further from her arm */
      const low = out[out.length - 1][1];
      expect(lean(outside, arm.elbowY, low), waist).toBeGreaterThan(above + 0.1);
      const within = (y: number) => xOn(inner, y) - arm.armInAt(y, 0);
      const deep = inner[inner.length - 1][1];
      expect(within(deep), waist).toBeGreaterThan(within(arm.elbowY) + 5);
      /* and the flare that shows is its outside's */
      const outFlare = room[room.length - 1] - (arm.armOutAt(arm.armpitY, 0) - outside(arm.armpitY));
      expect(outFlare, waist).toBeGreaterThan(within(deep) - within(arm.elbowY));
      expect(outFlare, waist).toBeGreaterThan(20);
      /* no daylight under the arm: its inside lies over her side all the way down the bodice */
      const side = k.left.side;
      for (const [x, y] of inner.filter(([, y]) => y <= side[side.length - 1][1])) {
        expect(x, `${waist}: inside at ${y.toFixed(0)}`).toBeGreaterThan(xOn(side, y));
      }
      /* its hem slants down toward her, as the cloth under the arm falls, and bows below the line between its corners; the inside shows below it, where her forearm comes out in front */
      const [a, b] = [hem[0], hem[hem.length - 1]];
      const slant = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
      expect(slant, waist).toBeGreaterThan(12);
      expect(slant, waist).toBeLessThan(35);
      const mid = hem[Math.floor(hem.length / 2)];
      expect(mid[1] - (a[1] + ((b[1] - a[1]) * (mid[0] - a[0])) / (b[0] - a[0])), waist).toBeGreaterThan(2);
      const hanging = k.hanging!;
      expect(hanging.insides, waist).toHaveLength(2);
      expect(extent(k.armCover[0]).maxY, waist).toBeCloseTo(Math.max(...hem.map(([, y]) => y)), 1);
      /* its inside, below the middle of its front edge: slanting down to her, the hem is lowest at its inside corner, where the two edges meet */
      const nums = (hanging.insides[0].match(/-?[0-9]*[.]?[0-9]+/g) ?? []).map(Number);
      const opening = Array.from({ length: nums.length / 2 }, (_, i) => [nums[2 * i], nums[2 * i + 1]] as Pt);
      expect(Math.max(...opening.filter(([x]) => Math.abs(x - mid[0]) < 1).map(([, y]) => y)) - mid[1], waist).toBeGreaterThan(2);
      /* and its folds, both sleeves', each run down to the hem, the print bending along them */
      expect(hanging.folds.length, waist).toBeGreaterThan(0);
      expect(hanging.ridges, waist).toMatch(/^M/);
      expect(hanging.beside, waist).toHaveLength(2);
    }
  });

  it("hangs in front of every skirt, its inside where it opens as well, and throws its shadow on the skirt beside it", () => {
    const DRESS = "female-dress";
    const plain = [cutFrom(garmentById(DRESS)!, "fb-royal-blue")];
    const worn = setSleeve(plain, DRESS, { type: "kimono", length: "three-quarter" });
    const skirts = [undefined, { shape: "flared", length: "midi", waist: "natural" }, { shape: "gathered", length: "maxi", waist: "empire" }] as const;
    for (const skirt of skirts) {
      const choice = choiceOf((skirt ? setSkirt(worn, DRESS, skirt) : worn)[0]);
      const k = bodiceFor("round", choice.sleeve!, choice.skirt?.waist ?? "natural").sleeveCut!;
      const bottom = dressFront.cut!(choice).bottom!;
      expect(bottom, skirt?.waist ?? "as it arrives").toBeDefined();
      expect(bottom.under).toEqual([...k.armCover, ...k.hanging!.insides]);
      expect(bottom.shadowed).toHaveLength(2);
    }
    /* a close kimono's skirt is the one the dress arrives in */
    expect(dressFront.cut!(choiceOf(setSleeve(plain, DRESS, { type: "kimono", length: "elbow" })[0])).bottom).toBeUndefined();
  });
});

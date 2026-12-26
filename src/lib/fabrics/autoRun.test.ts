import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { SAY, autoRun, deltaE } from "../../../tools/fabric-import/auto.mjs";

/**
 * The automatic run (tools/fabric-import/auto.mjs, phone fabric round 2): the
 * colour difference it judges the cards by, its messages, and a photo it must
 * turn down. The full run on the real photos lives with the tool (it takes a
 * minute a photo); these are the parts that must not drift.
 */

/** CIELAB (D65) → linear sRGB, to feed `deltaE` the published test pairs. */
function fromLab([L, a, b]: number[]) {
  const fy = (L + 16) / 116, fx = fy + a / 500, fz = fy - b / 200;
  const inv = (t: number) => (t ** 3 > 216 / 24389 ? t ** 3 : (116 * t - 16) / (24389 / 27));
  const X = inv(fx) * 0.95047, Y = inv(fy), Z = inv(fz) * 1.08883;
  return [
    3.2404542 * X - 1.5371385 * Y - 0.4985314 * Z,
    -0.969266 * X + 1.8760108 * Y + 0.041556 * Z,
    0.0556434 * X - 0.2040259 * Y + 1.0572252 * Z,
  ];
}

describe("the automatic run", () => {
  it("measures colour differences as CIEDE2000 does (Sharma, Wu and Dalal's test pairs)", () => {
    const pairs: [number[], number[], number][] = [
      [[50, 2.6772, -79.7751], [50, 0, -82.7485], 2.0425],
      [[50, -1.3802, -84.2814], [50, 0, -82.7485], 1.0],
      [[50, 0, 0], [50, -1, 2], 2.3669],
      [[60.2574, -34.0099, 36.2677], [60.4626, -34.1751, 39.4387], 1.2644],
      [[22.7233, 20.0904, -46.694], [23.0331, 14.973, -42.5619], 2.0373],
    ];
    for (const [a, b, want] of pairs) expect(deltaE(fromLab(a), fromLab(b))).toBeCloseTo(want, 2);
    expect(deltaE([0.3, 0.2, 0.1], [0.3, 0.2, 0.1])).toBe(0);
  });

  it("says every message in English and in Arabic, the values filled in", () => {
    const values = { px: 30, min: 45, match: 12, way: "along", cm: 20, off: 4.2, deg: 12, a: 2, b: 1, pct: 4.5, k: 2, dE: 3.1, f35: 26 };
    for (const [code, say] of Object.entries(SAY as Record<string, { en: (v: object) => string; ar: (v: object) => string }>)) {
      const en = say.en(values), ar = say.ar(values);
      expect(en.length, code).toBeGreaterThan(20);
      expect(ar, code).toMatch(/[؀-ۿ]{3}/);
      expect(`${en} ${ar}`, code).not.toMatch(/undefined|NaN|\$\{/);
    }
  });

  it("turns down a photo with no card, plainly, in both languages", async () => {
    /* cloth with a print and no card: a lattice of dark dots on a warm ground */
    const w = 1600, h = 1200, data = Buffer.alloc(w * h * 3);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const dot = Math.hypot(((x % 160) - 80), ((y + Math.floor(x / 160) * 20) % 140) - 70) < 18;
        const o = (y * w + x) * 3;
        data[o] = dot ? 120 : 210; data[o + 1] = dot ? 80 : 180; data[o + 2] = dot ? 60 : 120;
      }
    const photo = await sharp(data, { raw: { width: w, height: h, channels: 3 } }).jpeg({ quality: 92 }).toBuffer();
    const r = await autoRun(photo);
    expect(r.verdict).toBe("retake");
    expect(r.notes.map((n: { code: string }) => n.code)).toEqual(["noCard"]);
    expect(r.notes[0].ar).toContain("البطاقة");
    expect(r.steps.map((s: { step: string }) => s.step)).toEqual(["load", "cards"]);
  });
});

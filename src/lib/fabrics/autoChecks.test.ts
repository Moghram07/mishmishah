import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { applyMap, makePhoto, placeCard } from "../../../tools/fabric-import/findCards.mjs";
import { SAY, cardAngles, newRun, runStep } from "../../../tools/fabric-import/auto.mjs";
import { ADMIN_WORDS } from "@/components/admin/words";

/**
 * The run's card checks (phone fabric round 5, 2027-01-02) on made-up photos
 * with card v1 drawn where it is known (the card finder's own, in
 * findCards.mjs): a thumb on the card's paper, a finger over a corner square,
 * a card the photo's edge cuts off, a card the shop's lights made grey found
 * by four rough taps, taps that miss, and a shadow that is a warning to look
 * at rather than a retake. Only the run's first step: a second a photo. Then
 * the card's angle to the cloth, on a camera made up to match, and the
 * admin's Arabic for the print's repeating unit.
 */

type Note = { code: string; level: string; en: string; ar: string };
type Checked = { verdict: string; next: string | null; notes: Note[]; cards?: { corners: number[][]; skinPct: number }[]; opts: { taps?: number[][] } };
type Photo = { w: number; h: number; data: Uint8Array };

const inv3 = ([a, b, c, d, e, f, g, h, i]: number[]) => {
  const A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, det = a * A + b * B + c * C;
  return [A, c * h - b * i, b * f - c * e, B, a * i - c * g, c * d - a * f, C, b * g - a * h, a * e - b * d].map((v) => v / det);
};

/** the card: 9 px a mm, turned 4°, its top-left square's centre at (700, 500) in a 2400 × 1800 photo */
const H = placeCard(9, 4, 700, 500);
const photo = (): Photo => makePhoto({ cards: [{ H }], seed: 21 });
const corners = [[0, 0], [100, 0], [100, 60], [0, 60]].map(([u, v]) => applyMap(H, u, v));

/** paints over the photo where the card's own mm (`u`, `v`) fall in `inMm`, the colour from the card's paper there and the pixel's own */
function paint(img: Photo, inMm: (u: number, v: number) => boolean, colour: (paper: number[], px: number[]) => number[]) {
  const Hi = inv3(H), { w, h, data } = img;
  const [px, py] = applyMap(H, 50, 3).map(Math.round); // plain paper, between the top squares
  const paper = [0, 1, 2].map((c) => data[(py * w + px) * 3 + c]);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const d = Hi[6] * x + Hi[7] * y + Hi[8];
      if (!inMm((Hi[0] * x + Hi[1] * y + Hi[2]) / d, (Hi[3] * x + Hi[4] * y + Hi[5]) / d)) continue;
      const o = (y * w + x) * 3, c = colour(paper, [data[o], data[o + 1], data[o + 2]]);
      data[o] = c[0]; data[o + 1] = c[1]; data[o + 2] = c[2];
    }
  return img;
}
/** a fair skin, in the photo's light: the paper's own colour made redder and darker */
const skin = (paper: number[]) => [paper[0] * 0.9, paper[1] * 0.68, paper[2] * 0.52].map(Math.round);

async function firstStep(img: Photo, taps: number[][] | null = null): Promise<Checked> {
  const bytes = await sharp(Buffer.from(img.data), { raw: { width: img.w, height: img.h, channels: 3 } }).jpeg({ quality: 92 }).toBuffer();
  return runStep(newRun(taps ? { taps: taps as [number, number][] } : {}), bytes);
}
const codes = (r: Checked) => r.notes.map((n) => `${n.code}:${n.level}`);

describe("the run's card checks (round 5)", () => {
  it("a card lying flat, in the open: on to the next step, nothing said, no skin on its paper", async () => {
    const r = await firstStep(photo());
    expect(r).toMatchObject({ verdict: "running", next: "lattice" });
    expect(codes(r)).toEqual([]);
    expect(r.cards!.map((c) => c.skinPct)).toEqual([0]);
  });

  it("a thumb on the card's paper: a retake, the card being in the hand, in both languages", async () => {
    const r = await firstStep(paint(photo(), (u, v) => u > -12 && u < -4.6 && v > 18 && v < 42, skin)); // 24 mm of its left edge, clear of the squares
    expect(r).toMatchObject({ verdict: "retake", next: null });
    expect(codes(r)).toEqual(["cardInHand:retake"]);
    expect(r.cards![0].skinPct).toBeGreaterThan(3);
    expect(r.notes[0].en).toMatch(/flat on the cloth/);
    expect(r.notes[0].ar).toContain("مسطّحة");
  });

  it("a finger over one corner square, any corner: three squares found, a retake saying a square is covered", async () => {
    const overBottomRight = await firstStep(paint(photo(), (u, v) => u > 93 && u < 118 && v > 53 && v < 78, skin));
    const overTopLeft = await firstStep(paint(photo(), (u, v) => u > -18 && u < 7 && v > -18 && v < 7, skin));
    for (const r of [overBottomRight, overTopLeft]) {
      expect(codes(r)).toEqual(["cardCovered:retake"]);
      expect(r.notes[0].ar).toContain("مغطّى");
    }
  });

  it("a card the photo's edge cuts off, at the side or the foot: a retake saying so, not a covered square", async () => {
    const side = await firstStep(makePhoto({ cards: [{ H: placeCard(9, 4, 1750, 500) }], seed: 22 }));
    const foot = await firstStep(makePhoto({ cards: [{ H: placeCard(9, 4, 700, 1400) }], seed: 23 }));
    for (const r of [side, foot]) expect(codes(r)).toEqual(["cardCut:retake"]);
  });

  it("a card the shop's lights made grey: no card found, but four rough taps, in any order, find it", async () => {
    const grey = () => paint(photo(), (u, v) => u > -9.5 && u < 109.5 && v > -9.5 && v < 69.5, (p, c) => c.map((v, i) => Math.round(p[i] - (p[i] - v) * 0.3))); // its ink 30% as dark
    expect(codes(await firstStep(grey()))).toEqual(["noCard:retake"]);
    const taps = corners.map(([x, y], i) => [x + [14, -12, 10, -16][i], y + [-11, 15, 13, -9][i]]).reverse(); // up to 2 mm off each
    const r = await firstStep(grey(), taps);
    expect(r).toMatchObject({ verdict: "running", next: "lattice" });
    expect(r.opts.taps).toHaveLength(4);
    const off = Math.max(...r.cards![0].corners.map((p, i) => Math.hypot(p[0] - corners[i][0], p[1] - corners[i][1])));
    expect(off).toBeLessThan(3);
  });

  it("four taps on the cloth, nowhere near the card: a retake saying the taps missed it, in both languages", async () => {
    const r = await firstStep(photo(), [[1500, 1200], [2000, 1200], [2000, 1500], [1500, 1500]]);
    expect(codes(r)).toEqual(["tapsMissed:retake"]);
    expect(r.notes[0].en).toMatch(/four taps/);
    expect(r.notes[0].ar).toContain("اللمسات");
  });

  it("a shadow over the cloth: a warning to look at the photo, and the run goes on", async () => {
    const img = photo();
    for (let y = Math.round(img.h * 0.72); y < img.h; y++) for (let x = 0; x < img.w * 3; x++) img.data[y * img.w * 3 + x] = Math.round(img.data[y * img.w * 3 + x] * 0.6);
    const r = await firstStep(img);
    expect(r).toMatchObject({ verdict: "running", next: "lattice" });
    expect(codes(r)).toEqual(["shadow:check"]);
    expect(r.notes[0].en).toMatch(/Look at the photo/);
    expect(r.notes[0].ar).toContain("يُرجى النظر إلى الصورة");
  });

  it("reads each card's angle to the cloth: 0° lying flat, however turned; the tilt of one held above it", () => {
    /* a camera (f 3000 px, a 4000 × 3000 photo) over cloth tilted 25° away from it, 600 mm off */
    const f = 3000, w = 4000, h = 3000;
    const t = (25 * Math.PI) / 180;
    const e1 = [1, 0, 0], e2 = [0, Math.cos(t), Math.sin(t)], n = [0, -Math.sin(t), Math.cos(t)], O = [-50, -30, 600];
    const at = (p: number[]) => [(f * p[0]) / p[2] + w / 2, (f * p[1]) / p[2] + h / 2];
    const on = (u: number, v: number, lift = 0) => O.map((o, k) => o + u * e1[k] + v * e2[k] + lift * n[k]);
    /* the cloth's map, cloth mm → photo px: K [e1 e2 O] */
    const K = [[f, 0, w / 2], [0, f, h / 2], [0, 0, 1]];
    const cols = [e1, e2, O];
    const M = K.map((row) => cols.map((c) => row[0] * c[0] + row[1] * c[1] + row[2] * c[2]));
    const M22 = M[2][2];
    const Mn = M.map((row) => row.map((v) => v / M22));
    const flat = { at: (x: number, y: number) => at(on(20 + x, 10 + y)) };
    const turned = { at: (x: number, y: number) => { const a = (30 * Math.PI) / 180; return at(on(20 + x * Math.cos(a) - y * Math.sin(a), 10 + x * Math.sin(a) + y * Math.cos(a))); } };
    const held = (deg: number) => ({ at: (x: number, y: number) => { const a = (deg * Math.PI) / 180; return at(on(20 + x, 10 + y * Math.cos(a), y * Math.sin(a))); } });
    const [a, b, c, d] = cardAngles([flat, turned, held(6), held(22)], Mn, f, w, h);
    expect(a).toBeLessThan(0.3);
    expect(b).toBeLessThan(0.3);
    expect(Math.abs(c - 6)).toBeLessThan(0.3);
    expect(Math.abs(d - 22)).toBeLessThan(0.3);
  });

  it("the admin's Arabic says «وحدة النقشة» for the print's repeating unit, never «بلاط» or «بلاطة»", () => {
    const values = { px: 30, min: 45, match: 12, way: "along", cm: 20, off: 4.2, deg: 12, a: 2, b: 1, pct: 4.5, k: 2, dE: 3.1, f35: 26 };
    const said = Object.values(SAY as Record<string, { ar: (v: object) => string }>).map((s) => s.ar(values));
    const words = Object.values(ADMIN_WORDS.ar as Record<string, unknown>).filter((v): v is string => typeof v === "string");
    for (const text of [...said, ...words]) expect(text).not.toMatch(/بلاط/);
    expect(ADMIN_WORDS.ar.tileLabel).toContain("وحدة النقشة");
  });
});

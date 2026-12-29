import { describe, expect, it } from "vitest";
import { cleanNudge, NO_NUDGE, NUDGE_TAPS, nudgeGains, nudgeHex, nudgePixels, toLinear } from "./nudge";
import { deltaE } from "../../../tools/fabric-import/auto.mjs";

/**
 * The colour nudge on the review screen (phone fabric round 4): whole taps
 * within reach, no change at zero, the swatch and the tile moved alike, and
 * each tap a small visible step on the floral's colour.
 */

const FLORAL = "#BB9960";
const linear = (hex: string) => [0, 1, 2].map((c) => toLinear(parseInt(hex.slice(1 + 2 * c, 3 + 2 * c), 16) / 255));

describe("the colour nudge", () => {
  it("takes whole taps within reach, and nothing else", () => {
    expect(cleanNudge({ warm: 2, light: -1 })).toEqual({ warm: 2, light: -1 });
    expect(cleanNudge({ warm: 2.4, light: -0.6 })).toEqual({ warm: 2, light: -1 });
    expect(cleanNudge({ warm: 99, light: -99 })).toEqual({ warm: NUDGE_TAPS, light: -NUDGE_TAPS });
    for (const bad of [null, undefined, "warm", [], { warm: "3", light: NaN }, { warm: Infinity }]) expect(cleanNudge(bad)).toEqual(NO_NUDGE);
  });

  it("warmer lifts red and lowers blue; lighter lifts all three alike; zero changes nothing", () => {
    expect(nudgeGains(NO_NUDGE)).toEqual([1, 1, 1]);
    const [r, g, b] = nudgeGains({ warm: 1, light: 0 });
    expect(r).toBe(1.025);
    expect(g).toBe(1);
    expect(b * r).toBeCloseTo(1, 12);
    expect(nudgeGains({ warm: 0, light: 1 })).toEqual([1.05, 1.05, 1.05]);
    expect(nudgeHex(FLORAL, NO_NUDGE)).toBe(FLORAL);
    const px = new Uint8ClampedArray([187, 153, 96, 255, 0, 255, 17, 128]);
    const before = Array.from(px);
    nudgePixels(px, NO_NUDGE);
    expect(Array.from(px)).toEqual(before);
  });

  it("the tile's pixels and the swatch move alike, and the alpha is left alone", () => {
    for (const n of [{ warm: 3, light: 0 }, { warm: -2, light: 2 }, { warm: 0, light: -6 }, { warm: 6, light: 6 }]) {
      const px = new Uint8ClampedArray([0xbb, 0x99, 0x60, 200]);
      nudgePixels(px, n);
      const hex = "#" + Array.from(px.slice(0, 3), (v) => v.toString(16).padStart(2, "0")).join("").toUpperCase();
      expect(hex, JSON.stringify(n)).toBe(nudgeHex(FLORAL, n));
      expect(px[3]).toBe(200);
    }
    expect(nudgeHex(FLORAL, { warm: 2, light: 0 })).not.toBe(FLORAL);
  });

  it("one tap is a small visible step on the floral: about 0.6 warmer, about 1.1 lighter (ΔE2000)", () => {
    const base = linear(FLORAL);
    const step = (warm: number, light: number) => deltaE(base, base.map((v, i) => v * nudgeGains({ warm, light })[i]));
    for (const [w, l, lo, hi] of [[1, 0, 0.5, 0.8], [-1, 0, 0.5, 0.8], [0, 1, 0.9, 1.3], [0, -1, 0.9, 1.3]]) {
      const d = step(w, l);
      expect(d, `${w},${l}`).toBeGreaterThan(lo);
      expect(d, `${w},${l}`).toBeLessThan(hi);
    }
    // the whole reach: six taps each way stays a correction, not a new colour
    expect(step(NUDGE_TAPS, 0)).toBeLessThan(5);
    expect(step(0, -NUDGE_TAPS)).toBeLessThan(8);
  });
});

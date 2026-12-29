/**
 * The colour nudge on the review screen (phone fabric round 4): the user's
 * eye is the last check, so the automatic colour can be moved warmer or
 * cooler, lighter or darker, a tap at a time, while the cloth is held beside
 * the phone. A nudge is a gain on each channel in linear light, as the run's
 * own colour is (`applyGains` in tools/fabric-import/core.mjs), so the tile
 * that is published (round 5) gets exactly what the screen showed.
 *
 * Each tap is a small, just-visible step on the floral's colour: warmer lifts
 * red and lowers blue by 2.5% each (ΔE2000 0.6 a tap); lighter adds 5% light
 * to every channel alike (ΔE2000 1.1 a tap).
 */
export interface Nudge {
  /** taps warmer (+) or cooler (−) */
  warm: number;
  /** taps lighter (+) or darker (−) */
  light: number;
}

export const NUDGE_TAPS = 6; // each way, at most
export const WARM_STEP = 0.025;
export const LIGHT_STEP = 0.05;
export const NO_NUDGE: Nudge = { warm: 0, light: 0 };

/** A nudge as sent by the page: whole taps, within reach. */
export function cleanNudge(v: unknown): Nudge {
  const tap = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? Math.max(-NUDGE_TAPS, Math.min(NUDGE_TAPS, Math.round(x))) : 0);
  const o = (v ?? {}) as Partial<Record<keyof Nudge, unknown>>;
  return { warm: tap(o.warm), light: tap(o.light) };
}

/** The nudge as a gain on red, green and blue, in linear light. */
export function nudgeGains({ warm, light }: Nudge): [number, number, number] {
  const l = (1 + LIGHT_STEP) ** light;
  return [l * (1 + WARM_STEP) ** warm, l, l * (1 + WARM_STEP) ** -warm];
}

export const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
export const toSrgb = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);

/** A #RRGGBB colour with the nudge applied (for the swatch beside the tile). */
export function nudgeHex(hex: string, nudge: Nudge): string {
  const g = nudgeGains(nudge);
  return (
    "#" +
    [0, 1, 2]
      .map((c) => {
        const v = toLinear(parseInt(hex.slice(1 + 2 * c, 3 + 2 * c), 16) / 255) * g[c];
        return Math.round(Math.max(0, Math.min(1, toSrgb(v))) * 255)
          .toString(16)
          .padStart(2, "0");
      })
      .join("")
      .toUpperCase()
  );
}

/**
 * The nudge applied to an image's sRGB bytes (RGBA, as a canvas holds them),
 * in place: each byte to linear light by a table, the gain, and back.
 */
export function nudgePixels(rgba: Uint8ClampedArray, nudge: Nudge): void {
  if (!nudge.warm && !nudge.light) return;
  const g = nudgeGains(nudge);
  const tables = g.map((gain) => {
    const t = new Uint8ClampedArray(256);
    for (let i = 0; i < 256; i++) t[i] = Math.round(Math.max(0, Math.min(1, toSrgb(toLinear(i / 255) * gain))) * 255);
    return t;
  });
  for (let i = 0; i < rgba.length; i += 4) {
    rgba[i] = tables[0][rgba[i]];
    rgba[i + 1] = tables[1][rgba[i + 1]];
    rgba[i + 2] = tables[2][rgba[i + 2]];
  }
}

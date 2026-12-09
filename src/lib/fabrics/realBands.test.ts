import { describe, expect, it } from "vitest";
import { join } from "node:path";
import sharp from "sharp";
import { realFabricRecords } from "@/lib/data/realFabrics";

/**
 * No bands of light in a real fabric's tile. A shadow left in the photo (the
 * phone's, in the card photo of the first fabric) comes back on the dress as a
 * stripe every repeat; so does a tile whose flowers bunch into rows.
 *
 * Each pixel row's mean brightness (relative luminance, the flowers in it
 * too: what the eye averages), smoothed over 2.5 cm (about a flower's width,
 * so a row measures the light and not one flower), wrapping round because the
 * tile repeats; no row may be more than 3% brighter or darker than the tile's
 * mean. Columns likewise. Measured the same way on the dress at 1× (the render
 * with the tile ÷ the render with a flat colour), it gave the same verdicts.
 */
const LIMIT = 0.03;
const SMOOTH_CM = 2.5;

const lin = Float64Array.from({ length: 256 }, (_, i) => {
  const v = i / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
});

/** The worst row and the worst column: departure from the mean, and where (cm from the top or the left). */
async function bands(file: string, cmPerPixel: number) {
  const { data, info } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  const rows = new Float64Array(h);
  const cols = new Float64Array(w);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 3;
      const Y = 0.2126 * lin[data[i]] + 0.7152 * lin[data[i + 1]] + 0.0722 * lin[data[i + 2]];
      rows[y] += Y / w;
      cols[x] += Y / h;
    }
  const worst = (p: Float64Array) => {
    const n = p.length;
    const r = Math.round(SMOOTH_CM / cmPerPixel / 2);
    const sm = Array.from(p, (_, i) => {
      let s = 0;
      for (let d = -r; d <= r; d++) s += p[(((i + d) % n) + n) % n];
      return s / (2 * r + 1);
    });
    const mean = sm.reduce((a, b) => a + b, 0) / n;
    let off = 0;
    let at = 0;
    sm.forEach((v, i) => {
      if (Math.abs(v / mean - 1) > Math.abs(off)) [off, at] = [v / mean - 1, i];
    });
    return { off, atCm: at * cmPerPixel };
  };
  return { rows: worst(rows), cols: worst(cols) };
}

const say = (b: { off: number; atCm: number }) => `${(b.off * 100).toFixed(1)}% at ${b.atCm.toFixed(1)} cm`;

describe("real fabrics: no bands of light in the tile", () => {
  for (const r of realFabricRecords) {
    it(`${r.id}: every row and column within 3% of the mean`, async () => {
      const b = await bands(join(process.cwd(), "public", r.imageUrl.split("?")[0]), r.cmPerPixel);
      expect(Math.abs(b.rows.off), `a band across the tile, ${say(b.rows)}`).toBeLessThanOrEqual(LIMIT);
      expect(Math.abs(b.cols.off), `a band down the tile, ${say(b.cols)}`).toBeLessThanOrEqual(LIMIT);
    });
  }
});

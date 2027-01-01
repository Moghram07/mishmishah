import { describe, expect, it } from "vitest";
import { at } from "./fit";
import { rowSpan } from "./folds";
import { profiles } from "@/lib/mannequin/profile";
import type { BodyEdge } from "@/lib/mannequin/profile";
import { NECKLINE_PATHS } from "./art/female/dressCut";

/**
 * The garments' shapes, worked out faster (2026-12-30) — for the second a
 * phone held still while their code arrived — and to the same numbers: a
 * body edge's row found by halving, as walking the samples found it; an
 * outline's points read once, as reading them every time did.
 */

/* the two, as they were */
function walked(edge: BodyEdge, y: number): number {
  const s = edge.x.map((v, i) => [edge.fromY + i * edge.step, v] as [number, number | null]).filter((p): p is [number, number] => p[1] !== null);
  if (s.length === 0) return 300;
  if (y <= s[0][0]) return s[0][1];
  if (y >= s[s.length - 1][0]) return s[s.length - 1][1];
  for (let i = 1; i < s.length; i++) {
    if (s[i][0] < y) continue;
    const [y0, x0] = s[i - 1];
    const [y1, x1] = s[i];
    return x0 + ((x1 - x0) * (y - y0)) / (y1 - y0);
  }
  return s[s.length - 1][1];
}
function readAfresh(path: string, y: number): [number, number] | null {
  const n = (path.match(/-?[0-9]*[.]?[0-9]+/g) ?? []).map(Number);
  const pts: [number, number][] = [];
  for (let i = 0; i + 1 < n.length; i += 2) pts.push([n[i], n[i + 1]]);
  const xs: number[] = [];
  for (let i = 0; i < pts.length; i++) {
    const [ax, ay] = pts[i];
    const [bx, by] = pts[(i + 1) % pts.length];
    if ((ay <= y && by > y) || (by <= y && ay > y)) xs.push(ax + ((y - ay) * (bx - ax)) / (by - ay));
  }
  return xs.length >= 2 ? [Math.min(...xs), Math.max(...xs)] : null;
}

const isEdge = (v: unknown): v is BodyEdge => !!v && typeof v === "object" && "fromY" in v && "step" in v && Array.isArray((v as BodyEdge).x);

describe("the garments' shapes, worked out faster", () => {
  it("finds a body edge's row by halving to the same number as walking its samples, on every edge of both bodies", () => {
    let checked = 0;
    for (const profile of Object.values(profiles)) {
      const edges = Object.values(profile).filter(isEdge);
      expect(edges.length).toBeGreaterThan(3);
      for (const edge of edges) {
        const from = edge.fromY - 20;
        const to = edge.fromY + edge.x.length * edge.step + 20;
        for (let y = from; y <= to; y += 0.37) {
          expect(Object.is(at(edge, y), walked(edge, y))).toBe(true);
          checked++;
        }
        for (const y of [edge.fromY, edge.fromY + edge.step, edge.fromY + edge.step / 2, NaN, -Infinity, Infinity]) expect(Object.is(at(edge, y), walked(edge, y))).toBe(true);
      }
    }
    expect(checked).toBeGreaterThan(10_000);
  });

  it("reads an outline's points once and answers every row as reading them afresh did, the second time too", () => {
    const outlines = Object.values(NECKLINE_PATHS).flat();
    expect(outlines.length).toBeGreaterThan(10);
    for (const path of outlines)
      for (let pass = 0; pass < 2; pass++)
        for (let y = 80; y <= 700; y += 3.3) expect(rowSpan(path, y)).toEqual(readAfresh(path, y));
  });
});

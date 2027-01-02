import { describe, expect, it } from "vitest";
import { DRESS_EDGE_SPECS, DRESS_POINT_SPEC } from "./art/female/dressCut";
import { builtAgainAsDeclared } from "./edgeRoundTrip";

/**
 * The dress's edges built again as they declare: every kind but the neckline
 * (its shapes are in edgesNeckline1–4), and the dress's points. Split from
 * edges.test.tsx on 2027-01-02, what it checks unchanged.
 */

describe("the dress's edges", () => {
  it("are each built again from what they declare, and each declared shape is listed: every edge but the neckline, and the points", () => {
    expect(DRESS_EDGE_SPECS.some((s) => s.kind === "neckline")).toBe(true);
    builtAgainAsDeclared((kind) => kind !== "neckline");
    expect(DRESS_POINT_SPEC.every().every((k) => JSON.stringify(DRESS_POINT_SPEC.shapedBy(DRESS_POINT_SPEC.choiceFor(k))) === JSON.stringify(k))).toBe(true);
  }, 150_000);
});

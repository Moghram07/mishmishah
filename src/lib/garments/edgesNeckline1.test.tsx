import { describe, it } from "vitest";
import { builtAgainAsDeclared } from "./edgeRoundTrip";

/**
 * The neckline's shapes built again as they declare, the first quarter of
 * them in the order they are listed: split from edges.test.tsx on 2027-01-02,
 * what it checks unchanged.
 */

describe("the dress's edges", () => {
  it("are each built again from what they declare, and each declared shape is listed: the necklines, part 1 of 4", () => {
    builtAgainAsDeclared((kind) => kind === "neckline", 0, 4);
  }, 150_000);
});

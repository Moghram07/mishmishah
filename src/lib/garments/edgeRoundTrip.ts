import { expect } from "vitest";
import { garmentById } from "@/lib/data/garments";
import { DRESS_EDGE_SPECS, dressEdges } from "./art/female/dressCut";
import type { EdgeOffer } from "./edges";

const dress = garmentById("female-dress")!;
const offer: EdgeOffer = { sleeves: dress.sleeves!, skirt: { ...dress.skirt!, waists: dress.skirt!.waists ?? ["natural"] }, buttons: dress.buttons!.offered };

/**
 * The dress's edges built again as they declare (edges.test.tsx's round trip,
 * 2027-01-02: split over several files, as the neckline's thousand shapes alone
 * took most of a minute, and over two and a half under the whole suite). Each
 * shape an edge kind `which` passes declares, made into a choice, declares
 * itself again and gives that edge; the shapes in `parts` runs, one after
 * another, and this the `part`-th (from 0), so the parts together check every
 * shape once.
 */
export function builtAgainAsDeclared(which: (kind: string) => boolean, part = 0, parts = 1) {
  for (const spec of DRESS_EDGE_SPECS.filter((s) => which(s.kind))) {
    const keys = spec.every(offer);
    expect(keys.length, spec.kind).toBeGreaterThan(10);
    for (const key of keys.filter((_, i) => Math.floor((i * parts) / keys.length) === part)) {
      const choice = spec.choiceFor(key);
      /* the round trip: a declared shape, made into a choice, declares itself */
      expect(spec.shapedBy(choice), `${spec.kind} ${JSON.stringify(key)}`).toEqual(key);
      expect(dressEdges(choice).filter((e) => e.kind === spec.kind).length, `${spec.kind} ${JSON.stringify(key)}`).toBeGreaterThan(0);
    }
  }
}

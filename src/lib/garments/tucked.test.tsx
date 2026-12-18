import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MannequinStage } from "@/components/visualizer/MannequinStage";
import { garmentById } from "@/lib/data/garments";
import { fabricById } from "@/lib/data/fabrics";
import { LOOKS } from "@/lib/data/looks";
import { DEFAULT_SKIN_TONE } from "@/lib/data/skinTones";
import { WAISTBAND } from "./art/male/trousersCut";
import { cutFrom, wear } from "./outfit";
import type { Fabric, FabricRegionId, WornGarment } from "@/types";

/*
  The suit's waist (2026-12-18, from the later list): under the jacket's
  button a white patch showed — his shirt's tails, drawn over the trousers.
  A shirt is cut long to be tucked in, and inside a jacket, over trousers,
  it is: nothing of it shows below the waistband's top, so the jacket's
  opening shows the waistband and the fly, as on any suit. Its cuffs, in the
  jacket's cuff windows, still show. Without the jacket it hangs as before.
*/

const draw = (worn: WornGarment[]) => {
  const fabrics: Record<string, Partial<Record<FabricRegionId, Fabric>>> = {};
  for (const w of worn) {
    const regions: Partial<Record<FabricRegionId, Fabric>> = {};
    for (const [r, id] of Object.entries(w.fabrics ?? {})) if (id) regions[r as FabricRegionId] = fabricById(id as string)!;
    fabrics[w.garmentId] = regions;
  }
  return renderToStaticMarkup(
    <MannequinStage outfit={{ bodyType: "male", skinTone: DEFAULT_SKIN_TONE, direction: 0, worn }} fabrics={fabrics} />
  );
};
const tuckMask = (html: string) => html.match(/<mask id="([^"]*tucked-male-shirt)"[^>]*>(.*?)<\/mask>/);
const suit = () => LOOKS.find((l) => l.id === "suit")!.worn();
const without = (worn: WornGarment[], id: string) => worn.filter((w) => w.garmentId !== id);

describe("his shirt, tucked in under a jacket", () => {
  it("in the suit: hidden below the trousers' waistband but in the jacket's cuff windows, the shirt drawn inside that", () => {
    const html = draw(suit());
    const mask = tuckMask(html);
    expect(mask, "no tuck for the suit's shirt").not.toBeNull();
    const [, id, inner] = mask!;
    expect(inner).toContain(`<rect x="0" y="${WAISTBAND[0]}"`);
    expect(inner.match(/<path [^>]*fill="#fff"/g)?.length ?? 0, "its cuffs tucked in too").toBeGreaterThan(0);
    expect(html).toContain(`mask="url(#${id})"`);
  });

  it("not without the jacket, nor without the trousers: then it hangs as before", () => {
    expect(tuckMask(draw(without(suit(), "male-jacket")))).toBeNull();
    const shirtAndJacket = wear(without(without(suit(), "male-trousers"), "male-jacket"), cutFrom(garmentById("male-jacket")!, "fb-navy-pinstripe"));
    expect(tuckMask(draw(shirtAndJacket))).toBeNull();
  });
});

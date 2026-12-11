import type { BodyType, Fabric, WornGarment } from "@/types";
import { garmentById } from "@/lib/data/garments";
import { looksFor, type Look } from "@/lib/data/looks";

/*
  The new phone journey (a prototype, branch mobile-new): the fabric is the
  product, so a ready-made look is a shape to see it on. The look keeps its
  accents — a sailor collar's white, a tie's red — and its main cloth becomes
  the visitor's.
*/

/** The garment worn outermost: what is seen most of — a dress, an abaya, a jacket. */
const outer = (worn: WornGarment[]): WornGarment | undefined => worn[worn.length - 1];

/** The cloth a design is mostly cut from: its outer garment's first part's. */
export function mainCloth(worn: WornGarment[]): string | undefined {
  const o = outer(worn);
  if (!o) return undefined;
  const first = garmentById(o.garmentId)?.fabricRegions[0];
  return (first && o.fabrics[first]) || Object.values(o.fabrics)[0];
}

/** Every part cut from one cloth, cut from another instead; the rest as it was. */
export function swapCloth(worn: WornGarment[], from: string, to: string): WornGarment[] {
  return worn.map((w) => ({
    ...w,
    fabrics: Object.fromEntries(Object.entries(w.fabrics).map(([region, id]) => [region, id === from ? to : id])),
  }));
}

/** A look, its main cloth the given fabric. */
export function lookIn(look: Look, fabricId: string): WornGarment[] {
  const worn = look.worn();
  const from = mainCloth(worn);
  return from ? swapCloth(worn, from, fabricId) : worn;
}

/** Whether a fabric is cut for a look's outer garment. */
const suitsLook = (fabric: Fabric, look: Look) => {
  const o = outer(look.worn());
  return !!o && fabric.suits.includes(o.garmentId);
};

/** The first look for a body that the fabric suits — or its first look, when it suits none. */
export function lookOn(body: BodyType, fabric: Fabric): Look {
  const looks = looksFor(body);
  return looks.find((l) => suitsLook(fabric, l)) ?? looks[0];
}

/** The look a fabric opens on: hers if the fabric suits one of hers, his if only his. */
export function lookFor(fabric: Fabric): Look {
  for (const body of ["female", "male"] as const) {
    const l = looksFor(body).find((x) => suitsLook(fabric, x));
    if (l) return l;
  }
  return looksFor("female")[0];
}

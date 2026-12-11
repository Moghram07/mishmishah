import type { BodyType, Fabric, WornGarment } from "@/types";
import { defaultGarment, garmentById, garmentsFor } from "@/lib/data/garments";
import { looksFor, type Look } from "@/lib/data/looks";
import { cutFrom } from "@/lib/garments/outfit";

/*
  The phone's journey: the fabric is the product. It opens on a plain look —
  her dress, his thobe, cut whole from it — so the fabric fills the figure; a
  ready-made look is a shape to see it on, keeping its accents (a sailor
  collar's white, a tie's red) while its main cloth becomes the visitor's.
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

/** Whether a fabric is cut for a garment: one that names nothing it suits is cut for anything. */
export const suitsGarment = (fabric: Fabric, garmentId: string) => fabric.suits.length === 0 || fabric.suits.includes(garmentId);

/** Whether a fabric is cut for a look's outer garment. */
const suitsLook = (fabric: Fabric, look: Look) => {
  const o = outer(look.worn());
  return !!o && suitsGarment(fabric, o.garmentId);
};

/** Whether a fabric is cut for something a body wears. */
export const suitsBody = (fabric: Fabric, body: BodyType) => garmentsFor(body).some((g) => suitsGarment(fabric, g.id));

/** «لها / له»: the bodies a fabric is cut for — hers first. Never none: a fabric for no one is shown on her. */
export function sidesFor(fabric: Fabric): BodyType[] {
  const sides = (["female", "male"] as const).filter((b) => suitsBody(fabric, b));
  return sides.length ? sides : ["female"];
}

/**
 * The plain look: the body's own garment — her dress, his thobe — cut whole
 * from the fabric, no collar, scarf or stripes in another cloth. A fabric not
 * cut for that garment goes on the first ready-made look it suits instead,
 * its main cloth the fabric.
 */
export function plainWorn(body: BodyType, fabric: Fabric): WornGarment[] {
  const g = defaultGarment(body);
  if (suitsGarment(fabric, g.id)) return [cutFrom(g, fabric.id)];
  const look = looksFor(body).find((l) => suitsLook(fabric, l));
  return look ? lookIn(look, fabric.id) : [cutFrom(g, fabric.id)];
}

/** The first look for a body that the fabric suits — or its first look, when it suits none. */
export function lookOn(body: BodyType, fabric: Fabric): Look {
  const looks = looksFor(body);
  return looks.find((l) => suitsLook(fabric, l)) ?? looks[0];
}

/** The looks of a body the fabric suits, in their order — all of them when it suits none, so the row is never empty. */
export function looksIn(body: BodyType, fabric: Fabric): Look[] {
  const looks = looksFor(body);
  const fit = looks.filter((l) => suitsLook(fabric, l));
  return fit.length ? fit : looks;
}

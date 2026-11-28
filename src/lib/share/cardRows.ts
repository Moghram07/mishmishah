import type { Fabric, FabricRegionId, Garment, Localized, WornGarment } from "@/types";
import { regionsOf } from "@/lib/garments/outfit";
import { regionLabel } from "@/lib/data/fabricRegions";

/**
 * The share picture's list: one row per fabric, with the parts cut from it —
 *
 *     كتّان بستان المشمش: الأعلى، الأسفل، الياقة، الكبك، الحزام
 *     كريب أسود: الشرائط، الربطة
 *
 * One garment on its own names its parts. Several name the garments: a
 * garment whose own parts are all one cloth goes by its name under that
 * cloth, its collar, cuffs or belt in the same cloth with it; anything of it
 * in another cloth goes by the garment and the part — «قميص · الربطة».
 * Outermost first: what is seen first is listed first. More than four
 * fabrics: the first three, and how many more.
 */
export interface CardRow {
  fabric: Fabric;
  /** What is cut from it, in the picture's language. */
  parts: string[];
}

export interface CardList {
  rows: CardRow[];
  /** The fabrics left out past the first three, when there are more than four. */
  more: number;
}

/** The most rows the list shows, «+2 أخرى» counted as one. */
export const MOST_ROWS = 4;

export function cardList(
  /** The garments the picture shows, innermost first — `visibleStack`. */
  shown: readonly { garment: Garment; worn: WornGarment }[],
  /** The cloth a part is drawn in. */
  clothOf: (garmentId: string, region: FabricRegionId) => Fabric,
  pick: (words: Localized) => string
): CardList {
  const rows: CardRow[] = [];
  const add = (fabric: Fabric, part: string) => {
    const row = rows.find((r) => r.fabric.id === fabric.id);
    if (!row) rows.push({ fabric, parts: [part] });
    else if (!row.parts.includes(part)) row.parts.push(part);
  };
  const single = shown.length === 1;
  for (const { garment, worn } of [...shown].reverse()) {
    const cloth = (region: FabricRegionId) => clothOf(garment.id, region);
    const part = (region: FabricRegionId) => pick(regionLabel(region));
    const regions = regionsOf(garment, worn);
    if (single) {
      for (const region of regions) add(cloth(region), part(region));
      continue;
    }
    const name = pick(garment.name);
    const own = garment.fabricRegions.map(cloth);
    const main = own.every((f) => f.id === own[0].id) ? own[0] : undefined;
    if (main) add(main, name);
    for (const region of regions) {
      const fabric = cloth(region);
      if (main && fabric.id === main.id) continue;
      add(fabric, `${name} · ${part(region)}`);
    }
  }
  return rows.length > MOST_ROWS ? { rows: rows.slice(0, MOST_ROWS - 1), more: rows.length - (MOST_ROWS - 1) } : { rows, more: 0 };
}

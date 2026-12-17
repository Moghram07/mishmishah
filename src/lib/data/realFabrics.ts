import type { ColorFamily, FabricMaterial, FabricTexture, ImageFabric, Localized, PatternFamily } from "@/types";
import { COLOR_FAMILIES } from "@/lib/fabrics/filters";
import records from "./realFabrics.json";

/**
 * The real fabrics: cloth photographed and measured by the private import
 * tool (`tools/fabric-import`), which writes each one's tile to
 * `public/fabrics/real/` and its record to `realFabrics.json`. Each is shown
 * as «قماش حقيقي» — a real fabric — not «عيّنة»: no shop, no price, no stock
 * yet. Its size is its own, measured against the printed calibration card
 * (or the tape) in its photo.
 */
export interface RealFabricRecord {
  id: string;
  name: Localized;
  material: string;
  colorFamily: string;
  pattern: string;
  widthCm: number;
  suits: string[];
  imageUrl: string;
  tilePx: number;
  /** An oblong tile's height and an offset repeat's shift — see `ImageFabric`. */
  tileHeightPx?: number;
  shiftCm?: number;
  cmPerPixel: number;
  color: string;
  /** How the tile was made from its photo — kept so it can be made again or checked. */
  source: {
    photo: string;
    pxPerCm: number;
    perspectiveDrift: number;
    rulerOff: number | null;
    lightSpread: number;
    gains: number[];
    imported: string;
    [more: string]: unknown;
  };
}

export const realFabricRecords = records as RealFabricRecord[];

/** The surface a cloth of this type is drawn with, as the samples of that type are. */
const TEXTURE: Record<FabricMaterial, FabricTexture> = {
  cotton: "smooth",
  linen: "woven",
  silk: "smooth",
  wool: "woven",
  velvet: "pile",
  denim: "woven",
  chiffon: "sheer",
  crepe: "smooth",
  leather: "smooth",
  jersey: "knit",
  nida: "smooth",
  satin: "smooth",
};

/** Patterns with a way to them: a stripe, a check — offered a direction. A scattered print has none. */
const DIRECTIONAL: readonly PatternFamily[] = ["stripe", "plaid", "houndstooth", "herringbone"];

export const realFabrics: ImageFabric[] = realFabricRecords.map((r) => {
  const family = COLOR_FAMILIES.find((c) => c.id === r.colorFamily)!;
  const material = r.material as FabricMaterial;
  const pattern = r.pattern as PatternFamily;
  return {
    id: r.id,
    name: r.name,
    source: "image",
    imageUrl: r.imageUrl,
    cmPerPixel: r.cmPerPixel,
    tilePx: r.tilePx,
    ...(r.tileHeightPx ? { tileHeightPx: r.tileHeightPx } : {}),
    ...(r.shiftCm ? { shiftCm: r.shiftCm } : {}),
    pattern,
    widthCm: r.widthCm,
    imported: r.source.imported,
    directional: DIRECTIONAL.includes(pattern),
    color: r.color,
    material,
    colorName: family.name,
    colorFamily: r.colorFamily as ColorFamily,
    texture: TEXTURE[material],
    categories: ["fashion"],
    suits: r.suits,
  };
});

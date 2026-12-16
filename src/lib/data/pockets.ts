import type { Garment, PocketsId } from "@/types";

/**
 * A dress's pockets, by name: none, or a slit in each side seam at her hip
 * «جيوب جانبية». The drawing is `pocketSlits` in `art/female/dressCut.ts`.
 */
export interface Pockets {
  id: PocketsId;
  name: { en: string; ar: string };
}

const POCKET_NAMES: Record<PocketsId, { en: string; ar: string }> = {
  none: { en: "None", ar: "بدون" },
  side: { en: "Side pockets", ar: "جيوب جانبية" },
};

/** The pockets a garment offers, none first. */
export const pocketsFor = (garment: Garment): Pockets[] =>
  (garment.pockets?.offered ?? []).map((id) => ({ id, name: POCKET_NAMES[id] }));

import type { BeltId, BowAtId, ButtonColorId, ButtonRowsId, ButtonsId, Garment, SkirtShapeId } from "@/types";
import { beltsOn, buttonsOn } from "@/lib/garments/closures";

/**
 * A dress's buttons and belts, by name. Which a dress can wear on which cut
 * is decided in `lib/garments/closures.ts` — buttons down a straight centre
 * front only, a belt on any cut but a wrap — and read from there, so the
 * picker and the drawing cannot disagree.
 */
export interface Choice<Id extends string> {
  id: Id;
  name: { en: string; ar: string };
}

const BUTTON_NAMES: Record<ButtonsId, { en: string; ar: string }> = {
  none: { en: "None", ar: "بدون" },
  waist: { en: "To the waist", ar: "حتى الخصر" },
  hem: { en: "All the way down", ar: "حتى الأسفل" },
};

/* the colour of every button on it, together */
const BUTTON_COLOR_NAMES: Record<ButtonColorId, { en: string; ar: string }> = {
  dark: { en: "Dark", ar: "غامقة" },
  pearl: { en: "Pearl", ar: "لؤلؤية" },
};

const BUTTON_ROW_NAMES: Record<ButtonRowsId, { en: string; ar: string }> = {
  one: { en: "One row", ar: "صف واحد" },
  two: { en: "Two rows", ar: "صفّان" },
};

const BELT_NAMES: Record<BeltId, { en: string; ar: string }> = {
  none: { en: "None", ar: "بدون" },
  /* in any cloth now, the dress's own to begin with — see `clothOf` */
  self: { en: "Fabric", ar: "قماش" },
  brown: { en: "Brown leather", ar: "جلد بني" },
  black: { en: "Black leather", ar: "جلد أسود" },
  /* soft bands tied in a belt bow, each in its own cloth — see `SASHES` */
  sash: { en: "Sash", ar: "حزام فيونكة" },
  ribbon: { en: "Ribbon", ar: "شريطة" },
  /* two tabs from the side seams, buttoned, a pleat below each — photo 4's; see `halfBeltFor` */
  half: { en: "Half belt", ar: "نصف حزام" },
};

/** Where a sash's bow is tied, by name — see `bowPlacesOf`. */
const BOW_AT_NAMES: Record<BowAtId, { en: string; ar: string }> = {
  front: { en: "Front", ar: "من الأمام" },
  side: { en: "Side", ar: "من الجنب" },
};

/** The places a sash's bow can be tied, by name, in the order given. */
export const bowPlacesFor = (places: readonly BowAtId[]): Choice<BowAtId>[] => places.map((id) => ({ id, name: BOW_AT_NAMES[id] }));

/** The buttons a garment can be worn with, cut as it is: none where its cut cannot be buttoned, and only to the waist over a mermaid. */
export const buttonsFor = (garment: Garment, cut: string | undefined, shape?: SkirtShapeId): Choice<ButtonsId>[] =>
  garment.buttons && cut ? buttonsOn(cut, garment.buttons.offered, shape).map((id) => ({ id, name: BUTTON_NAMES[id] })) : [];

/** The colours a garment's buttons come in, by name, dark first. */
export const buttonColorsFor = (garment: Garment): Choice<ButtonColorId>[] =>
  (garment.buttonColors?.offered ?? []).map((id) => ({ id, name: BUTTON_COLOR_NAMES[id] }));

/** Rows of buttons, by name, in the order given — see `buttonRowsOffered`. */
export const buttonRowsFor = (rows: readonly ButtonRowsId[]): Choice<ButtonRowsId>[] => rows.map((id) => ({ id, name: BUTTON_ROW_NAMES[id] }));

/** The belts a garment can be worn with, cut as it is: none on a cut that ties its own. */
export const beltsFor = (garment: Garment, cut: string | undefined): Choice<BeltId>[] =>
  garment.belts && cut ? beltsOn(cut, garment.belts.offered).map((id) => ({ id, name: BELT_NAMES[id] })) : [];

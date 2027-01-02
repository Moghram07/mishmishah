import type { BodyZone } from "@/types";

/*
  A tap on the phone's figure changes the part tapped (2026-12-25): what was
  under the finger — the stage's `StageHit` — to the sheet it opens. The
  sheets are the ones «التصميم» already has; this only says which:

  - the skin (the face, the arms, the legs) → the skin tone;
  - a jacket or an abaya, worn over the rest → its own list of parts;
  - a sleeve → the sleeves; the top → the neckline (or the collar);
  - a skirt or trousers → their shape and length;
  - a collar, a tie, a belt, a cuff, a placket → its own, where it has one.

  A sleeve is cut in one with its bodice, in one region of cloth, so which
  of the two was tapped is told by the body's zones under the point: the
  arms' are the sleeve's.
*/

/** What the stage found under a point — see `StageHit` in `MannequinStage.tsx`. */
export interface TapHit {
  kind: "skin" | "garment";
  garmentId?: string;
  region?: string;
  layer?: string;
  zones: readonly BodyZone[];
}

export type TapOpen = { kind: "skin" } | { kind: "part"; ids: string[] } | { kind: "custom" };

export interface TapTarget {
  /** The garment whose sheet opens; null for the skin. */
  garmentId: string | null;
  /** The sheet: the skin tone; the first of these parts the garment offers (else its list of parts); or its list of parts. */
  open: TapOpen;
  /** Whether it is a small part, whose touch area reaches past its drawing — see `touchSize`. */
  small: boolean;
}

export const ARM_ZONES: readonly BodyZone[] = ["upperArm", "forearm", "hand"];
const LEG_ZONES: readonly BodyZone[] = ["hip", "thigh", "knee", "calf", "foot"];

/** The layers a part of its own is drawn in — see `GARMENT_LAYERS` — and the parts each opens, the first the garment offers. */
const LAYER_PARTS: Record<string, string[]> = {
  collar: ["collar", "neckline"],
  fall: ["collar", "neckline"],
  collarTrim: ["collar", "neckline"],
  bandButtons: ["collar", "buttons", "neckline"],
  tie: ["tie"],
  belt: ["belt"],
  buckle: ["belt"],
  cuffs: ["cuff", "sleeve"],
  buttons: ["buttons", "front", "neckline"],
  trim: ["buttons", "front", "neckline"],
};

/** The garment's kind, as `Garment.category` says it. */
export type TapGarment = { id: string; category: string };

export function tapTarget(hit: TapHit | null, garment: TapGarment | undefined): TapTarget | null {
  if (!hit) return null;
  if (hit.kind === "skin") return { garmentId: null, open: { kind: "skin" }, small: false };
  if (!garment) return null;
  /* worn over the rest: its own sheet, whatever part of it was tapped */
  if (garment.category === "outerwear") return { garmentId: garment.id, open: { kind: "custom" }, small: false };
  const ownLayer = hit.layer && hit.layer !== "cloth" ? LAYER_PARTS[hit.layer] : undefined;
  if (ownLayer) return { garmentId: garment.id, open: { kind: "part", ids: ownLayer }, small: true };
  if (hit.region === "placket") return { garmentId: garment.id, open: { kind: "part", ids: LAYER_PARTS.buttons }, small: true };
  if (hit.region === "bottom" || garment.category === "bottom") return { garmentId: garment.id, open: { kind: "part", ids: ["skirt", "leg", "waist"] }, small: false };
  const onArm = hit.zones.some((z) => ARM_ZONES.includes(z));
  if (onArm) return { garmentId: garment.id, open: { kind: "part", ids: ["sleeve"] }, small: true };
  /* a thobe or a long top, below the waist: its skirt where it has one, else its list of parts */
  const onLegs = hit.zones.length > 0 && hit.zones.every((z) => LEG_ZONES.includes(z));
  if (onLegs) return { garmentId: garment.id, open: { kind: "part", ids: ["skirt", "leg"] }, small: false };
  return { garmentId: garment.id, open: { kind: "part", ids: ["neckline", "collar"] }, small: false };
}

/** The same part, for comparing what two points found. */
export const targetKey = (t: TapTarget) => `${t.garmentId ?? "skin"}|${t.open.kind === "part" ? t.open.ids[0] : t.open.kind}`;

/** How big a touch target must be (CSS px): smaller parts take touches this far round them — Apple's 44 pt. */
export const TOUCH_PX = 44;

/** An arm's width on the canvas (units): about 8 cm. A sleeve is as wide as the arm in it. */
export const ARM_UNITS = 42;

/**
 * Of what the points round a tap found, the one meant: the part under the
 * finger, unless a small part is within its own touch area of it — its
 * drawing grown to `TOUCH_PX` across. A tap on the empty background takes
 * only a small part, so the space round the figure stays empty.
 *
 * `found` is each point's target with its distance from the tap (0 for the
 * tap's own point) and the size its part shows on screen (px).
 */
export function chooseTarget(found: readonly { target: TapTarget; px: number; size: number }[]): TapTarget | null {
  const exact = found.find((f) => f.px === 0)?.target ?? null;
  /* a small part under the finger is the one meant */
  if (exact?.small) return exact;
  let best: { target: TapTarget; reach: number } | null = exact ? { target: exact, reach: 0 } : null;
  for (const f of found) {
    if (!f.target.small || (exact && targetKey(f.target) === targetKey(exact))) continue;
    const reach = f.px - Math.max(0, (TOUCH_PX - f.size) / 2);
    if (reach >= 0) continue;
    if (!best || reach < best.reach) best = { target: f.target, reach };
  }
  return best?.target ?? null;
}

/**
 * A tap that points (2026-12-26): the part found, named, with what its
 * bubble offers — its design, and the cloth of the region it is cut in
 * (`cloth`, none for the skin) — and the point on it the bubble is beside.
 */
export interface TapPoint {
  target: TapTarget;
  /** The part's name: «الكم», «الأعلى», «التنورة», a garment's own name, «البشرة». */
  name: string;
  /** The region of cloth the part is cut in, and what its button says: «قماش الأعلى» for a sleeve. */
  cloth: { region: string; label: string } | null;
  /** Where on the screen the part was found: the tap, or the nearest point of a small part it reached. */
  at: { x: number; y: number };
}

/** The region a part drawn in a layer of its own is cut from, where the garment has one of that name. */
export const LAYER_REGION: Record<string, string> = {
  collar: "collar",
  fall: "collar",
  collarTrim: "collar",
  bandButtons: "collar",
  tie: "tie",
  belt: "belt",
  buckle: "belt",
  cuffs: "cuff",
};

type Words = { en: string; ar: string };

/**
 * The part's name, and the region of cloth it is cut in with what its button
 * says — «قماش الأعلى» for a sleeve: the phone's bubble and desktop's label
 * say the same (2027-01-02). `garment`: the garment found, as worn — its name
 * and its regions of cloth (`regionsOf`); null where it is not on the figure.
 */
export function partWords(
  target: TapTarget,
  hit: { region?: string; layer?: string },
  garment: { name: Words; regions: readonly string[] } | null,
  pick: (w: Words) => string,
  regionName: (region: string) => Words
): Pick<TapPoint, "name" | "cloth"> {
  if (target.open.kind === "skin" || !target.garmentId) return { name: pick({ en: "Skin", ar: "البشرة" }), cloth: null };
  if (!garment) return { name: "", cloth: null };
  const { regions } = garment;
  const own = hit.layer && hit.layer !== "cloth" ? LAYER_REGION[hit.layer] : undefined;
  const region = hit.region && regions.includes(hit.region) ? hit.region : own && regions.includes(own) ? own : regions[0];
  const label = (r: string) => (regions.length > 1 ? regionName(r) : garment.name);
  const clothOf = (l: Words) => pick({ en: `${l.en} fabric`, ar: `قماش ${l.ar}` });
  const cloth = region ? { region, label: clothOf(label(region)) } : null;
  const first = target.open.kind === "part" ? target.open.ids[0] : undefined;
  const name =
    target.open.kind === "custom"
      ? pick(garment.name)
      : first === "sleeve"
        ? pick(regionName("sleeve"))
        : first === "skirt"
          ? regions.includes("bottom")
            ? pick({ en: "Skirt", ar: "التنورة" })
            : pick(garment.name)
          : first === "neckline"
            ? regions.includes("top")
              ? pick(regionName("top"))
              : pick(garment.name)
            : hit.region === "placket"
              ? pick(regionName("placket"))
              : own
                ? pick(regionName(own))
                : first === "buttons"
                  ? pick({ en: "Buttons", ar: "الأزرار" })
                  : pick(garment.name);
  return { name, cloth };
}

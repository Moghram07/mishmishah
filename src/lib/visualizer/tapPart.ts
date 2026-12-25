import type { BodyZone } from "@/types";

/** A piece of what lights up: a silhouette through a mask, or an element itself — see `GlowPiece` in `MannequinStage.tsx`. */
export type GlowPiece = { mask: string; clip?: string } | { use: string };

/*
  A tap on the phone's figure changes the part tapped (2026-12-25): what was
  under the finger — the stage's `StageHit` — to the sheet it opens and what
  lights up. The sheets are the ones «التصميم» already has; this only says
  which:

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
  /** `over`: what lies over the part (garments worn over it, the bare arms in front), cut out of its glow; `plus`: drawn after that cut — the arms in front, for the skin. */
  glow: { skin?: GlowPiece[]; garment?: GlowPiece[]; layer?: GlowPiece[]; region?: GlowPiece[]; over?: GlowPiece[]; plus?: GlowPiece[] };
}

export type TapOpen = { kind: "skin" } | { kind: "part"; ids: string[] } | { kind: "custom" };

export interface TapTarget {
  /** The garment whose sheet opens; null for the skin. */
  garmentId: string | null;
  /** The sheet: the skin tone; the first of these parts the garment offers (else its list of parts); or its list of parts. */
  open: TapOpen;
  /** What lights up, kept to the body's zones in `clip` or out of those in `cut`, less what lies over it (`over`), with `plus` after. */
  glow: { pieces: GlowPiece[]; clip?: BodyZone[]; cut?: BodyZone[]; over?: GlowPiece[]; plus?: GlowPiece[] };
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
  const t = target(hit, garment);
  if (!t || !hit) return t;
  /* what lies over the part is cut out of its glow — the skin's also has the arms in front put back after */
  const { over, plus } = hit.glow;
  return over || plus ? { ...t, glow: { ...t.glow, ...(over ? { over } : {}), ...(plus ? { plus } : {}) } } : t;
}

function target(hit: TapHit | null, garment: TapGarment | undefined): TapTarget | null {
  if (!hit) return null;
  if (hit.kind === "skin") return { garmentId: null, open: { kind: "skin" }, glow: { pieces: hit.glow.skin ?? [] }, small: false };
  if (!garment || !hit.glow.garment) return null;
  const whole = { pieces: hit.glow.garment };
  /* worn over the rest: its own sheet, whatever part of it was tapped */
  if (garment.category === "outerwear") return { garmentId: garment.id, open: { kind: "custom" }, glow: whole, small: false };
  const region = hit.glow.region ? { pieces: hit.glow.region } : whole;
  const ownLayer = hit.layer && hit.layer !== "cloth" ? LAYER_PARTS[hit.layer] : undefined;
  if (ownLayer) return { garmentId: garment.id, open: { kind: "part", ids: ownLayer }, glow: hit.glow.layer ? { pieces: hit.glow.layer } : region, small: true };
  if (hit.region === "placket") return { garmentId: garment.id, open: { kind: "part", ids: LAYER_PARTS.buttons }, glow: region, small: true };
  if (hit.region === "bottom" || garment.category === "bottom") return { garmentId: garment.id, open: { kind: "part", ids: ["skirt", "leg", "waist"] }, glow: region, small: false };
  const onArm = hit.zones.some((z) => ARM_ZONES.includes(z));
  if (onArm) return { garmentId: garment.id, open: { kind: "part", ids: ["sleeve"] }, glow: { ...region, clip: [...ARM_ZONES] }, small: true };
  /* a thobe or a long top, below the waist: its skirt where it has one, else its list of parts */
  const onLegs = hit.zones.length > 0 && hit.zones.every((z) => LEG_ZONES.includes(z));
  if (onLegs) return { garmentId: garment.id, open: { kind: "part", ids: ["skirt", "leg"] }, glow: region, small: false };
  return { garmentId: garment.id, open: { kind: "part", ids: ["neckline", "collar"] }, glow: { ...region, cut: [...ARM_ZONES] }, small: false };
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

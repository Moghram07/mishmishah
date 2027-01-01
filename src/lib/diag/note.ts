/**
 * The app's few words to the diagnostic mode (`flag.ts`): one call each,
 * nothing at all with the mode off — the probe sets the hook only when it
 * starts, and nothing here imports it.
 */

/** A picture drawn for the phone took `ms` of the page's time. */
export function diagPicture(ms: number): void {
  (globalThis as { __diagPicture?: (ms: number) => void }).__diagPicture?.(ms);
}

/**
 * A picture of the phone's figure (2027-01-01, `stagePictures.ts`): the soft
 * one, the sharp one or a glow — its size, the page's time it took, whether
 * it passed its check and why not; for a sharp one its pieces. `shown`: not a
 * drawing but the soft picture coming on screen, that long after the change
 * it is of.
 */
export interface StageRecord {
  kind: "soft" | "sharp" | "glow";
  size: string;
  times?: number;
  ms: number;
  draw?: number;
  ok: boolean;
  why?: string;
  attempt?: number;
  kb?: number;
  pieces?: { n: number; longest: number; typical: number; total: number };
  /** The sharp picture: from its first step to its last, the quiet waits between them left out. */
  after?: number;
  shown?: number;
}

export function diagStage(r: StageRecord): void {
  (globalThis as { __diagStage?: (r: StageRecord) => void }).__diagStage?.(r);
}

/** A drag or a pinch on the phone's figure: from the finger touching to the frame the figure first moved in, and how much of that the page took to see the touch. */
export function diagMove(r: { touch: number; seen: number }): void {
  (globalThis as { __diagMove?: (r: { touch: number; seen: number }) => void }).__diagMove?.(r);
}

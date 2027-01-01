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
  /**
   * A soft picture that passed: its second drawing (round 4) — its page time,
   * and how far apart the two were at most, in levels a block; `redrawn`, it
   * agreed only once the second was drawn again; `twice`, two full drawings
   * the same to the byte, the half size the one that differed.
   */
  second?: { ms: number; worst: number; redrawn?: boolean; twice?: boolean };
  /** A glow not ready soon enough after its tap (round 4): never shown — late, it is worse than none; `ms`, how long after. */
  skipped?: boolean;
}

export function diagStage(r: StageRecord): void {
  (globalThis as { __diagStage?: (r: StageRecord) => void }).__diagStage?.(r);
}

/**
 * A design asked for on the phone's stage (round 4, the user's ask: a line
 * for each design tapped, shown or not and why): `n` the stage's count of
 * them since it opened, `at` when (the page's clock), `what` the design as a
 * link writes it. `trying`: its soft picture not on screen yet — `tries` so
 * far, `why` the last one failed; `shown`: on screen `ms` after it was asked
 * for; `gone`: another design asked for before it showed. One line each:
 * the same `n` again is the same design, further on.
 */
export interface DesignRecord {
  n: number;
  at: number;
  what: string;
  state: "trying" | "shown" | "gone";
  tries: number;
  why?: string;
  ms?: number;
}

export function diagDesign(r: DesignRecord): void {
  (globalThis as { __diagDesign?: (r: DesignRecord) => void }).__diagDesign?.(r);
}

/** Whether the diagnostic mode is listening: what is worth working out only for it. */
export function diagListening(): boolean {
  return typeof (globalThis as { __diagDesign?: unknown }).__diagDesign === "function";
}

/** A drag or a pinch on the phone's figure: from the finger touching to the frame the figure first moved in, and how much of that the page took to see the touch. */
export function diagMove(r: { touch: number; seen: number }): void {
  (globalThis as { __diagMove?: (r: { touch: number; seen: number }) => void }).__diagMove?.(r);
}

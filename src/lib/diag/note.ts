/**
 * The app's few words to the diagnostic mode (`flag.ts`): one call each,
 * nothing at all with the mode off — the probe sets the hook only when it
 * starts, and nothing here imports it.
 */

/** A picture drawn for the phone took `ms` of the page's time. */
export function diagPicture(ms: number): void {
  (globalThis as { __diagPicture?: (ms: number) => void }).__diagPicture?.(ms);
}

/** The flat picture of the whole figure the phone's stage moves was drawn, holding the page up for `ms`. */
export function diagFlat(ms: number): void {
  (globalThis as { __diagFlat?: (ms: number) => void }).__diagFlat?.(ms);
}

/** The phone's stage was moved before its flat picture was drawn: held to what its own picture covers until it was. */
export function diagFlatWait(): void {
  (globalThis as { __diagFlatWait?: () => void }).__diagFlatWait?.();
}

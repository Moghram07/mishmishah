/**
 * The app's few words to the diagnostic mode (`flag.ts`): one call each,
 * nothing at all with the mode off — the probe sets the hook only when it
 * starts, and nothing here imports it.
 */

/** A picture drawn for the phone took `ms` of the page's time. */
export function diagPicture(ms: number): void {
  (globalThis as { __diagPicture?: (ms: number) => void }).__diagPicture?.(ms);
}

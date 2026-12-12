/*
  The pictures the phone has drawn this visit, by key — kept apart from the
  drawing itself (`lookPictures.ts`), so a page can show one already made
  without loading what draws them.
*/
export const made = new Map<string, string>();

/** A picture already made, if it is. */
export const madePicture = (key: string) => made.get(key);

const wanted = new Map<string, number>();
/**
 * A picture on screen, and so wanted — until the function handed back is
 * called, as it leaves. One asked for only while wanted (a part's options,
 * the home's dress) is passed over when its turn comes if it no longer is:
 * a sheet closed mid-way leaves nothing drawing behind it.
 */
export function wantPicture(key: string): () => void {
  wanted.set(key, (wanted.get(key) ?? 0) + 1);
  return () => {
    const n = (wanted.get(key) ?? 1) - 1;
    if (n > 0) wanted.set(key, n);
    else wanted.delete(key);
  };
}
export const isWanted = (key: string) => wanted.has(key);

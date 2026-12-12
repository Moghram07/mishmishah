import type { ColorFamily, Fabric } from "@/types";
import { hasPrint, isReal, swatchOrder } from "@/lib/fabrics/filters";

/**
 * The phone home's fabrics in its order: the first real fabric, on a dress;
 * then the other real ones; then the printed samples; then the plain ones —
 * each in the library's colour order, and only the colour chosen, if one is.
 */
export function homeTiles(fabrics: readonly Fabric[], colour: ColorFamily | null) {
  const all = swatchOrder(fabrics).filter((f) => colour === null || f.colorFamily === colour);
  const real = all.filter(isReal);
  return {
    dress: real[0] ?? null,
    real: real.slice(1),
    printed: all.filter((f) => !isReal(f) && hasPrint(f)),
    plain: all.filter((f) => !isReal(f) && !hasPrint(f)),
  };
}

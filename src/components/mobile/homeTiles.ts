import type { Fabric, PatternFamily } from "@/types";
import { hasPrint, isReal, patternOf, swatchOrder } from "@/lib/fabrics/filters";

/**
 * The six patterns the home shows first — stripes, checks, a houndstooth,
 * dots: of our drawn samples, the ones that read as cloth (the user's pick,
 * 2026-12-13). One missing from the library is simply skipped.
 */
export const HOME_FIRST = ["fb-navy-wide-stripe", "fb-blue-gingham", "fb-red-tartan", "fb-houndstooth", "fb-blue-pinstripe", "fb-navy-small-dot"];

/** The drawn patterns that read as pictures rather than cloth — flowers, paisley, damask, big diamonds: last. */
export const PICTURE_LIKE: ReadonlySet<PatternFamily> = new Set<PatternFamily>(["floral", "paisley", "damask", "geometric"]);

/**
 * The phone home's fabrics in its order: the real ones, each on its dress;
 * then our printed samples — the six that read as cloth first, the ones that
 * read as pictures last; then the plain ones — one of each colour first, then
 * the near twins (the other whites, blacks, navies). Within each, the
 * library's colour order.
 */
export function homeTiles(fabrics: readonly Fabric[]) {
  const all = swatchOrder(fabrics);
  const printed = all.filter((f) => !isReal(f) && hasPrint(f));
  const plain = all.filter((f) => !isReal(f) && !hasPrint(f));
  const first = HOME_FIRST.map((id) => printed.find((f) => f.id === id)).filter((f): f is Fabric => !!f);
  const last = printed.filter((f) => !first.includes(f) && PICTURE_LIKE.has(patternOf(f)!));
  const colours = new Set<string>();
  const oneOfEach = plain.filter((f) => !colours.has(f.colorFamily) && colours.add(f.colorFamily));
  return {
    real: all.filter(isReal),
    printed: [...first, ...printed.filter((f) => !first.includes(f) && !last.includes(f)), ...last],
    plain: [...oneOfEach, ...plain.filter((f) => !oneOfEach.includes(f))],
  };
}

import type { Fabric, FabricRegionId, Outfit } from "@/types";
import { fabricById } from "@/lib/data/fabrics";
import { garmentById } from "@/lib/data/garments";
import { clothOf, regionsOf } from "@/lib/garments/outfit";
import { BODY_CANVAS } from "@/lib/mannequin/bodies";
import { loadImage, svgToDataUri } from "@/lib/share/shareCard";
import { wholeFigure } from "./wholeFigure";

/*
  The phone's looks, drawn in the fabric being designed with: small pictures,
  made one at a time outside React's own work (the figure is drawn afresh
  into a box of its own, which can't happen inside a render or an effect),
  and kept — a look in a fabric is drawn once a visit.
*/

/** The size a look's picture is drawn at, in CSS pixels: the whole figure, as the card shows it. */
export const LOOK_PICTURE = { width: 150, height: 250 };

const made = new Map<string, string>();
const making = new Map<string, Promise<string | null>>();
let line: Promise<unknown> = Promise.resolve();

/** What tells two pictures apart: the body, its skin, and every garment with its cloths. */
export const pictureKey = (outfit: Pick<Outfit, "bodyType" | "skinTone" | "worn" | "direction">, dark: boolean) =>
  JSON.stringify([outfit.bodyType, outfit.skinTone, outfit.direction, outfit.worn, dark]);

/** A picture already made, if it is. */
export const madePicture = (key: string) => made.get(key);

/** The cloths of each part, as the stage takes them: a part with none of its own in its garment's. */
function fabricsOf(outfit: Outfit, fallback: Fabric) {
  const out: Record<string, Partial<Record<FabricRegionId, Fabric>>> = {};
  for (const w of outfit.worn) {
    const garment = garmentById(w.garmentId);
    if (!garment) continue;
    const regions: Partial<Record<FabricRegionId, Fabric>> = {};
    for (const region of regionsOf(garment, w)) regions[region] = fabricById(clothOf(w, region) ?? "") ?? fallback;
    out[garment.id] = regions;
  }
  return out;
}

/** Draw a look's picture — after the ones asked for before it — and keep it. Null when it could not be drawn. */
export function drawPicture(key: string, outfit: Outfit, fallback: Fabric, dark: boolean): Promise<string | null> {
  const hit = made.get(key);
  if (hit) return Promise.resolve(hit);
  const waiting = making.get(key);
  if (waiting) return waiting;
  const turn = line
    .then(() => new Promise((r) => setTimeout(r, 0)))
    .then(async () => {
      const { width, height } = LOOK_PICTURE;
      const svg = wholeFigure(outfit, fabricsOf(outfit, fallback), width, height);
      if (!svg) return null;
      const img = await loadImage(await svgToDataUri(svg, width, height, dark ? "#F7F1E8" : "#1B1714", BODY_CANVAS.viewBox));
      const canvas = document.createElement("canvas");
      canvas.width = width * 2;
      canvas.height = height * 2;
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/png"));
      if (!blob) return null;
      const url = URL.createObjectURL(blob);
      made.set(key, url);
      return url;
    })
    .catch(() => null)
    .finally(() => making.delete(key));
  line = turn;
  making.set(key, turn);
  return turn;
}

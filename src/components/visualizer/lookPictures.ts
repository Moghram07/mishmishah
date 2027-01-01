import type { Fabric, FabricRegionId, Outfit } from "@/types";
import { fabricById } from "@/lib/data/fabrics";
import { garmentById } from "@/lib/data/garments";
import { clothOf, regionsOf } from "@/lib/garments/outfit";
import { BODY_CANVAS } from "@/lib/mannequin/bodies";
import { ciede2000, hexToLab, labToHex } from "@/lib/color/cielab";
import { PICTURE_CLOTH, PICTURE_CONTRAST } from "@/lib/visualizer/pictureRecipes";
import { loadSvg, svgToXml } from "@/lib/share/shareCard";
import { wholeFigure } from "./wholeFigure";
import { isWanted, made, madePicture } from "./pictureCache";
import { diagPicture } from "@/lib/diag/note";
import { breath, figureBusy, quietMoment } from "./quiet";

/*
  The phone's pictures drawn in the visitor's fabric — a look, the whole
  figure; an option, framed on its part as `pictureRecipes` frames the
  site's own stills; the home's first tile. Small, made one at a time
  outside React's own work (the figure is drawn afresh into a box of its
  own, which can't happen inside a render or an effect), and kept: a
  picture is drawn once a visit.
*/

/** The size a look's picture is drawn at, in CSS pixels: the whole figure, as the card shows it. */
export const LOOK_PICTURE = { width: 150, height: 250 };

/** The size an option's picture is drawn at: the site's stills' frame (240 × 200), at half — the canvas doubles it back. */
export const OPTION_PICTURE = { width: 120, height: 100 };

/** A part to frame instead of the whole figure, and the size to draw it at. */
export interface PictureView {
  zoom: number;
  focus: readonly [number, number];
  width: number;
  height: number;
}

/** The whole figure at a size of its own, as a bigger frame than a look's card shows it. */
export interface PictureSize {
  width: number;
  height: number;
}

type Cloths = Record<string, Partial<Record<FabricRegionId, Fabric>>>;

const making = new Map<string, Promise<string | null>>();

/** What tells two pictures apart: the body, its skin, and every garment with its cloths. */
export const pictureKey = (outfit: Pick<Outfit, "bodyType" | "skinTone" | "worn" | "direction">, dark: boolean) =>
  JSON.stringify([outfit.bodyType, outfit.skinTone, outfit.direction, outfit.worn, dark]);

export { madePicture };

/** The cloths of each part, as the stage takes them: a part with none of its own in its garment's; an id not in the library, `cloth`'s answer or the fallback. */
export function clothsOf(outfit: Pick<Outfit, "worn">, fallback: Fabric, cloth: (id: string) => Fabric | undefined = () => undefined): Cloths {
  const out: Cloths = {};
  for (const w of outfit.worn) {
    const garment = garmentById(w.garmentId);
    if (!garment) continue;
    const regions: Partial<Record<FabricRegionId, Fabric>> = {};
    for (const region of regionsOf(garment, w)) {
      const id = clothOf(w, region) ?? "";
      regions[region] = cloth(id) ?? fabricById(id) ?? fallback;
    }
    out[garment.id] = regions;
  }
  return out;
}

/**
 * The stills' linen in another colour — what a part's options are drawn in on
 * the phone, so a neckline's card is the colour of the dress it goes on. Its
 * light and shade keep the linen's own steps from its colour.
 */
export function tintedCloth(color: string): Fabric {
  const linen = fabricById(PICTURE_CLOTH)!;
  const [L, a, b] = hexToLab(color);
  const at = (l: number, c = 1) => labToHex([Math.max(2, Math.min(98, l)), a * c, b * c]);
  return {
    ...linen,
    id: `${PICTURE_CLOTH}-in-${color.replace("#", "").toLowerCase()}`,
    color,
    palette: { base: at(L + 7), accent: at(L - 6), highlight: at(L + 25, 0.5) },
  } as Fabric;
}

/** The cloth a tie or sash is cut from in those pictures: the navy, unless the dress is near it — then the linen, so it still shows. */
export function contrastFor(color: string): Fabric {
  const navy = fabricById(PICTURE_CONTRAST)!;
  return ciede2000(hexToLab(color), hexToLab(navy.color)) < 20 ? fabricById(PICTURE_CLOTH)! : navy;
}

/** A picture asked for and not yet drawn. */
interface Job {
  key: string;
  outfit: Outfit;
  cloths: Cloths;
  dark: boolean;
  view?: PictureView | PictureSize;
  onlyWanted: boolean;
  done: (url: string | null) => void;
}
const waiting: Job[] = [];
let drawing = false;
/** When the last wave of pictures was done: its last picture is still to be painted for a moment after. */
let doneAt = -Infinity;

/** Which picture to draw next: the first one on screen, else the first asked for. */
export function nextPicture(jobs: readonly { key: string }[], onScreen: (key: string) => boolean): number {
  const shown = jobs.findIndex((j) => onScreen(j.key));
  return shown >= 0 ? shown : 0;
}

/*
  One at a time, each in a quiet moment (2026-12-30) — no finger on the
  screen, a while since the last, the figure's own picture first
  (`stagePictures.ts`: what a tap on an option is waiting to see) — and a
  breath between its steps, so a tap that comes in meanwhile waits for one
  step at most, not for a whole wave of pictures: see `quiet.ts`. The
  stage's sharp picture waits for them while a sheet is open; zoomed in
  with none open, they wait for it (`figureBusy`).
*/
async function drawWaiting() {
  if (drawing) return;
  drawing = true;
  try {
    while (waiting.length) {
      await quietMoment();
      if (figureBusy()) {
        await new Promise((r) => setTimeout(r, 100));
        continue;
      }
      const job = waiting.splice(nextPicture(waiting, isWanted), 1)[0];
      if (job.onlyWanted && !isWanted(job.key)) {
        job.done(null);
        continue;
      }
      job.done(await drawOne(job).catch(() => null));
    }
  } finally {
    drawing = false;
    doneAt = performance.now();
  }
}

/** Whether a picture is waiting or being drawn, or the last was done under half a second ago, its picture still being painted — the stage's sharp picture waits for them while a sheet is open. */
export const picturesBusy = () => drawing || waiting.length > 0 || performance.now() - doneAt < 500;

async function drawOne({ key, outfit, cloths, dark, view }: Job): Promise<string | null> {
  const { width, height } = view ?? LOOK_PICTURE;
  const part = view && "zoom" in view ? view : undefined;
  /* the time this holds the page up — drawing the figure, then painting it — for the diagnostic mode, when it is on */
  const t0 = performance.now();
  const svg = wholeFigure(outfit, cloths, width, height, part);
  if (!svg) return null;
  const drawn = performance.now() - t0;
  await breath();
  const img = await loadSvg(await svgToXml(svg, width, height, dark ? "#F7F1E8" : "#1B1714", part ? undefined : BODY_CANVAS.viewBox));
  await breath();
  const canvas = document.createElement("canvas");
  canvas.width = width * 2;
  canvas.height = height * 2;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const t1 = performance.now();
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  diagPicture(drawn + performance.now() - t1);
  await breath();
  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/png"));
  if (!blob) return null;
  const url = URL.createObjectURL(blob);
  made.set(key, url);
  return url;
}

/**
 * Draw a picture — one at a time, in quiet moments, one on screen before one
 * drawn ahead — and keep it. Null when it could not be drawn, or,
 * `onlyWanted`, when nothing showed it any more by its turn.
 */
export function drawPicture(key: string, outfit: Outfit, cloths: Cloths, dark: boolean, view?: PictureView | PictureSize, onlyWanted = false): Promise<string | null> {
  const hit = made.get(key);
  if (hit) return Promise.resolve(hit);
  const asked = making.get(key);
  if (asked) return asked;
  const turn = new Promise<string | null>((done) => waiting.push({ key, outfit, cloths, dark, view, onlyWanted, done })).finally(() => making.delete(key));
  making.set(key, turn);
  void drawWaiting();
  return turn;
}

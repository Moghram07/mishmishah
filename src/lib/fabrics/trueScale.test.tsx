import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ProductTemplate } from "@/components/visualizer/ProductTemplate";
import { MannequinStage } from "@/components/visualizer/MannequinStage";
import { BODY_CANVAS } from "@/lib/mannequin/bodies";
import { fabrics } from "@/lib/data/fabrics";
import { garments } from "@/lib/data/garments";
import { DEFAULT_SKIN_TONE } from "@/lib/data/skinTones";
import { fabricRepeat, fabricRepeatCm, fabricSurface, repeatShear } from "@/lib/fabrics/patterns";
import { fabricBackground, fabricLayers } from "@/lib/fabrics/artwork";
import { printKeep } from "@/lib/fabrics/printScale";
import { PRODUCT_CANVAS, products } from "@/lib/products/registry";
import { cutFrom } from "@/lib/garments/outfit";
import { shapeLengths } from "@/lib/garments/skirts";
import type { Fabric, FabricRegionId, Outfit } from "@/types";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { realFabricRecords } from "@/lib/data/realFabrics";

/** A WebP's width and height, from its header (lossy VP8, lossless VP8L or extended VP8X). */
function webpSize(buf: Buffer): [number, number] {
  if (buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WEBP") throw new Error("not a WebP");
  const kind = buf.toString("ascii", 12, 16);
  if (kind === "VP8 ") return [buf.readUInt16LE(26) & 0x3fff, buf.readUInt16LE(28) & 0x3fff];
  if (kind === "VP8L") {
    const b = buf.readUInt32LE(21);
    return [(b & 0x3fff) + 1, ((b >> 14) & 0x3fff) + 1];
  }
  if (kind === "VP8X") return [buf.readUIntLE(24, 3) + 1, buf.readUIntLE(27, 3) + 1];
  throw new Error(`unknown WebP chunk ${kind}`);
}

/**
 * The visualizer's one promise, checked where it is kept: every print, on
 * every product and every garment, at every zoom the slider offers, is drawn
 * at its true size — one repeat to a tile, `repeatCm` wide on the piece —
 * and so the right number of times across it. Never a stand-in drawn bigger
 * because the true one is small on screen: a small repeat is softened in its
 * own drawing, at its own size (see `printScale.ts`).
 *
 * Run alone with `npm run check:scale`.
 */

/** The zoom slider's steps: 1× to 8× by halves. */
const ZOOMS = Array.from({ length: 15 }, (_, i) => 1 + i / 2);
/** What a stage measures before it can — see `useRenderedWidth`. */
const RENDER_PX = 440;

/**
 * Every tile a markup draws: the pattern's size, and the drawing inside it —
 * the prints' (`surface` false), or the surfaces' laid over them (`surface`
 * true): a denim's streaks, a knit's columns, a wool's flecks, each at its
 * own true size.
 */
function tilesOf(html: string, surface = false) {
  return [
    ...html.matchAll(/<pattern id="([^"]*-pattern)"[^>]*? width="([^"]+)" height="([^"]+)"([^>]*)>(.*?)<\/pattern>/g),
  ].filter(([, id]) => id.endsWith("-surface-pattern") === surface).map(([, id, w, h, rest, inner]) => {
    const images = [...inner.matchAll(/<image href="([^"]*)" x="([^"]+)" y="([^"]+)" width="([^"]+)" height="([^"]+)"/g)];
    return {
      id,
      w: Number(w),
      h: Number(h),
      /** what the tile is laid with: the grain's turn and slide, and an offset repeat's shear */
      transform: rest.match(/patternTransform="([^"]*)"/)?.[1] ?? "",
      images: images.map(([, href, x, y, iw, ih]) => ({ softened: href.includes("feGaussianBlur"), x: +x, y: +y, w: +iw, h: +ih })),
      /** anything else laid in the tile — the old stand-in's flat colour was a rect */
      extra: inner.replace(/<image[^>]*?(\/>|><\/image>)/g, "").length,
    };
  });
}

/** The left and right of everything a piece of markup draws, read off its rects and absolute path points. */
function spanOf(html: string): [number, number] {
  const xs: number[] = [];
  for (const [, x, w] of html.matchAll(/<rect[^>]*? x="([^"]+)"[^>]*? width="([^"]+)"/g)) xs.push(+x, +x + +w);
  for (const [, d] of html.matchAll(/<path[^>]*? d="([^"]+)"/g)) {
    const tokens = d.match(/[MLQCZ]|-?\d*\.?\d+(?:e-?\d+)?/g) ?? [];
    let i = 0;
    for (const t of tokens) {
      if (/[A-Z]/.test(t)) {
        i = 0;
        continue;
      }
      if (i % 2 === 0) xs.push(Number(t));
      i++;
    }
  }
  return [Math.min(...xs), Math.max(...xs)];
}

/** One fabric of each repeat size the catalogue has, and of each surface. */
const byRepeat = [...new Map(fabrics.map((f) => [`${fabricRepeatCm(f)}|${f.source === "procedural" ? f.material : ""}`, f])).values()].filter(
  (f, i, all) => all.findIndex((g) => fabricRepeatCm(g) === fabricRepeatCm(f)) === i || fabricSurface(f)
);

/**
 * A fabric's surface, if it has one: drawn at its own true size, never
 * blurred, faded in exactly as far as its detail on screen allows — and not
 * drawn at all while none of it can show (see `surfaceArtwork`).
 */
function expectTrueSurface(html: string, fabric: Fabric, cmPerUnit: number, screenPxPerUnit: number, label: string) {
  const surface = fabricSurface(fabric);
  const tiles = tilesOf(html, true);
  const fades = [...html.matchAll(/<g style="mix-blend-mode:soft-light"(?: opacity="([\d.]+)")?>/g)].map(([, o]) => (o === undefined ? 1 : Number(o)));
  if (!surface) {
    expect([tiles.length, fades.length], `${label}: a surface on a cloth with none`).toEqual([0, 0]);
    return;
  }
  const keep = printKeep((surface.detailCm / cmPerUnit) * screenPxPerUnit);
  if (keep <= 0) {
    expect([tiles.length, fades.length], `${label}: its surface drawn where none of it can show`).toEqual([0, 0]);
    return;
  }
  expect(tiles.length, `${label}: no surface drawn`).toBeGreaterThan(0);
  const repeat = surface.repeatCm / cmPerUnit;
  for (const t of tiles) {
    expect(t.w, `${label}: ${t.id} is ${t.w} units, the surface repeats at ${repeat}`).toBeCloseTo(repeat, 9);
    expect(t.h, `${label}: ${t.id} height`).toBeCloseTo(repeat, 9);
    expect(t.images.length, `${label}: ${t.id} lays ${t.images.length} drawings`).toBe(1);
    expect(t.extra, `${label}: ${t.id} lays more than its drawing`).toBe(0);
    const [img] = t.images;
    expect([img.x, img.y, img.w, img.h], `${label}: ${t.id}'s drawing fills its tile`).toEqual([0, 0, t.w, t.h]);
    expect(img.softened, `${label}: its surface blurred`).toBe(false);
  }
  expect(fades.length, `${label}: its surface laid over its pieces`).toBeGreaterThan(0);
  for (const o of fades) expect(o, `${label}: its surface at ${((surface.detailCm / cmPerUnit) * screenPxPerUnit).toFixed(1)} px a detail`).toBeCloseTo(keep, 9);
}

/**
 * Every print tile at its true size: `repeat` across — and, for a real
 * fabric's oblong repeat (2026-12-18), as long as its record says along,
 * laid sheared by its shift where it is offset (see `fabricRepeat`).
 */
function expectTrueTiles(html: string, repeat: number, screenPxPerUnit: number, label: string, fabric?: Fabric) {
  const tiles = tilesOf(html);
  expect(tiles.length, `${label}: no print drawn`).toBeGreaterThan(0);
  const keep = printKeep(repeat * screenPxPerUnit);
  const r = fabric ? fabricRepeat(fabric) : undefined;
  const along = r ? (repeat * r.along) / r.across : repeat;
  const shear = r?.shift ? `skewY(${+((Math.atan2(r.shift, r.across) * 180) / Math.PI).toFixed(6)})` : null;
  for (const t of tiles) {
    expect(t.w, `${label}: ${t.id} is ${t.w} units, the repeat is ${repeat}`).toBeCloseTo(repeat, 9);
    expect(t.h, `${label}: ${t.id} height`).toBeCloseTo(along, 9);
    if (fabric) expect(t.transform.includes("skewY"), `${label}: ${t.id} laid ${shear ? "sheared" : "in line"} (${t.transform})`).toBe(!!shear);
    if (shear) expect(t.transform.endsWith(shear), `${label}: ${t.id} sheared by its shift (${t.transform})`).toBe(true);
    expect(t.images.length, `${label}: ${t.id} lays ${t.images.length} drawings`).toBe(1);
    expect(t.extra, `${label}: ${t.id} lays more than its drawing`).toBe(0);
    const [img] = t.images;
    expect([img.x, img.y, img.w, img.h], `${label}: ${t.id}'s drawing fills its tile`).toEqual([0, 0, t.w, t.h]);
    expect(img.softened, `${label}: softened at ${(repeat * screenPxPerUnit).toFixed(1)} px a repeat`).toBe(keep < 1);
  }
}

describe("every print at its true size", () => {
  /*
    A real fabric's size is its own, measured against the tape in its photo
    (`tools/fabric-import`): its tile on disk must be the square its record
    says — the square, or the oblong of one true print repeat (`tileHeightPx`) —
    so that `tilePx` × `cmPerPixel` — the repeat every drawing below
    lays — is the cloth's. And the scale it was measured at must have passed
    the clear ruler's check.
  */
  it("in every real fabric: its tile on disk is the size its record says, at its measured cm a pixel", () => {
    const real = fabrics.filter((f) => f.source === "image");
    expect(real.length).toBe(realFabricRecords.length);
    for (const f of real) {
      if (f.source !== "image") continue;
      const record = realFabricRecords.find((r) => r.id === f.id)!;
      const file = join(process.cwd(), "public", f.imageUrl.split("?")[0]);
      const [w, h] = webpSize(readFileSync(file));
      expect([w, h], `${f.id}: ${file}`).toEqual([f.tilePx, f.tileHeightPx ?? f.tilePx]);
      expect(fabricRepeatCm(f), f.id).toBeCloseTo(w * f.cmPerPixel, 9);
      expect(fabricRepeat(f).along, `${f.id}: as long as its tile`).toBeCloseTo(h * f.cmPerPixel, 9);
      expect(fabricRepeatCm(f), f.id).toBeGreaterThan(2);
      // measured at the tape's scale, which the clear ruler agreed with to within 2%
      expect(record.source.pxPerCm, f.id).toBeGreaterThan(0);
      expect(Math.abs(record.source.rulerOff ?? 1), `${f.id}: ruler check`).toBeLessThanOrEqual(0.02);
    }
  });

  /*
    The fabric's page is where the cloth is judged at its true size, so an
    offset repeat's sample is laid as the figure lays it (2026-12-18). It sits
    on a layer sheared by exactly the figure pattern's angle, at the same width
    a repeat. Every other fabric keeps a plain background, as before.
  */
  it("on the fabric's page: an offset repeat sheared as on the figure, at its true width; any other unsheared", () => {
    const views = [
      { viewCm: 24, elementPx: 358 }, // the page's picture
      { viewCm: 390 / (460 / 3 / 2.54), elementPx: 390 }, // real size on a 3× iPhone: narrower than one repeat
      { viewCm: 1440 / (96 / 2.54), elementPx: 1440 }, // real size on a desktop
    ];
    let offset = 0;
    for (const f of fabrics) {
      const { across, shift } = fabricRepeat(f);
      for (const view of views) {
        const plain = fabricBackground(f, view);
        const { box, layer } = fabricLayers(f, view);
        const drawn = typeof plain.backgroundImage === "string" && plain.backgroundImage.startsWith("url(");
        if (!shift || !drawn) {
          expect(layer, `${f.id}: no shift, no layer`).toBeUndefined();
          expect(box, f.id).toEqual(plain);
          continue;
        }
        offset++;
        expect(box.backgroundImage, `${f.id}: the cloth is on the layer`).toBeUndefined();
        expect(box.backgroundColor, f.id).toBe(plain.backgroundColor);
        expect(layer!.backgroundImage, f.id).toBe(plain.backgroundImage);
        expect(layer!.backgroundSize, `${f.id}: one repeat across is ${across} cm of ${view.viewCm} cm`).toBe(`${(across / view.viewCm) * 100}% auto`);
        expect(` ${String(layer!.transform).replace("deg", "")}`, `${f.id}: the figure's own shear`).toBe(repeatShear(fabricRepeat(f)));
        const reach = `${+((shift / across) * 100).toFixed(4)}%`;
        expect([layer!.marginTop, layer!.paddingBottom, layer!.transformOrigin], `${f.id}: reaches as far as it is sheared`).toEqual([`-${reach}`, reach, "0 0"]);
      }
    }
    // the yellow floral, at least: 1.0 cm on 8.0 cm across
    expect(offset).toBeGreaterThanOrEqual(3);
  });

  it("on every Home product, in every fabric, at every zoom — and the right number of times across it", () => {
    for (const p of products) {
      const [left, right] = spanOf(renderToStaticMarkup(<svg>{p.parts.map((part) => part.shape("#fff"))}</svg>));
      expect((right - left) * p.cmPerUnit, `${p.kind}'s cloth is drawn ${(right - left) * p.cmPerUnit} cm wide`).toBeCloseTo(p.widthCm, 0);
      for (const fabric of fabrics) {
        const repeatCm = fabricRepeatCm(fabric);
        const repeat = repeatCm / p.cmPerUnit;
        for (const zoom of ZOOMS) {
          const html = renderToStaticMarkup(<ProductTemplate kind={p.kind} fabrics={{ main: fabric }} zoom={zoom} />);
          const label = `${p.kind} in ${fabric.id} at ${zoom}×`;
          expectTrueTiles(html, repeat, RENDER_PX / (PRODUCT_CANVAS[0] / zoom), label, fabric);
          expectTrueSurface(html, fabric, p.cmPerUnit, RENDER_PX / (PRODUCT_CANVAS[0] / zoom), label);
          /* repeats across the cloth: its drawn width over one tile, against its real width over one repeat */
          const across = (right - left) / tilesOf(html)[0].w;
          expect(across, `${label}: ${across.toFixed(2)} repeats across`).toBeCloseTo(p.widthCm / repeatCm, 1);
        }
      }
    }
    /* every product in every fabric: 12 s alone on 2026-12-18, and 63 s with the whole suite running (over the
       60 s it had: three runs in a row timed out), so 120 s, as the garments' and skirts' below */
  }, 120_000);

  it("on every garment, in every size of repeat, at every zoom", () => {
    for (const garment of garments) {
      for (const fabric of byRepeat) {
        const repeat = fabricRepeatCm(fabric) / BODY_CANVAS.cmPerUnit;
        const regions = Object.fromEntries(
          [...garment.fabricRegions, "collar"].map((r) => [r, fabric])
        ) as Partial<Record<FabricRegionId, Fabric>>;
        const outfit: Outfit = {
          bodyType: garment.gender,
          skinTone: DEFAULT_SKIN_TONE,
          direction: 0,
          worn: [cutFrom(garment, fabric.id)],
        };
        for (const zoom of ZOOMS) {
          const html = renderToStaticMarkup(
            <MannequinStage outfit={outfit} fabrics={{ [garment.id]: regions }} zoom={zoom} focus={[300, 420]} />
          );
          /* the stage measures its frame against the width it is drawn at: the home frame at 1×, a zoom'th of it in */
          const frameW = Number(html.match(/<svg[^>]*viewBox="[^ ]+ [^ ]+ ([^ ]+) [^"]+"/)?.[1]);
          expectTrueTiles(html, repeat, RENDER_PX / frameW, `${garment.id} in ${fabric.id} at ${zoom}×`, fabric);
          expectTrueSurface(html, fabric, BODY_CANVAS.cmPerUnit, RENDER_PX / frameW, `${garment.id} in ${fabric.id} at ${zoom}×`);
        }
      }
    }
    /* about fourteen hundred stages: give them the time */
  }, 120_000);

  /*
    And every fabric of the library itself, not one of each size: each on her
    dress and his thobe, whole and close up — so a fabric added to the library
    is checked by name the moment it is added.
  */
  it("in every fabric of the library, on her dress and his thobe, at 1×, 2.5× and 8×", () => {
    for (const id of ["female-dress", "male-thobe"]) {
      const garment = garments.find((g) => g.id === id)!;
      for (const fabric of fabrics) {
        const repeat = fabricRepeatCm(fabric) / BODY_CANVAS.cmPerUnit;
        const regions = Object.fromEntries(
          [...garment.fabricRegions, "collar"].map((r) => [r, fabric])
        ) as Partial<Record<FabricRegionId, Fabric>>;
        const outfit: Outfit = {
          bodyType: garment.gender,
          skinTone: DEFAULT_SKIN_TONE,
          direction: 0,
          worn: [cutFrom(garment, fabric.id)],
        };
        for (const zoom of [1, 2.5, 8]) {
          const html = renderToStaticMarkup(
            <MannequinStage outfit={outfit} fabrics={{ [garment.id]: regions }} zoom={zoom} focus={[300, 420]} />
          );
          const frameW = Number(html.match(/<svg[^>]*viewBox="[^ ]+ [^ ]+ ([^ ]+) [^"]+"/)?.[1]);
          expectTrueTiles(html, repeat, RENDER_PX / frameW, `${garment.id} in ${fabric.id} at ${zoom}×`, fabric);
          expectTrueSurface(html, fabric, BODY_CANVAS.cmPerUnit, RENDER_PX / frameW, `${garment.id} in ${fabric.id} at ${zoom}×`);
        }
      }
    }
  }, 120_000);

  /*
    Every skirt style, in every size of repeat, at one zoom: a style changes
    the outline the print fills, never the print's own tile, so one zoom is
    enough to prove a style draws it at true size.
  */
  it("on every skirt style, in every size of repeat", () => {
    for (const garment of garments.filter((g) => g.skirt)) {
      const { default: own, shapes, lengths, waists } = garment.skirt!;
      for (const shape of shapes) for (const waist of waists ?? [undefined]) for (const length of shapeLengths(shape, lengths)) {
        for (const fabric of byRepeat) {
          const repeat = fabricRepeatCm(fabric) / BODY_CANVAS.cmPerUnit;
          const regions = Object.fromEntries(
            [...garment.fabricRegions, "collar"].map((r) => [r, fabric])
          ) as Partial<Record<FabricRegionId, Fabric>>;
          const outfit: Outfit = {
            bodyType: garment.gender,
            skinTone: DEFAULT_SKIN_TONE,
            direction: 0,
            worn: [{ ...cutFrom(garment, fabric.id), skirt: { ...own, shape, length, ...(waist ? { waist } : {}) } }],
          };
          const html = renderToStaticMarkup(
            <MannequinStage outfit={outfit} fabrics={{ [garment.id]: regions }} zoom={2} focus={[300, 640]} />
          );
          const frameW = Number(html.match(/<svg[^>]*viewBox="[^ ]+ [^ ]+ ([^ ]+) [^"]+"/)?.[1]);
          expectTrueTiles(html, repeat, RENDER_PX / frameW, `${garment.id}, ${shape} ${waist ?? ""} ${length}, in ${fabric.id}`, fabric);
        }
      }
    }
  }, 60_000);

  /*
    Every way a dress is buttoned and belted, at every waist, likewise at one
    zoom: a placket and a self-fabric belt are cut from the dress's cloth, and
    a leather belt takes none — but it is drawn as cloth is, and must never
    lay the print at another size.
  */
  it("on every way a dress is buttoned and belted, at every waist, in every size of repeat", () => {
    for (const garment of garments.filter((g) => g.buttons || g.belts)) {
      for (const buttons of garment.buttons?.offered ?? [undefined]) for (const belt of garment.belts?.offered ?? [undefined]) {
        for (const waist of garment.skirt?.waists ?? [undefined]) {
          for (const fabric of byRepeat) {
            const repeat = fabricRepeatCm(fabric) / BODY_CANVAS.cmPerUnit;
            const regions = Object.fromEntries(
              [...garment.fabricRegions, "collar"].map((r) => [r, fabric])
            ) as Partial<Record<FabricRegionId, Fabric>>;
            const worn = cutFrom(garment, fabric.id);
            const outfit: Outfit = {
              bodyType: garment.gender,
              skinTone: DEFAULT_SKIN_TONE,
              direction: 0,
              worn: [{ ...worn, ...(buttons ? { buttons } : {}), ...(belt ? { belt } : {}), ...(waist && garment.skirt ? { skirt: { ...garment.skirt.default, waist } } : {}) }],
            };
            const html = renderToStaticMarkup(
              <MannequinStage outfit={outfit} fabrics={{ [garment.id]: regions }} zoom={2} focus={[300, 380]} />
            );
            const frameW = Number(html.match(/<svg[^>]*viewBox="[^ ]+ [^ ]+ ([^ ]+) [^"]+"/)?.[1]);
            expectTrueTiles(html, repeat, RENDER_PX / frameW, `${garment.id}, buttons ${buttons}, belt ${belt}, ${waist ?? ""}, in ${fabric.id}`, fabric);
          }
        }
      }
    }
  }, 60_000);

  /* every way a robe is worn at the front, her abaya open and closed, with every sleeve it is cut with, likewise at one zoom */
  it("on every front a robe is worn with, and every sleeve, in every size of repeat", () => {
    for (const garment of garments.filter((g) => g.fronts)) {
      for (const front of garment.fronts!.offered) for (const type of garment.sleeves?.types ?? [undefined]) {
        for (const fabric of byRepeat) {
          const repeat = fabricRepeatCm(fabric) / BODY_CANVAS.cmPerUnit;
          const regions = Object.fromEntries(
            [...garment.fabricRegions, "collar"].map((r) => [r, fabric])
          ) as Partial<Record<FabricRegionId, Fabric>>;
          const outfit: Outfit = {
            bodyType: garment.gender,
            skinTone: DEFAULT_SKIN_TONE,
            direction: 0,
            worn: [{ ...cutFrom(garment, fabric.id), front, ...(type ? { sleeve: { type, length: garment.sleeves!.lengths?.[0] ?? "long" } } : {}) }],
          };
          const html = renderToStaticMarkup(
            <MannequinStage outfit={outfit} fabrics={{ [garment.id]: regions }} zoom={2} focus={[300, 420]} />
          );
          const frameW = Number(html.match(/<svg[^>]*viewBox="[^ ]+ [^ ]+ ([^ ]+) [^"]+"/)?.[1]);
          expectTrueTiles(html, repeat, RENDER_PX / frameW, `${garment.id}, ${front}, ${type ?? ""}, in ${fabric.id}`, fabric);
        }
      }
    }
  }, 60_000);
});

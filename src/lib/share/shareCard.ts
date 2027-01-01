"use client";

import type { Fabric, Locale } from "@/types";
import { fabricArtwork, fabricRepeat } from "@/lib/fabrics/artwork";

/**
 * Exporting a design as a single shareable PNG.
 *
 * The live SVG is serialized and rasterized as-is, so the exported image is
 * exactly what was on screen — same parts, same shading, same true-to-life
 * pattern scale — then the Mishmishah mark, the product name and the fabrics
 * that went into it are drawn on top with the app's own fonts.
 */

const W = 1080;
const H = 1350;
const M = 64;
/** Where the figure's box begins: up among the masthead, whose mark and site sit either side of the head. */
const FIGURE_TOP = 36;
/** The room under the list. */
const BOTTOM = 48;

/** One fabric of the design, as the card lists it — see `cardRows.ts`. */
export interface ShareRow {
  fabric: Fabric;
  /** Its name, in the picture's language. */
  name: string;
  /** What is cut from it, joined: «الأعلى، الأسفل». */
  parts: string;
}

export interface ShareCardOptions {
  svg: SVGSVGElement;
  /**
   * The part of the drawing to put on the card, when it is not the part on
   * screen. The mannequin is drawn into the whole stage, room for the controls
   * and all; the card wants the figure.
   */
  viewBox?: string;
  brand: string;
  /** The site, written out at the top: where the picture came from. */
  site?: string;
  /** The look's name, for a ready-made look as it is; otherwise «تصميمي». */
  title: string;
  /** One row per fabric, four at most. */
  rows: ShareRow[];
  /** Said under the rows for the fabrics left out: «+2 أخرى». */
  more?: string;
  locale: Locale;
  dark: boolean;
  fileName: string;
}

const PALETTE = {
  light: {
    bg: "#FBF7F0",
    panel: "#FFFFFF",
    ink: "#1B1714",
    muted: "#6B6055",
    line: "#E8DFD2",
  },
  dark: {
    bg: "#141110",
    panel: "#1F1A17",
    ink: "#F7F1E8",
    muted: "#A79B8D",
    line: "#332B25",
  },
};

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (!src.startsWith("data:") && !src.startsWith("blob:")) img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Could not load ${src.slice(0, 64)}`));
    img.src = src;
  });
}

const inlined = new Map<string, string>();

/** Read a file into a `data:` URI, remembering it. */
async function toDataUri(url: string): Promise<string> {
  const hit = inlined.get(url);
  if (hit) return hit;
  const blob = await fetch(url).then((r) => r.blob());
  const uri = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
  inlined.set(url, uri);
  return uri;
}

/**
 * Serialize a live SVG node into a standalone SVG document's text.
 *
 * An SVG loaded as an image is sandboxed and may not fetch anything, so
 * every `<image>` still pointing at a file — the mannequin photograph — has to
 * be carried inside the document or it silently renders as nothing.
 */
export async function svgToXml(
  svg: SVGSVGElement,
  width: number,
  height: number,
  ink: string,
  viewBox?: string
): Promise<string> {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  if (viewBox) clone.setAttribute("viewBox", viewBox);
  clone.setAttribute("width", String(width));
  clone.setAttribute("height", String(height));
  clone.removeAttribute("class");
  // Seam strokes are drawn with `currentColor`, which no longer inherits once
  // the node is detached from the document.
  clone.style.color = ink;

  await inlineImages(clone);

  return new XMLSerializer().serializeToString(clone);
}

/**
 * Every `<image>` in an SVG still pointing at a file, carried inside it as a
 * `data:` URI. A file that could not be read is left pointing at the file,
 * which an SVG loaded as an image draws as nothing — better a missing body
 * than no card at all; the phone's stage checks for it (`stagePictures.ts`).
 */
export async function inlineImages(root: Element): Promise<void> {
  await Promise.all(
    [...root.querySelectorAll("image")].map(async (node) => {
      const href = node.getAttribute("href") ?? node.getAttribute("xlink:href");
      if (!href || href.startsWith("data:")) return;
      try {
        node.setAttribute("href", await toDataUri(href));
      } catch {
        /* left as it was: see above */
      }
    })
  );
}

/**
 * An SVG document's text loaded as an image, from a `blob:` address let go
 * once it has loaded (2026-12-30). The same text as the `data:` URI it once
 * was, so the same pixels — read in about half the time, and nothing of it
 * kept after: WebKit held each `data:` one's ~2 MB for as long as the page
 * lived, a wave of pictures at a time.
 */
export async function loadSvg(xml: string): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(new Blob([xml], { type: "image/svg+xml" }));
  try {
    return await loadImage(url);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Fill a rounded square with a repeating fabric tile at true scale. */
function drawFabricChip(
  ctx: CanvasRenderingContext2D,
  tile: HTMLImageElement | null,
  fabric: Fabric,
  x: number,
  y: number,
  size: number,
  viewCm: number
) {
  ctx.save();
  roundRect(ctx, x, y, size, size, 14);
  ctx.fillStyle = fabric.palette?.base ?? fabric.color;
  ctx.fill();

  if (tile) {
    ctx.clip();
    /* an oblong repeat as long as it is, and an offset one each column a shift further along — see `fabricRepeat` */
    const r = fabricRepeat(fabric);
    const step = (r.across / viewCm) * size;
    const stepAlong = (r.along / viewCm) * size;
    const shift = (r.shift / viewCm) * size;
    if (step >= 1) {
      for (let tx = x, col = 0; tx < x + size; tx += step, col++) {
        const drop = shift ? ((col * shift) % stepAlong) - stepAlong : 0;
        for (let ty = y + drop; ty < y + size; ty += stepAlong) {
          if (shift) {
            /* the tile holds the cloth sheared back: laid sheared, as the stage lays it */
            ctx.save();
            ctx.translate(tx, ty);
            ctx.transform(1, shift / step, 0, 1, 0, 0);
            ctx.drawImage(tile, 0, 0, step, stepAlong);
            ctx.restore();
          } else ctx.drawImage(tile, tx, ty, step, stepAlong);
        }
      }
    }
  }
  ctx.restore();
  // a faint edge, so a white cloth shows on the light card and a black one on the dark
  ctx.save();
  roundRect(ctx, x + 0.75, y + 0.75, size - 1.5, size - 1.5, 13);
  ctx.strokeStyle = "rgba(128,128,128,0.4)";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();
}

const cssFont = (name: string, fallback: string) => {
  const v = getComputedStyle(document.documentElement)
    .getPropertyValue(name)
    .trim();
  return v ? `${v}, ${fallback}` : fallback;
};

/**
 * Paint the share card. Split out from the download so it can be previewed.
 *
 * The figure comes first: the whole of it, head to feet, as large as fits
 * above the list, which is measured first and never lies over it. The list is
 * one row per fabric — its name, then the parts cut from it in small words —
 * and a line for any left out.
 */
export async function renderShareCard(
  opts: ShareCardOptions
): Promise<HTMLCanvasElement> {
  const { svg, viewBox, brand, title, rows, more, locale, dark } = opts;
  const c = dark ? PALETTE.dark : PALETTE.light;
  const rtl = locale === "ar";

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is unavailable");

  // Fonts must be resolved before the first fillText or the metrics are wrong.
  await document.fonts?.ready;
  const sans = cssFont(
    rtl ? "--font-arabic" : "--font-sans",
    "system-ui, sans-serif"
  );
  const display = cssFont(
    rtl ? "--font-arabic" : "--font-display",
    "system-ui, sans-serif"
  );
  ctx.direction = rtl ? "rtl" : "ltr";
  ctx.textAlign = "start";

  // — the list, measured first: the figure takes everything above it —
  const pad = { x: 40, top: 30, bottom: 30 };
  const chip = 44;
  const textStart = rtl ? W - M - pad.x : M + pad.x;
  const textX = rtl ? textStart - chip - 20 : textStart + chip + 20;
  const textMax = W - 2 * M - 2 * pad.x - chip - 20;
  const nameFont = `600 30px ${sans}`;
  const partFont = `400 24px ${sans}`;
  const titleFont = `700 42px ${display}`;
  const width = (text: string, font: string) => {
    ctx.font = font;
    return ctx.measureText(text).width;
  };
  /* a line cut to fit, with an ellipsis */
  const fit = (text: string, font: string, room: number) => {
    if (width(text, font) <= room) return text;
    let cut = text;
    while (cut.length > 1 && width(`${cut}…`, font) > room) cut = cut.slice(0, -1);
    return `${cut.trimEnd()}…`;
  };
  // each row on one line when its name and parts fit, the parts under the name when not
  const laid = rows.map((row) => {
    const name = fit(`${row.name}:`, nameFont, textMax);
    const nameW = width(name, nameFont);
    const one = nameW + width(` ${row.parts}`, partFont) <= textMax;
    return { fabric: row.fabric, name, nameW, one, parts: one ? ` ${row.parts}` : fit(row.parts, partFont, textMax), h: one ? 62 : 92 };
  });
  const titleH = 58;
  const moreH = more ? 50 : 0;
  const panelH = pad.top + titleH + laid.reduce((sum, r) => sum + r.h, 0) + moreH + pad.bottom;
  const panelY = H - BOTTOM - panelH;

  ctx.fillStyle = c.bg;
  ctx.fillRect(0, 0, W, H);

  // — the figure: whole, head to feet, as large as fits above the list —
  const box = { top: FIGURE_TOP, bottom: panelY - 20 };
  const [, , vbW, vbH] = viewBox
    ? viewBox.split(" ").map(Number)
    : [0, 0, svg.viewBox.baseVal?.width ?? 0, svg.viewBox.baseVal?.height ?? 0];
  const ratio = vbW > 0 && vbH > 0 ? vbW / vbH : 1;
  const artH = Math.min(box.bottom - box.top, (W - 2 * M) / ratio);
  const artW = artH * ratio;
  const artY = box.top + (box.bottom - box.top - artH) / 2;

  // warm apricot glow behind the piece
  const cy = artY + artH * 0.42;
  const glow = ctx.createRadialGradient(W / 2, cy, 40, W / 2, cy, artH * 0.62);
  glow.addColorStop(0, dark ? "rgba(255,106,44,0.22)" : "rgba(255,106,44,0.16)");
  glow.addColorStop(1, "rgba(255,106,44,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, panelY);

  // — masthead: the mark and the name at the start, the site at the end, either side of the head —
  const logoSize = 56;
  const logoW = Math.round(logoSize * (267 / 356));
  const mid = 52 + logoSize / 2;
  try {
    const logo = await loadImage("/logo-apricot.png");
    ctx.drawImage(logo, rtl ? W - M - logoW : M, mid - logoSize / 2, logoW, logoSize);
  } catch {
    // The mark is nice to have; the card still works without it.
  }
  ctx.fillStyle = c.ink;
  ctx.font = `700 38px ${display}`;
  ctx.textBaseline = "middle";
  ctx.fillText(brand, rtl ? W - M - logoW - 18 : M + logoW + 18, mid);
  // the site: Latin letters, read left to right in Arabic too
  if (opts.site) {
    ctx.save();
    ctx.direction = "ltr";
    ctx.textAlign = rtl ? "left" : "right";
    ctx.fillStyle = c.muted;
    ctx.font = `600 26px ${cssFont("--font-sans", "system-ui, sans-serif")}`;
    ctx.fillText(opts.site, rtl ? M : W - M, mid);
    ctx.restore();
  }

  try {
    const art = await loadSvg(await svgToXml(svg, artW, artH, c.ink, viewBox));
    ctx.drawImage(art, (W - artW) / 2, artY, artW, artH);
  } catch {
    // fall through — the card still carries the fabric details
  }

  // — the list —
  ctx.fillStyle = c.panel;
  roundRect(ctx, M, panelY, W - M * 2, panelH, 32);
  ctx.fill();

  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = c.ink;
  ctx.font = titleFont;
  ctx.fillText(fit(title, titleFont, W - 2 * M - 2 * pad.x), textStart, panelY + pad.top + 40);

  const chipX = rtl ? textStart - chip : textStart;
  const tiles = await Promise.all(
    laid.map((r) => loadImage(fabricArtwork(r.fabric).url).catch(() => null))
  );
  const rule = (at: number) => {
    ctx.strokeStyle = c.line;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(M + pad.x, at);
    ctx.lineTo(W - M - pad.x, at);
    ctx.stroke();
  };
  let y = panelY + pad.top + titleH;
  laid.forEach((row, i) => {
    rule(y);
    // a 16 cm window of cloth — enough to read the repeat at true scale
    drawFabricChip(ctx, tiles[i], row.fabric, chipX, y + (row.h - chip) / 2, chip, 16);
    const nameY = row.one ? y + row.h / 2 + 10 : y + 38;
    ctx.fillStyle = c.ink;
    ctx.font = nameFont;
    ctx.fillText(row.name, textX, nameY);
    ctx.fillStyle = c.muted;
    ctx.font = partFont;
    if (row.one) ctx.fillText(row.parts, rtl ? textX - row.nameW : textX + row.nameW, nameY);
    else ctx.fillText(row.parts, textX, y + 74);
    y += row.h;
  });
  if (more) {
    rule(y);
    ctx.fillStyle = c.muted;
    ctx.font = `600 26px ${sans}`;
    ctx.fillText(more, textX, y + 34);
  }

  return canvas;
}

/** The share card as a PNG. */
export async function shareCardBlob(opts: ShareCardOptions): Promise<Blob> {
  const canvas = await renderShareCard(opts);
  const blob = await new Promise<Blob | null>((res) =>
    canvas.toBlob(res, "image/png")
  );
  if (!blob) throw new Error("Could not encode the image");
  return blob;
}

/** Hand a picture to the browser as a download. */
export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/** Render the design to a PNG and hand it to the browser as a download. */
export async function exportShareCard(opts: ShareCardOptions): Promise<void> {
  downloadBlob(await shareCardBlob(opts), opts.fileName);
}

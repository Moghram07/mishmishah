"use client";

import { useEffect, useMemo, useReducer } from "react";
import type { Fabric } from "@/types";
import {
  fabricArtwork,
  fabricRepeat,
  hasMeasuredImage,
  noteMeasuredImage,
  type FabricArtwork,
} from "./patterns";

/**
 * Browser-side fabric artwork.
 *
 * The resolution itself lives in `patterns.ts` and is pure. All this adds is
 * the one thing that needs a browser: measuring a photographed tile's true
 * pixel width, so an `image` fabric needs nothing in its record beyond a URL
 * and its measured `cmPerPixel`.
 */

export type { FabricArtwork };
export {
  fabricArtwork,
  fabricRepeat,
  fabricRepeatCm,
  fabricAverageColor,
  repeatShear,
} from "./patterns";

/**
 * Artwork for a fabric, measuring photographed tiles once and re-rendering when
 * their true size is known — with `keep` of its contrast, for a print that
 * comes out only a few pixels a repeat on screen (see `printScale.ts`).
 */
export function useFabricArtwork(fabric: Fabric, keep = 1): FabricArtwork {
  const [version, bump] = useReducer((n: number) => n + 1, 0);
  /* a photographed tile whose record gives its width needs no measuring */
  const src = fabric.source === "image" && !fabric.tilePx ? fabric.imageUrl : undefined;

  useEffect(() => {
    if (!src || hasMeasuredImage(src)) return;
    let live = true;
    const img = new Image();
    img.onload = () => {
      if (!live) return;
      noteMeasuredImage(src, img.naturalWidth);
      bump();
    };
    img.src = src;
    return () => {
      live = false;
    };
  }, [src]);

  // `version` re-runs this once a photographed tile has been measured.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => fabricArtwork(fabric, keep), [fabric, version, keep]);
}

export interface FabricBackgroundOptions {
  /** How wide a window of cloth the element shows, in centimetres. */
  viewCm?: number;
  /** The element's rendered width in CSS pixels — decides flat vs. tiled. */
  elementPx?: number;
  /**
   * Widen the window when needed so at least one whole repeat fits.
   *
   * True scale is the rule everywhere it can inform a decision — the product
   * preview, the card. But a 44 px picker chip showing a quarter of a 20 cm
   * damask is just a beige square: it identifies nothing. A swatch book shows
   * one full repeat for the same reason. Chips opt into this; the exact size is
   * still stated in centimetres next to them.
   */
  fitRepeat?: boolean;
}

/**
 * CSS background showing a window of the fabric at its true print size.
 *
 * Below ~6 px on screen a repeat stops resolving and turns to grey mush, so the
 * swatch falls back to the fabric's average color plus a fine weave.
 */
export function fabricBackground(
  fabric: Fabric,
  { viewCm = 14, elementPx = 56, fitRepeat = false }: FabricBackgroundOptions = {}
): React.CSSProperties {
  const { url, repeatCm, averageColor } = fabricArtwork(fabric);
  const window = fitRepeat ? Math.max(viewCm, repeatCm * 1.15) : viewCm;
  const tilePx = (repeatCm / window) * elementPx;

  if (tilePx < 6) {
    return {
      backgroundColor: averageColor,
      backgroundImage:
        "repeating-linear-gradient(45deg, rgba(0,0,0,0.05) 0 1px, transparent 1px 4px)",
    };
  }

  return {
    backgroundColor:
      fabric.source === "procedural" ? fabric.palette.base : fabric.color,
    backgroundImage: `url("${url}")`,
    backgroundSize: `${(repeatCm / window) * 100}% auto`,
    backgroundRepeat: "repeat",
  };
}

/** The two styles `fabricLayers` gives: the element's, and an offset repeat's layer. */
export interface FabricLayers {
  box: React.CSSProperties;
  layer?: React.CSSProperties;
}

/**
 * The cloth as CSS, with an offset repeat laid as the figure lays it
 * (2026-12-18). Such a fabric's tile holds the cloth sheared back by its
 * shift (see `fabricRepeat`). A CSS background of it is only right on a
 * layer sheared forward by the same amount: `skewY(atan(shift ÷ across))`,
 * as the figure's pattern is (`repeatShear`). Without the shear, each motif
 * leans by that angle and each repeat across sits a shift too high. That
 * holds at any size, even a window narrower than one repeat.
 *
 * `box` styles the element. For any other fabric it is `fabricBackground`
 * itself. For an offset repeat, it is only the ground colour under the layer.
 * `layer`, when there is one, styles a child laid over the element at its
 * full width, with `overflow: hidden` on the element. The skew brings the
 * layer's far edge down by the element's width × shift ÷ across, so the
 * layer starts that much higher and is that much taller. Margin and padding
 * percentages are of the width, so CSS measures this at any element size.
 */
export function fabricLayers(fabric: Fabric, options: FabricBackgroundOptions = {}): FabricLayers {
  const box = fabricBackground(fabric, options);
  const { across, shift } = fabricRepeat(fabric);
  if (!shift || typeof box.backgroundImage !== "string" || !box.backgroundImage.startsWith("url(")) return { box };
  const { backgroundImage, backgroundSize, backgroundRepeat, ...ground } = box;
  const reach = `${+((shift / across) * 100).toFixed(4)}%`;
  return {
    box: ground,
    layer: {
      position: "absolute",
      left: 0,
      top: 0,
      width: "100%",
      height: "100%",
      boxSizing: "content-box",
      marginTop: `-${reach}`,
      paddingBottom: reach,
      backgroundImage,
      backgroundSize,
      backgroundRepeat,
      transform: `skewY(${+((Math.atan2(shift, across) * 180) / Math.PI).toFixed(6)}deg)`,
      transformOrigin: "0 0",
      pointerEvents: "none",
    },
  };
}

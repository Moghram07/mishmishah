"use client";

import { forwardRef, Fragment, memo, useEffect, useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { limitToView } from "@/lib/visualizer/viewRegions";
import type React from "react";
import type { BodyZone, Fabric, FabricRegionId, Outfit } from "@/types";
import { BODY_CANVAS, bodyById } from "@/lib/mannequin/bodies";
import { frameFor, type Viewport } from "@/lib/mannequin/frame";
import { OUTLINE } from "@/lib/mannequin/outline";
import { tintedPhoto } from "@/lib/mannequin/tinted";
import { collarArt, garmentArt, type GarmentArt, type GarmentChoice } from "@/lib/garments/art";
import {
  choiceOf as wornChoice,
  collarOf,
  coveredZones,
  frontOf,
  sleeveOf,
  stack,
  visibleStack,
  wornOn,
  yokeWorn,
} from "@/lib/garments/outfit";
import { FabricRegion, beneathDefs, beneathMasks, useRenderedWidth, type BeneathMasks } from "./FabricRegion";
import { BaseLayer } from "./BaseLayer";
import { baseLayer } from "@/lib/garments/baseLayer";
import { GARMENT_LAYERS, type GarmentLayer } from "@/lib/garments/drawOrder";

/**
 * The dressed mannequin.
 *
 * Bottom to top: the cut-out photograph of the body, tinted to a skin tone;
 * then the worn garments in layer order, each region filled with its own fabric
 * at true print size. The body is an image and the garments are vector, which
 * is the whole point — a photograph is the only thing that looks like a body,
 * and only vector cloth can take a pattern at a real-world scale.
 *
 * It knows nothing about *which* body it is drawing. Everything about the
 * mannequin arrives as data from `lib/mannequin/bodies.ts`.
 */

interface Props {
  outfit: Outfit;
  /** The fabric each worn garment's regions are cut from, by garment id. */
  fabrics: Record<string, Partial<Record<FabricRegionId, Fabric>>>;
  /** Close-up magnification. 1 = the whole figure. */
  zoom?: number;
  /** What a close-up centres on. */
  focus?: readonly [x: number, y: number];
  /**
   * How far the viewer has dragged the close-up from that point, in canvas
   * units. Clamped in `frameFor`, so it can never take the figure off screen.
   */
  pan?: readonly [x: number, y: number];
  /**
   * The stage this is drawn into, when it fills one — see `mannequin/frame.ts`.
   * Without it the picture is the figure's own shape, as everywhere else.
   */
  viewport?: Viewport | null;
  /**
   * How wide the stage is shown, in CSS pixels, when it is drawn at another
   * size and scaled — the phone's, drawn at fewer pixels. What the cloth
   * decides by its size on screen (a print softened, a weave shown) goes by
   * this, so a stage drawn smaller looks the same, only softer.
   */
  shownWidth?: number;
  /** The width it is drawn at when sharp, in CSS pixels, if it is drawn quick at times — its filters stay cut for that. */
  sharpWidth?: number;
  className?: string;
  /** Pointer handlers, so the close-up can be dragged. */
  onPointerDown?: (e: React.PointerEvent<SVGSVGElement>) => void;
  onPointerMove?: (e: React.PointerEvent<SVGSVGElement>) => void;
  onPointerUp?: (e: React.PointerEvent<SVGSVGElement>) => void;
  onPointerCancel?: (e: React.PointerEvent<SVGSVGElement>) => void;
  /**
   * The phone's figure, where a tap changes the part tapped (2026-12-25):
   * each garment, its layers and its regions, and the skin, carry `data-`
   * names and ids, and `tapRef` is given the way to ask what lies under a
   * point — see `StageTap`. Off everywhere else, so every other picture's
   * markup stays as it was.
   */
  tapParts?: boolean;
  tapRef?: React.MutableRefObject<StageTap | null>;
}

/** What lies under a point of the screen on the figure, as drawn: the skin, or a garment's region — see `tapParts`. */
export interface StageHit {
  kind: "skin" | "garment";
  garmentId?: string;
  /** The region tapped, as cut (`data-region`), and the layer it is drawn in (`data-layer`, see `GARMENT_LAYERS`). */
  region?: string;
  layer?: string;
  /** The body's zones the point lies in: what tells a sleeve from the bodice it is cut in one with. */
  zones: BodyZone[];
  /** What lights up, by what it is: the skin, or the garment, its layer, its region — see `GlowPiece`. */
  glow: { skin?: GlowPiece[]; garment?: GlowPiece[]; layer?: GlowPiece[]; region?: GlowPiece[]; over?: GlowPiece[]; plus?: GlowPiece[] };
  /** Screen px a canvas unit, at this view. */
  scale: number;
}
/** `fast`: regions and the skin only, without asking the browser — for the many points a bubble's place is tried at. */
export type StageTap = (clientX: number, clientY: number, fast?: boolean) => StageHit | null;
/**
 * A piece of what a tap lights up: a region's own silhouette — the mask it is
 * drawn through, white — clipped as the stage clips it; or, for what has no
 * mask of its own (a button, a buckle), the element itself.
 */
export type GlowPiece = { mask: string; clip?: string } | { use: string };

/* asking whether a point lies in a path: one canvas, each path parsed once */
let probe: CanvasRenderingContext2D | null | undefined;
const parsed = new Map<string, Path2D>();
function inPath(d: string, x: number, y: number, rule: CanvasFillRule = "nonzero"): boolean {
  if (probe === undefined) probe = typeof document === "undefined" ? null : document.createElement("canvas").getContext("2d");
  if (!probe) return false;
  let path = parsed.get(d);
  if (!path) {
    path = new Path2D(d);
    parsed.set(d, path);
  }
  return probe.isPointInPath(path, x, y, rule);
}

/** Whether a point (canvas units) lies in a region's silhouette: the shapes of its mask, each through its own transforms. */
function inSilhouette(maskId: string, x: number, y: number): boolean {
  const mask = document.getElementById(maskId);
  if (!mask) return false;
  for (const el of mask.querySelectorAll<SVGGeometryElement>("path, rect, ellipse, circle, polygon")) {
    let m = new DOMMatrix();
    for (let n: Element | null = el; n && n !== mask; n = n.parentElement) {
      const t = (n as SVGGraphicsElement).transform?.baseVal?.consolidate();
      if (t) m = t.matrix.multiply(m);
    }
    if (el.isPointInFill(new DOMPoint(x, y).matrixTransform(m.inverse()))) return true;
  }
  return false;
}

const CANVAS = [BODY_CANVAS.width, BODY_CANVAS.height] as const;
const PIVOT = [BODY_CANVAS.width / 2, BODY_CANVAS.height / 2] as const;


/**
 * How far something must run on past a cloth's edge for the edge to count as
 * lying on it. An edge is stroked two units wide, centred on the cloth's edge,
 * so half of it lies on the cloth; what lies under the other half has to reach
 * past it, or the edge is against the page.
 */
const EDGE_REACH = 3;

/**
 * How far past a tie the leaves laid again over it reach: enough to take in
 * the tie's own soft edge, so no rim of the knot shows over a leaf.
 */
const FALL_MARGIN = 2;

/** A layout effect in the browser; nothing on the server, which has no layout to wait for. */
const useBrowserLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/*
  Memoised: the stage redraws only when what it shows changes — never for a
  tab, a category or a filter in the panel beside it.
*/
export const MannequinStage = memo(forwardRef<SVGSVGElement, Props>(
  function MannequinStage(
    {
      outfit,
      fabrics,
      zoom = 1,
      focus,
      pan,
      viewport,
      shownWidth,
      sharpWidth,
      className,
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel,
      tapParts = false,
      tapRef,
    },
    ref
  ) {
    const raw = useId().replace(/:/g, "");
    const uid = (name: string) => `${raw}-${name}`;

    const body = bodyById(outfit.bodyType);
    /* the photograph in its tone, tinted once and kept, and the outline it is clipped to — see `mannequin/tinted.ts` */
    const photo = tintedPhoto(outfit.bodyType, outfit.skinTone);
    const outline = OUTLINE[outfit.bodyType];

    /*
      Nothing cut for another body gets past here, however stale the state.
      The filter has to come before *both* derivations, not just before the
      drawing: a garment's coverage erases zones of the figure it was cut for,
      so a dress that reached the male mannequin would erase his torso and
      thigh whether or not it was drawn — turning a wrong garment into a hole.
    */
    /* as it is sewn: no dress above the bust under a jacket — see `yokeWorn` */
    const worn = yokeWorn(wornOn(outfit.worn, outfit.bodyType));
    const visible = visibleStack(worn);
    /*
      What the mannequin wears under everything, as far as what is worn leaves
      it showing — see `baseLayer`. Asked of everything worn, not only what is
      drawn: a top hidden under a layer over it is still on.
    */
    const base = baseLayer(outfit.bodyType, stack(worn).map(({ garment }) => garment.category));
    const covered = coveredZones(worn);
    const bare = (Object.keys(body.zones) as BodyZone[]).filter(
      (zone) => !covered.has(zone)
    );
    /** Bare zones that hang in front of the clothes rather than behind them. */
    const inFront = body.overlay.filter((zone) => !covered.has(zone));

    /*
      What each garment is worn inside: every garment after it in the stack
      that holds what is under it — a jacket. See `Encloses`: from the
      jacket's shoulders to its hem the garment shows only within the jacket,
      and is hidden outside it, except a sleeve's end below the jacket's cuff.
    */
    const holders = visible.flatMap(({ garment, worn: w }) => {
      const held = garmentArt(garment.asset.front)?.encloses;
      /* an abaya holds what is under it by its sleeve and its front: asked of them, as it is worn */
      const encloses = typeof held === "function" ? held({ sleeve: sleeveOf(w), front: frontOf(w) }) : held;
      return encloses ? [{ id: garment.id, encloses }] : [];
    });
    const insideOf = (index: number) =>
      holders.filter((h) => visible.findIndex((v) => v.garment.id === h.id) > index);

    /** Everything a worn garment is cut to — its neckline, collar opening, sleeves and skirt. */
    const choiceOf = (w: (typeof worn)[number]): GarmentChoice => {
      /* under a jacket, it comes out from under the jacket's hem no wider */
      const index = visible.findIndex((v) => v.worn === w);
      const inside = index >= 0 ? insideOf(index)[0]?.encloses.hem : undefined;
      /* a bottom under a top, and no jacket: it comes out from under the top's hem no wider — see `coverOf` */
      const over =
        !inside && index >= 0 && visible[index].garment.category === "bottom"
          ? visible.slice(index + 1).find((v) => garmentArt(v.garment.asset.front)?.cover)
          : undefined;
      const underTop = over ? garmentArt(over.garment.asset.front)!.cover!(choiceOf(over.worn)) : undefined;
      /* what it is cut to on its own — see `wornChoice` — and what it is worn under */
      const own = wornChoice(w);
      /* a necktie reaches the waistband of what it is worn over: the bottom under it, if any — see `necktieTo` */
      const waistband =
        own.tie === "necktie" && own.tieUnder && index >= 0
          ? visible
              .slice(0, index)
              .reverse()
              .map((v) => (v.garment.category === "bottom" ? garmentArt(v.garment.asset.front)?.waistband : undefined))
              .find(Boolean)
          : undefined;
      return {
        ...own,
        ...(inside ? { inside } : {}),
        ...(underTop ? { underTop } : {}),
        ...(waistband ? { waistband } : {}),
      };
    };

    /*
      The cloth lying over the arms. A forearm hangs in front of whatever is
      worn below it, so it is painted back over the clothes — but never over a
      sleeve, which lies over the arm. A sleeve ends wherever its length puts
      it, in the middle of an arm zone as often as not, and without this the
      bottom of every sleeve that reached the forearm was painted over.
    */
    const armCovers = visible.flatMap(({ garment, worn: w }) => {
      const art = garmentArt(garment.asset.front);
      return art?.armCover?.(choiceOf(w)) ?? [];
    });
    /*
      The bare upper arm below the pit, in front of cloth that stands out from
      her side there — see `GarmentArt.armsBehind` — while nothing covers it.
    */
    const belowPit =
      body.armBelowPit &&
      !covered.has("upperArm") &&
      visible.some(({ garment, worn: w }) => garmentArt(garment.asset.front)?.armsBehind?.(choiceOf(w)))
        ? body.armBelowPit
        : undefined;
    const armsFront = inFront.length > 0 || belowPit !== undefined;

    /*
      A shirt worn inside a jacket over trousers is tucked into them (2026-12-18, the suit):
      nothing of it shows below the trousers' waistband, so in the jacket's opening under
      the button it is the waistband and the fly that show, as on any suit, not the shirt's
      tails. Its cuffs, in the jacket's cuff windows, are not tucked.
    */
    const tuckOf = (index: number) => {
      if (index < 0 || !garmentArt(visible[index].garment.asset.front)?.tucks) return undefined;
      const holder = insideOf(index)[0];
      const band = visible
        .slice(0, index)
        .reverse()
        .map((v) => (v.garment.category === "bottom" ? garmentArt(v.garment.asset.front)?.waistband : undefined))
        .find(Boolean);
      return holder && band ? { id: visible[index].garment.id, top: band[0], windows: holder.encloses.windows } : undefined;
    };
    const tucks = visible.flatMap((_, index) => tuckOf(index) ?? []);

    /** Each jacket a garment is worn inside, outermost last, as masks round what it draws — and a tucked shirt's waistband. */
    const insideFor = (index: number) => (node: ReactNode) => {
      const held = insideOf(index).reduce<ReactNode>(
        (inner, h) => <g mask={`url(#${uid(`inside-${h.id}`)})`}>{inner}</g>,
        node
      );
      const tuck = tuckOf(index);
      return tuck ? <g mask={`url(#${uid(`tucked-${tuck.id}`)})`}>{held}</g> : held;
    };

    /*
      Each worn garment's drawings, as they will be drawn — its regions cut to
      what it is worn with, and its collar's two halves. Asked once, for the
      drawing pass and for the masks that say what lies under every edge. Which
      drawing a region takes is explained at the drawing pass below.
    */
    const layers = visible.map(({ garment, worn: w }, index) => {
      const art = garmentArt(garment.asset.front);
      const collar = collarOf(w);
      const cutFor = (region: FabricRegionId) =>
        art?.cut?.(choiceOf(w))?.[region] ??
        (collar && art?.variants?.[collar.opening]?.[region]) ??
        art?.regions[region];
      /* a collar drawn to the cut it is sewn to, where its drawing follows the cut */
      const collarCut = (drawing: GarmentArt | undefined) => drawing?.cut?.(choiceOf(w))?.collar ?? drawing?.regions.collar;
      const front = collar ? collarCut(collarArt(collar.asset.front)) : undefined;
      const behind = collar?.asset.behindBody ? collarCut(collarArt(collar.asset.behindBody)) : undefined;
      /*
        its tie, where it is knotted: round a shirt collar's band, under its
        leaves — the collar's to draw, see `Collar.ties` — or at the neck,
        over any other collar, or on its belt
      */
      const tie = (collar && collarArt(collar.asset.front)?.cut?.(choiceOf(w))?.tie) ?? art?.cut?.(choiceOf(w))?.tie;
      return { garment, index, cutFor, front, behind, tie };
    });

    /*
      Everything an edge can lie on: the figure, and every piece of cloth worn,
      each as it is drawn — inside a jacket, only where it shows. An edge with
      any of it under it is drawn dark and shades it; an edge with nothing
      under it but the page keeps its rim. See `FabricRegion`'s `beneath`.
    */
    /** Whether a garment wears cloth in a region: a region with no fabric is not drawn. */
    const clothed = (id: string, region: FabricRegionId) => Boolean(fabrics[id]?.[region]);
    const underAll = (
      <>
        <path d={outline} fill="#fff" fillRule="evenodd" />
        {layers.map(({ garment, index, cutFor, front, behind }) => (
          <g key={garment.id}>
            {behind && clothed(garment.id, "collar") && behind.shape("#fff")}
            {insideFor(index)(
              <>
                {garment.fabricRegions.map((region) => {
                  const drawing = cutFor(region);
                  return drawing && clothed(garment.id, region) ? (
                    <g key={region}>
                      {drawing.shape("#fff")}
                      {drawing.over?.shape("#fff")}
                    </g>
                  ) : null;
                })}
                {front && clothed(garment.id, "collar") && front.shape("#fff")}
              </>
            )}
          </g>
        ))}
      </>
    );
    const beneath: BeneathMasks = beneathMasks(uid);

    const localRef = useRef<SVGSVGElement | null>(null);
    const renderPx = useRenderedWidth(localRef);

    /*
      Every filter and mask cut to what is on screen, after each render and
      before the browser paints it — pixel for pixel the same picture; see
      `viewRegions.ts`. All but the mask the photograph is drawn through.
    */
    useBrowserLayoutEffect(() => {
      const svg = localRef.current;
      if (svg) limitToView(svg, new Set([uid("body")]), sharpWidth);
    });

    /*
      What lies under a point, for a tap (`tapParts`): the screen's elements
      there, top first, as the browser finds them — but a mask hides without
      stopping a touch, so what a mask hides is asked of its shapes here: the
      bare arm in front of the clothes, and a garment worn inside a jacket.
    */
    const tag = <T extends string>(attrs: Record<T, string>) => (tapParts ? attrs : {});
    useBrowserLayoutEffect(() => {
      if (!tapRef) return;
      if (!tapParts) {
        tapRef.current = null;
        return;
      }
      tapRef.current = (clientX, clientY, fast = false) => {
        const svg = localRef.current;
        const ctm = svg?.getScreenCTM();
        if (!svg || !ctm) return null;
        const at = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse());
        const [x, y] = [at.x, at.y];
        const zones = (Object.keys(body.zones) as BodyZone[]).filter((z) => inPath(body.zones[z], x, y));
        /* the skin as it shows: the photograph's mask, within the figure's outline */
        const skinGlow: GlowPiece[] = [{ mask: uid("body"), clip: uid("figure") }];
        const piecesOf = (el: SVGGElement | null): GlowPiece[] | undefined => {
          if (!el) return undefined;
          const masks = [...(el.dataset.mask ? [el] : []), ...el.querySelectorAll<SVGGElement>("[data-mask]")].map((e) => ({ mask: e.dataset.mask! }));
          return masks.length > 0 ? masks : [{ use: el.id }];
        };
        const scale = Math.hypot(ctm.a, ctm.b);
        const onFigure = inPath(outline, x, y, "evenodd");
        /*
          What lies over a part, cut out of its glow: the regions of what is
          worn over it (later in the picture), and the bare arms hanging in
          front. The skin is under everything; the arms in front go back on.
        */
        const regionsAll = [...svg.querySelectorAll<SVGGElement>("[data-garment] [data-mask]")];
        const frontArms: GlowPiece[] = armsFront ? [{ mask: uid("front"), clip: uid("figure") }] : [];
        const overOf = (g: SVGGElement): GlowPiece[] => [
          ...regionsAll.filter((r) => !g.contains(r) && g.compareDocumentPosition(r) & Node.DOCUMENT_POSITION_FOLLOWING).map((r) => ({ mask: r.dataset.mask! })),
          ...frontArms,
        ];
        const skinHit = (): StageHit => ({
          kind: "skin",
          zones,
          glow: { skin: skinGlow, over: regionsAll.map((r) => ({ mask: r.dataset.mask! })), ...(frontArms.length ? { plus: frontArms } : {}) },
          scale,
        });
        /* the bare arm hanging in front of the clothes, where no sleeve lies over it */
        const front =
          onFigure &&
          (inFront.some((z) => zones.includes(z)) || (belowPit !== undefined && inPath(belowPit, x, y))) &&
          !armCovers.some((d) => inPath(d, x, y));
        if (front) return skinHit();
        /* worn inside a jacket: shown only within it from its shoulders to its hem; a tucked shirt, not below the waistband */
        const hidden = (index: number) =>
          insideOf(index).some(
            ({ encloses: e }) => y >= e.band[0] && y <= e.band[1] && ![...e.envelope, ...e.windows].some((d) => inPath(d, x, y))
          ) ||
          (() => {
            const t = tuckOf(index);
            return !!t && y >= t.top && !t.windows.some((d) => inPath(d, x, y));
          })();
        /*
          Each garment's regions, top first, by their own silhouettes — the
          shapes of the mask each is drawn through: the browser's own answer
          would take the shading laid over a region, which can reach far past
          it. What has no silhouette (a button, a buckle) is the browser's:
          those it finds here, in their layers.
        */
        const hits = fast ? [] : document.elementsFromPoint(clientX, clientY).filter((el) => svg.contains(el) && el !== svg);
        const trims = new Set(hits.filter((el) => !el.closest("[data-region]")).map((el) => el.closest<SVGGElement>("[data-garment] [data-layer]")).filter((g): g is SVGGElement => !!g));
        const candidates = [...regionsAll, ...trims].sort((a, b) =>
          a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? 1 : -1
        );
        for (const part of candidates) {
          const g = part.closest<SVGGElement>("[data-garment]")!;
          const id = g.dataset.garment!;
          const index = visible.findIndex((v) => v.garment.id === id);
          if (index < 0 || hidden(index)) continue;
          if (part.dataset.mask && !inSilhouette(part.dataset.mask, x, y)) continue;
          const layer = part.closest<SVGGElement>("[data-layer]");
          const region = part.dataset.region ? part : null;
          return {
            kind: "garment",
            garmentId: id,
            layer: layer?.dataset.layer,
            region: region?.dataset.region,
            zones,
            glow: { garment: piecesOf(g), layer: piecesOf(layer), region: piecesOf(region), over: overOf(g) },
            scale,
          };
        }
        /* her tank and shorts under it all: nothing to change there */
        if (hits.some((el) => el.closest("[data-tap-none]"))) return null;
        if (onFigure) return skinHit();
        return null;
      };
    });

    // A close-up frames a window of the canvas around whatever is being edited,
    // plus however far the viewer has dragged it. See `mannequin/frame.ts`.
    const frame = frameFor(zoom, focus, pan, viewport);

    /**
     * One region of one piece, filled with its cloth. Shared by the pass that
     * draws behind the photograph and the pass that draws in front of it, so
     * both halves of a collar band take the same fabric, grain and topstitch —
     * which is the only way the join can be invisible.
     */
    const cutRegion = (
      garmentId: string,
      worn: (typeof visible)[number]["worn"],
      region: FabricRegionId,
      drawing: Parameters<typeof FabricRegion>[0]["drawing"] | undefined,
      key: string,
      under: BeneathMasks | undefined = beneath
    ) => {
      /* cut from another region's cloth where it says so — a dress in one piece's skirt from its top's, a belt from the belt's */
      const fabric = (drawing?.cloth && fabrics[garmentId]?.[drawing.cloth]) || fabrics[garmentId]?.[region];
      if (!drawing || !fabric) return null;
      const cloth = (
        <FabricRegion
          beneath={under}
          key={key}
          uidBase={`${raw}-${key}`}
          drawing={drawing}
          fabric={fabric}
          cmPerUnit={BODY_CANVAS.cmPerUnit}
          pxPerUnit={(shownWidth ?? renderPx) / frame.w}
          direction={outfit.direction}
          pivot={PIVOT}
          canvas={CANVAS}
          // Real garments are topstitched; `hidden` is the choice.
          stitch={worn.stitch[region] ?? "tonal"}
          body={outfit.bodyType}
          zoom={zoom}
          /* the garment's stripes, sewn on whichever of its regions they lie on, and its cuffs' own cloth */
          inlayFabric={fabrics[garmentId]?.trim}
          partFabrics={fabrics[garmentId]?.cuff ? { cuff: fabrics[garmentId]!.cuff! } : undefined}
        />
      );
      /* on the phone's figure, each region named for a tap — see `tapParts` */
      return tapParts ? (
        <g key={key} data-region={region} data-mask={`${raw}-${key}-mask`} id={uid(`tap-${key}`)}>
          {cloth}
        </g>
      ) : (
        cloth
      );
    };

    return (
      <svg
        ref={(node) => {
          localRef.current = node;
          if (typeof ref === "function") ref(node);
          else if (ref) ref.current = node;
        }}
        viewBox={frame.viewBox}
        className={className}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        role="img"
        aria-label={outfit.bodyType}
        // keeps the shading layers' `multiply` blending inside the drawing
        style={{ isolation: "isolate" }}
      >
        <defs>
          {/*
            The body's edge: its outline, traced from the photograph and drawn
            as curves, so it stays clean at any zoom — the photograph's own edge
            is 1.5 pixels to a unit, steps at 8×. The skin tone is in the
            photograph itself, tinted once by the curve of `skinTint.ts`
            (`mannequin/tinted.ts`), not by a filter on every redraw.
          */}
          <clipPath id={uid("figure")}>
            <path d={outline} clipRule="evenodd" />
          </clipPath>

          {/*
            What of the body is still showing. Covered zones are cut away so no
            pale edge of mannequin survives around a garment — but a zone the
            garments left bare wins the argument, because zones overlap the way
            bodies do. An arm hanging over a hip stays an arm when the hip is in
            trousers.
          */}
          <mask
            id={uid("body")}
            maskUnits="userSpaceOnUse"
            x="0"
            y="0"
            width={CANVAS[0]}
            height={CANVAS[1]}
          >
            <rect
              x="0"
              y="0"
              width={CANVAS[0]}
              height={CANVAS[1]}
              fill="#fff"
            />
            {[...covered].map((zone) => (
              <path key={zone} d={body.zones[zone]} fill="#000" />
            ))}
            {bare.map((zone) => (
              <path key={zone} d={body.zones[zone]} fill="#fff" />
            ))}
          </mask>

          {/*
            What lies under the edges — see `underAll`: `under` itself, where a
            shadow may fall; `under-dark` the same shrunk by `EDGE_REACH`, which
            an edge lies inside only where something runs on past it; and
            `under-rim`, the rest, where an edge is against the page.
          */}
          {beneathDefs(uid, CANVAS, underAll, { reach: EDGE_REACH, contact: 1.6 })}

          {armsFront && (
            <mask
              id={uid("front")}
              maskUnits="userSpaceOnUse"
              x="0"
              y="0"
              width={CANVAS[0]}
              height={CANVAS[1]}
            >
              {inFront.map((zone) => (
                <path key={zone} d={body.zones[zone]} fill="#fff" />
              ))}
              {belowPit && <path d={belowPit} fill="#fff" />}
              {armCovers.map((d, i) => (
                <path key={`cover-${i}`} d={d} fill="#000" />
              ))}
            </mask>
          )}
          {/*
            The arm itself, from the photograph: the zones it hangs in front
            through hold all of it, and so reach a little past it, where a
            sleeve's shadow on it has nothing to fall on.
          */}
          {inFront.length > 0 && armCovers.length > 0 && (
            <mask
              id={uid("arm")}
              maskUnits="userSpaceOnUse"
              x="0"
              y="0"
              width={CANVAS[0]}
              height={CANVAS[1]}
            >
              <path d={outline} fill="#fff" fillRule="evenodd" />
            </mask>
          )}

          {/* inside a jacket: hidden from its shoulders to its hem, but within it */}
          {holders.map(({ id, encloses }) => (
            <mask
              key={id}
              id={uid(`inside-${id}`)}
              maskUnits="userSpaceOnUse"
              x="0"
              y="0"
              width={CANVAS[0]}
              height={CANVAS[1]}
            >
              <rect x="0" y="0" width={CANVAS[0]} height={CANVAS[1]} fill="#fff" />
              <rect
                x="0"
                y={encloses.band[0]}
                width={CANVAS[0]}
                height={encloses.band[1] - encloses.band[0]}
                fill="#000"
              />
              {[...encloses.envelope, ...encloses.windows].map((d, i) => (
                <path key={i} d={d} fill="#fff" />
              ))}
            </mask>
          ))}

          {/* a shirt tucked in: hidden below the waistband's top, but in the jacket's cuff windows */}
          {tucks.map(({ id, top, windows }) => (
            <mask
              key={id}
              id={uid(`tucked-${id}`)}
              maskUnits="userSpaceOnUse"
              x="0"
              y="0"
              width={CANVAS[0]}
              height={CANVAS[1]}
            >
              <rect x="0" y="0" width={CANVAS[0]} height={CANVAS[1]} fill="#fff" />
              <rect x="0" y={top} width={CANVAS[0]} height={CANVAS[1] - top} fill="#000" />
              {windows.map((d, i) => (
                <path key={i} d={d} fill="#fff" />
              ))}
            </mask>
          ))}
        </defs>

        {/*
          The arc of a collar's band that passes *behind* the neck, drawn under
          the photograph so the body hides all but the sliver either side. A
          band that only ever appears in front of the throat reads as paint on
          skin; this is the half that makes it read as wrapped. Nothing else in
          the stage draws below the body, and nothing else should.
        */}
        {visible.map(({ garment, worn }) => {
          const collar = collarOf(worn);
          const behind = collar?.asset.behindBody
            ? collarArt(collar.asset.behindBody)
            : undefined;
          if (!behind) return null;
          return (
            <g key={`${garment.id}-behind`}>
              {cutRegion(
                garment.id,
                worn,
                "collar",
                /* its back as worn on this garment — a shirt collar's on a garment it does not wrap is its level fold's: see `Collar.wrapsOn` */
                behind.cut?.(choiceOf(worn))?.collar ?? behind.regions.collar,
                `${garment.id}-${collar!.id}-behind`,
                undefined
              )}
            </g>
          );
        })}

        <g mask={`url(#${uid("body")})`} {...tag({ "data-skin": "", id: uid("tap-skin") })}>
          <image
            href={photo}
            x="0"
            y="0"
            width={CANVAS[0]}
            height={CANVAS[1]}
            clipPath={`url(#${uid("figure")})`}
          />
        </g>

        {/*
          The base layer, under every garment: her tank and shorts, his
          shorts, as far as what is worn leaves them showing. Inside a jacket
          as any inner layer is, so with no top under it the tank shows only
          in the jacket's opening.
        */}
        {base.length > 0 &&
          insideFor(-1)(
            /* a tap on it does nothing: there is nothing to change in it */
            tapParts ? (
              <g data-tap-none="">
                <BaseLayer pieces={base} uid={uid} beneath={beneath} canvas={CANVAS} />
              </g>
            ) : (
              <BaseLayer pieces={base} uid={uid} beneath={beneath} canvas={CANVAS} />
            )
          )}

        {visible.map(({ garment, worn }, index) => {
          const art = garmentArt(garment.asset.front);
          if (!art) return null;
          /* each jacket it is worn inside, outermost last */
          const inside = insideFor(index);
          // Only ever a collar this garment can actually be sewn one of.
          const collar = collarOf(worn);
          const collarDrawing = collar
            ? collarArt(collar.asset.front)
            : undefined;
          const cut = (
            region: FabricRegionId,
            drawing: (typeof art)["regions"][FabricRegionId],
            key: string
          ) => cutRegion(garment.id, worn, region, drawing, key);
          /*
            The collar names the opening it needs and the garment cuts it. A
            standing band is sewn at the base of the neck; hang one from a crew
            neck thirty units lower and it stands on the chest, which is what
            every collar here used to do. Falling back to the default cut means
            a garment that offers no such variant simply keeps its own.
          */
          /*
            Two different questions, in the order they have to be asked.

            A **neckline** is the wearer's choice of cut and owns the whole
            top of the garment, so it wins. A **variant** is the older, smaller
            mechanism underneath it: a garment keeping a second copy of a region
            for whichever opening a collar happens to need. Garments that take
            necklines do not use variants at all — the cut already decides what
            opening there is, which is what stops the picker from lying about
            what you are looking at.
          */
          const { cutFor, front: collarFront, tie: collarTie } = layers[index];
          const choice = choiceOf(worn);
          /* its tie — drawn only with a cloth of its own, which it has only when it is on */
          const tie = collarTie ? cut("tie", collarTie, collar ? `${garment.id}-${collar.id}-tie` : `${garment.id}-tie`) : null;
          /* each of its parts, by the layer it is drawn in — see `GARMENT_LAYERS` for the order, and why */
          const parts: Record<GarmentLayer, ReactNode> = {
            cloth: garment.fabricRegions.map((region) => cut(region, cutFor(region), `${garment.id}-${region}`)),
            /* the garment's own hardware as cut — a placket's buttons — under the collar */
            buttons: art.cutTrim?.(choice),
            /* the collar is sewn on top of the neckline it closes */
            collar: collarDrawing && cut("collar", collarFront, `${garment.id}-${collar!.id}`),
            /*
              cloth worn over all of those — a belt, a sash and its bow — so it
              covers a collar's end, the placket and the last button at the
              waist; cut from its own cloth where it has one, else the region's
            */
            belt: garment.fabricRegions.map((region) => {
              const over = cutFor(region)?.over;
              const cloth = over?.cloth && fabrics[garment.id]?.[over.cloth] ? over.cloth : region;
              return over ? cut(cloth, over, `${garment.id}-${region}-over`) : null;
            }),
            /* the belt's buckle, on it */
            buckle: art.beltTrim?.(choice),
            /* a band collar's placket buttons from just under the band; otherwise the opening's, or the garment's own — under a necktie's blade */
            trim: (collar?.build.fall === "none" ? art.bandTrim : undefined) ?? (collar && art.openingTrim?.[collar.opening]) ?? art.trim,
            /* its tie, over the collar and the belt, and the placket */
            tie,
            /*
              the collar laid again over a tie knotted under it — a shirt
              collar's leaves over a necktie's knot or her bow, a Peter Pan's
              halves over her bow — and only over the tie, so its points lie
              over the knot's sides and the bow's loops: see the collar's `over`
            */
            fall:
              tie && collarFront?.over ? (
                <g>
                  <mask id={uid(`fall-${garment.id}`)} maskUnits="userSpaceOnUse" x="0" y="0" width={CANVAS[0]} height={CANVAS[1]}>
                    <g stroke="#fff" strokeWidth={FALL_MARGIN * 2} strokeLinejoin="round">
                      {collarTie!.shape("#fff")}
                    </g>
                  </mask>
                  <g mask={`url(#${uid(`fall-${garment.id}`)})`}>{cut("collar", collarFront.over, `${garment.id}-${collar!.id}-fall`)}</g>
                </g>
              ) : null,
            cuffs: art.cuffTrim?.(choice),
            collarTrim: collarDrawing?.trim,
            /* the button closing a collar's band — under the knot of a tie round the band, so not drawn */
            bandButtons: choice.tieUnder ? null : collarDrawing?.bandButtons?.(art.collarButtons ?? 1, choice),
          };
          return (
            <g key={garment.id} {...tag({ "data-garment": garment.id, id: uid(`tap-${garment.id}`) })}>
              {inside(
                <>
                  {GARMENT_LAYERS.map((layer) =>
                    tapParts ? (
                      <g key={layer} data-layer={layer} id={uid(`tap-${garment.id}-${layer}`)}>
                        {parts[layer]}
                      </g>
                    ) : (
                      <Fragment key={layer}>{parts[layer]}</Fragment>
                    )
                  )}
                </>
              )}
            </g>
          );
        })}

        {/*
          A bare arm hangs in front of the skirt it is standing next to, so the
          photograph is drawn a second time through the zones nothing covered.
          Skip it entirely when every such zone is under a sleeve.
        */}
        {armsFront && (
          <g mask={`url(#${uid("front")})`} {...tag({ id: uid("tap-skin-front"), pointerEvents: "none" })}>
            <image
              href={photo}
              x="0"
              y="0"
              width={CANVAS[0]}
              height={CANVAS[1]}
              clipPath={`url(#${uid("figure")})`}
            />
          </g>
        )}
        {/*
          ...and the shadow each sleeve's end throws on it. The arm painted back
          over the clothes covers the one the sleeve drew on the skin beneath,
          so it is drawn again here, on that arm only.
        */}
        {inFront.length > 0 && armCovers.length > 0 && (
          <g mask={`url(#${uid("front")})`} style={{ mixBlendMode: "multiply" }}>
            <g mask={`url(#${uid("arm")})`}>
              <g
                filter={`url(#${uid("contact")})`}
                fill="none"
                stroke="#5c4a3e"
                strokeOpacity={0.5}
                strokeWidth={3.2}
                strokeLinejoin="round"
              >
                {armCovers.map((d, i) => (
                  <path key={i} d={d} />
                ))}
              </g>
            </g>
          </g>
        )}
      </svg>
    );
  }
));

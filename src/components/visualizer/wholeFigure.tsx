import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import type { Fabric, FabricRegionId, Outfit } from "@/types";
import type { Viewport } from "@/lib/mannequin/frame";
import { MannequinStage } from "./MannequinStage";

/**
 * The whole figure, head to feet, drawn afresh for the share picture —
 * whatever the stage on screen is showing.
 *
 * The stage on screen is no use for this: zoomed in, its filters and masks
 * are cut to the part it shows (see `viewRegions.ts`), so a copy of it framed
 * whole would lose whatever lies past that. So the figure is drawn again, at
 * the whole view and the size it takes on the card, into a box that is never
 * put in the page — never laid out or painted, its ids its own — and handed
 * back as a copy to serialize.
 */
export function wholeFigure(
  outfit: Outfit,
  fabrics: Record<string, Partial<Record<FabricRegionId, Fabric>>>,
  width: number,
  height: number,
  /** Framed on a part instead — an option's picture on the phone, as `pictureRecipes` frames it. */
  view?: { zoom: number; focus: readonly [number, number] },
  /**
   * Framed as the phone's stage frames it (2027-01-01): in its viewport, the
   * room for its controls kept, and the cloth decided for the size it is
   * shown at — `shownWidth`, the stage's width at the zoom the picture is for.
   */
  stage?: { viewport: Viewport; shownWidth: number }
): SVGSVGElement | null {
  const host = document.createElement("div");
  const root = createRoot(host, { identifierPrefix: "card-" });
  const drawn: { svg: SVGSVGElement | null } = { svg: null };
  try {
    flushSync(() => {
      root.render(
        <MannequinStage
          ref={(node) => {
            if (node) drawn.svg = node;
          }}
          outfit={outfit}
          fabrics={fabrics}
          zoom={view?.zoom}
          focus={view?.focus}
          viewport={stage?.viewport ?? { width, height }}
          shownWidth={stage?.shownWidth ?? width}
          /*
            0: every filter and mask left whole, as drawn. Cutting them to the
            view measures boxes, and a figure never put in the page has none
            to measure — the cuts came out empty, and the legs showed through
            a skirt.
          */
          sharpWidth={0}
        />
      );
    });
    return drawn.svg ? (drawn.svg.cloneNode(true) as SVGSVGElement) : null;
  } finally {
    root.unmount();
  }
}

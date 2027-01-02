"use client";

import { startTransition, useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  RotateCcw,
  X,
  Sparkles,
  Download,
  Ruler,
  Loader2,
  ZoomIn,
  Move,
  Shirt,
  Sofa,
  Undo2,
  Redo2,
  Pointer,
} from "lucide-react";
import { useVisualizer } from "@/components/providers/VisualizerProvider";
import { useI18n } from "@/lib/i18n/I18nProvider";
import { useTheme } from "@/lib/theme/ThemeProvider";
import { productTemplates } from "@/lib/data/products";
import { garmentById, garmentsFor, defaultGarment } from "@/lib/data/garments";
import { stripeEdgesFor, stripesFor, tiePlacesFor, tiesFor } from "@/lib/data/collars";
import { necklinesForGarment } from "@/lib/data/necklines";
import { skirtLengthsFor, skirtShapesFor, waistsFor } from "@/lib/data/skirts";
import { legsFor } from "@/lib/data/legs";
import { frontsFor } from "@/lib/data/fronts";
import { beltsFor, bowPlacesFor, buttonColorsFor, buttonRowsFor, buttonsFor } from "@/lib/data/closures";
import { pocketsFor } from "@/lib/data/pockets";
import {
  sleeveCuffById,
  sleeveCuffsFor,
  sleeveLengthById,
  fallbackLength,
  sleeveLengthsFor,
  sleeveTypeName,
  sleeveTypesFor,
} from "@/lib/data/sleeves";
import { contrastingPlain, fabricById, offeredFabrics, tieStartOn } from "@/lib/data/fabrics";
import { DEFAULT_SKIN_TONE, skinToneById, skinTones } from "@/lib/data/skinTones";
import { regionLabel } from "@/lib/data/fabricRegions";
import { BODY_CANVAS, bodyById, bodyTypes } from "@/lib/mannequin/bodies";
import { productByKind } from "@/lib/products/registry";
import { frameFor, panBy, type Viewport } from "@/lib/mannequin/frame";
import { PRODUCT_CANVAS } from "@/lib/products/registry";
import { zoomWouldShow } from "@/lib/fabrics/zoomHint";
import { focusOf } from "@/lib/garments/closeUp";
import {
  clothOf,
  collarOf,
  collarsFitting,
  cutFrom,
  frontOf,
  isWearing,
  necklineOf,
  regionsOf,
  setCollar,
  setFront,
  setNeckline,
  setSkirt,
  setLeg,
  legOf,
  setButtonRows,
  setButtons,
  buttonRowsOf,
  buttonRowsOffered,
  buttonsOf,
  setBelt,
  beltOf,
  pocketsOf,
  setPockets,
  buttonColorOf,
  setButtonColor,
  bowAtOf,
  bowPlacesOf,
  setBowAt,
  setStripes,
  setTie,
  setTieAt,
  tieAtOf,
  tiePlacesOf,
  tiesOffered,
  stripeEdgesOf,
  stripesOnOf,
  toggleStripeEdge,
  stripesOf,
  tieOf,
  setSleeve,
  skirtOf,
  sleeveOf,
  stack,
  switchBody,
  everyWardrobe,
  takeOff,
  visibleStack,
  wear,
  wornOn,
  yokeOffered,
  yokeUnder,
  onePieceOffered,
  withCloth,
  yokeWorn,
} from "@/lib/garments/outfit";
import { fabricBackground, fabricRepeatCm } from "@/lib/fabrics/artwork";
import { isReal, type FabricFilter } from "@/lib/fabrics/filters";
import { suitsNames } from "@/lib/fabrics/suits";
import { FabricPicker } from "@/components/fabric/FabricPicker";
import { PublishDesign } from "@/components/feedback/Feedback";
import { fabricHasDirection } from "@/lib/fabrics/patterns";
import { GRAIN_PRESETS } from "@/lib/fabrics/grain";
import { exportShareCard, shareCardBlob, type ShareCardOptions, type ShareRow } from "@/lib/share/shareCard";
import { cardList } from "@/lib/share/cardRows";
import { wholeFigure } from "./wholeFigure";
import { designLink, designPayload, readDesign, wearSent } from "@/lib/share/designLink";
import { ProductTemplate, productPanBy } from "./ProductTemplate";
import { MannequinStage, type StageHit, type StageTap } from "./MannequinStage";
import { ARM_UNITS, chooseTarget, partWords, tapTarget, targetKey, type TapOpen, type TapPoint, type TapTarget } from "@/lib/visualizer/tapPart";
import { clickTodo, rowFor } from "@/lib/visualizer/clickPart";
import { StageNote } from "./StageNote";
import { afterShown } from "./afterShown";
import { MobileLayout, type PhoneCategory } from "./MobileLayout";
import { lookIn, looksIn, mainCloth, plainWorn, sidesFor, suitsGarment, swapCloth } from "@/lib/visualizer/lookInFabric";
import { clothsOf, contrastFor, drawPicture, madePicture, OPTION_PICTURE, pictureKey, tintedCloth } from "./lookPictures";
import { DrawnPicture } from "./DrawnPicture";
import { looksFor, type Look } from "@/lib/data/looks";
import { offersWhole, wearWhole, WHOLE_NAMES } from "@/lib/visualizer/fabricParts";
import { pictureKey as optionPictureKey, pictureSrc, type PictureKind } from "@/lib/visualizer/optionPictures";
import { PICTURE_CLOTH, PICTURE_CONTRAST, pictureRecipes } from "@/lib/visualizer/pictureRecipes";
import {
  WHOLE_VIEW,
  movedView,
  partView,
  transformBetween,
  viewForPart,
  type PictureMove,
  type Shown,
  type StageView,
} from "@/lib/visualizer/stageView";
import { PhonePictures, type StageSpec } from "./stagePictures";
import { PHONE_MOST_ZOOM } from "@/lib/visualizer/stagePicture";
import { diagMove } from "@/lib/diag/note";
import { Silhouette, boxAround } from "./Silhouette";
import { useHistory } from "./history";
import {
  BodyButton,
  Chip,
  Choice,
  PanelRow,
  PanelTabs,
  RowHeading,
  RowHint,
  Segmented,
  SkinSwatch,
  type PanelTab,
} from "./PanelControls";
import { garmentArt } from "@/lib/garments/art";
import { ONE_PIECE_SHAPES, cutAs, shapeFitsWaist } from "@/lib/garments/skirts";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils/cn";
import { FEATURES } from "@/lib/features";
import type {
  BeltId,
  PocketsId,
  ButtonColorId,
  BowAtId,
  BodyType,
  ButtonRowsId,
  ButtonsId,
  Design,
  Fabric,
  FabricRegionId,
  FrontId,
  GarmentPartId,
  Outfit,
  ProductKind,
  SkirtChoice,
  SkirtShapeId,
  LegId,
  SleeveChoice,
  StripeEdgeId,
  StripesId,
  TieAtId,
  TieId,
  WaistId,
  WornGarment,
} from "@/types";

/**
 * Room the whole figure keeps from the stage's edges, in pixels. Underneath it
 * there is also the height of the controls laid over the bottom of the stage.
 */
const STAGE_ROOM = 24;

/** The room the whole figure keeps from the phone stage's edges: its controls sit in the corners, beside it. */
const PHONE_ROOM = 10;

/**
 * How far a finger goes before it moves the phone's stage (2026-12-31): the
 * same 10 px within which MobileLayout takes a touch for a tap, so a tap on
 * a close-up moves nothing and draws nothing again. A pinch, its fingers'
 * spread changed by `PINCH_SLOP` or their middle moved as far.
 */
const MOVE_SLOP = 10;
const PINCH_SLOP = 0.02;

/** Half the head's width, in canvas units, with a little room either side. */
const HEAD_HALF = 44;
/** The room kept between the head and a control beside it, in pixels. */
const HEAD_GAP = 4;

/**
 * The room above the figure on the phone: where what sits at the top of
 * the stage (`data-top-row` — «رجوع») reaches over the head, as on the
 * narrowest phones, the figure stands under it instead; anywhere else it
 * keeps its room. Fitted as `homeFrame` fits it, so moved down — and made
 * smaller — only as far as the row needs.
 */
function headClearOf(stage: HTMLElement, crownY: number): number {
  const [, VY, VW, VH] = BODY_CANVAS.viewBox.split(" ").map(Number);
  const W = stage.clientWidth;
  const H = stage.clientHeight;
  const at = stage.getBoundingClientRect();
  const rects = [...stage.querySelectorAll<HTMLElement>("[data-top-row]")].map((el) => el.getBoundingClientRect());
  const row = rects
    .filter((r) => r.width > 0 && r.height > 0)
    .map((r) => ({ left: r.left - at.left, right: r.right - at.left, bottom: r.bottom - at.top }));
  if (!row.length || !W || !H) return PHONE_ROOM;
  const s = Math.min((W - 2 * PHONE_ROOM) / VW, (H - 2 * PHONE_ROOM) / VH);
  const crown = PHONE_ROOM + (H - 2 * PHONE_ROOM) / 2 - (VY + VH / 2 - crownY) * s;
  const head = { left: W / 2 - HEAD_HALF * s, right: W / 2 + HEAD_HALF * s, top: crown };
  const over = row.filter((r) => r.left < head.right + HEAD_GAP && head.left - HEAD_GAP < r.right && head.top < r.bottom + HEAD_GAP);
  if (!over.length) return PHONE_ROOM;
  // the crown just under the row — fitted to the height, the crown is at top + (crownY − VY)·(H − top − PHONE_ROOM)/VH
  const need = Math.max(...over.map((r) => r.bottom)) + HEAD_GAP;
  const room = crownY - VY;
  return Math.max(PHONE_ROOM, Math.ceil((need - (room * (H - PHONE_ROOM)) / VH) / (1 - room / VH)));
}

/** Where desktop's layout begins. Under it, the phone's. */
const DESKTOP = "(min-width: 1024px)";

/* the three ways a pattern is laid on the body — see `GRAIN_PRESETS` */
const GRAIN_LABELS: Record<
  number,
  "viz.grainStraight" | "viz.grainBias" | "viz.grainCross"
> = {
  0: "viz.grainStraight",
  45: "viz.grainBias",
  90: "viz.grainCross",
};

/** The two things the visualizer can dress: a body, or a room. */
type Subject = "wardrobe" | "home";

/** Which region of which garment the fabric picker is currently cutting. */
interface Cutting {
  garmentId: string;
  region: FabricRegionId;
}

const newOutfit = (fabric: Fabric, body: BodyType = "female"): Outfit => ({
  bodyType: body,
  skinTone: DEFAULT_SKIN_TONE,
  worn: [cutFrom(defaultGarment(body), fabric.id)],
  direction: 0,
});

const startCutting = (body: BodyType): Cutting => ({
  garmentId: defaultGarment(body).id,
  region: defaultGarment(body).fabricRegions[0],
});

const newDesign = (productId: ProductKind, fabric: Fabric): Design => ({
  productId,
  parts: Object.fromEntries(
    productByKind(productId).parts.map((p) => [p.id, fabric.id])
  ),
  stitch: {},
  direction: 0,
});

/** The site, written on the share card. */
const SITE = "mishmishah.com";

/** Desktop's «اضغط على أي جزء لتغييره», said once on this computer. */
const CLICK_SEEN = "mishmishah:d-click-seen";

/** The size the figure is drawn at for the share card, in CSS pixels: about the size it takes there. */
const CARD_FIGURE = { width: 480, height: 970 };

/** The closest the close-up goes: the zoom slider's top. */
const MOST_ZOOM = 8;

/** Where the screen's points lie on the phone's hidden drawing, for a task's asks, and how much bigger the view shows it. */
type Asking = { x: (x: number) => number; y: (y: number) => number; k: number; shown: boolean };

const noPictures = () => () => {};
const noShown = (): StageSpec | null => null;

export function FabricVisualizer() {
  const { isOpen, fabric, close, setFabric, sent } = useVisualizer();
  const { t, pick, locale, dir } = useI18n();
  const { theme } = useTheme();

  const [subject, setSubject] = useState<Subject>("wardrobe");
  /*
    The outfit and the home design, with undo and redo: every choice is one
    step back — see `history.ts`. Zoom, panning and which part is being cut
    are where you are looking, not what you designed, so they are not steps.
  */
  const {
    state: designed,
    set: setDesigned,
    rebase,
    undo,
    redo,
    canUndo,
    canRedo,
    group: stepGroup,
    inGroup,
  } = useHistory<{ outfit: Outfit; design: Design }>(() => ({
    outfit: newOutfit(fabric),
    design: newDesign("sofa", fabric),
  }));
  const { outfit, design } = designed;
  const setOutfit = useCallback(
    (next: Outfit | ((o: Outfit) => Outfit)) =>
      setDesigned((s) => {
        const o = typeof next === "function" ? next(s.outfit) : next;
        return o === s.outfit ? s : { ...s, outfit: o };
      }),
    [setDesigned]
  );
  const setDesign = useCallback(
    (next: Design | ((d: Design) => Design)) =>
      setDesigned((s) => {
        const d = typeof next === "function" ? next(s.design) : next;
        return d === s.design ? s : { ...s, design: d };
      }),
    [setDesigned]
  );
  /* the panel's group, and the row open in each — one at a time */
  const [tab, setTab] = useState<PanelTab>("cut");
  const [openRow, setOpenRow] = useState<Partial<Record<PanelTab, string>>>({});
  /* the fabrics group keeps the part being cut open, until it is closed */
  const [fabricsOpen, setFabricsOpen] = useState(true);
  /* the swatches' filters, held from one part to the next */
  const [fabricFilter, setFabricFilter] = useState<FabricFilter>({});
  const [cutting, setCutting] = useState<Cutting>(() =>
    startCutting("female")
  );
  const [activePart, setActivePart] = useState<GarmentPartId>("main");
  /** What was being cut on each body when it left the stage. */
  const lastCut = useRef<Partial<Record<BodyType, Cutting>>>({});
  /** Close-up magnification — how fine weaves become visible. */
  const [zoom, setZoom] = useState(1);
  /**
   * How far the viewer has dragged the close-up, in canvas units.
   *
   * Zoom on its own only ever showed whatever the app had decided to point at,
   * so there was no way to go and look at something else. Dragging is the whole
   * of the answer: aim it automatically, then let it be moved.
   */
  const [pan, setPan] = useState<[number, number]>([0, 0]);
  const drag = useRef<{ x: number; y: number } | null>(null);

  /*
    Under 1024 px the visualizer is laid out for a phone (`MobileLayout`,
    the outfit's alone — the home designs, behind their flag, are desktop's);
    at 1024 and over, desktop's layout below, untouched. The design is the same state either
    way; only where you are looking is each layout's own.
  */
  const isDesktop = useIsDesktop();
  /* the phone's layout is the outfit's: the home designs, behind their flag, are desktop's alone */
  useEffect(() => {
    if (!isDesktop && subject !== "wardrobe") setSubject("wardrobe");
  }, [isDesktop, subject]);
  /** The phone's stage: the whole figure, or a close-up — following the category, or where the viewer put it. */
  const [view, setView] = useState<StageView>(WHOLE_VIEW);
  /** The box the phone's stage's pictures lie in — what the GPU moves and scales to the view — and where they go in it. */
  const moverRef = useRef<HTMLDivElement | null>(null);
  const pictureHost = useRef<HTMLDivElement | null>(null);
  /** A pinch or a drag under way: the stage follows the fingers, nothing else moves it. */
  const gestureOn = useRef(false);
  /** A sheet open on the phone (MobileLayout's `onSheet`): the stage smaller, the figure's pictures still the ones drawn for the stage without it. */
  const [sheetOpen, setSheetOpen] = useState(false);
  /** The phone panel's category open in each group. */
  const [phoneCat, setPhoneCat] = useState<Partial<Record<PanelTab, string>>>({});
  /** The part the phone's fabrics cut, by garment: «whole» — the whole garment — or one of its regions. */
  const [fabricPart, setFabricPart] = useState<Record<string, string>>({});

  /*
    The stage, and the controls laid over the bottom of it, measured. The
    mannequin is drawn into the whole stage rather than a box its own shape, so
    a close-up runs to the stage's edges instead of being cut off square in the
    middle of it — see `mannequin/frame.ts`. Zoomed out, the figure stands in
    what is left above the controls.
  */
  const [stageEl, setStageEl] = useState<HTMLDivElement | null>(null);
  const [dockEl, setDockEl] = useState<HTMLDivElement | null>(null);
  const stageSize = useElementSize(stageEl);
  const dockSize = useElementSize(dockEl);
  // in whole pixels: a stage grown or shrunk by a fraction alone keeps its frame, and the figure drawn in it
  const [stageW, stageH, dockH] = [stageSize?.width, stageSize?.height, dockSize?.height];
  /* the room above the figure in the phone's editor — see `headClearOf` */
  const [editorTop, setEditorTop] = useState(PHONE_ROOM);
  const viewport = useMemo<Viewport | null>(
    () =>
      stageW && stageH
        ? isDesktop
          ? {
              width: stageW,
              height: stageH,
              inset: [
                STAGE_ROOM,
                STAGE_ROOM,
                (dockH ?? 0) + STAGE_ROOM / 3,
                STAGE_ROOM,
              ],
            }
          : // the phone's controls float in the stage's corners, clear of the figure in its middle
            { width: stageW, height: stageH, inset: [editorTop, PHONE_ROOM, PHONE_ROOM, PHONE_ROOM] }
        : null,
    [stageW, stageH, dockH, isDesktop, editorTop]
  );
  /* the editor's top row, measured: the head stays clear of it — measured again whenever its words change size */
  useLayoutEffect(() => {
    if (!stageEl || isDesktop || subject !== "wardrobe" || !stageW || !stageH) {
      setEditorTop(PHONE_ROOM);
      return;
    }
    const crownY = bodyById(outfit.bodyType).anchors.crownY;
    const measure = () => setEditorTop(headClearOf(stageEl, crownY));
    measure();
    const ro = new ResizeObserver(measure);
    stageEl.querySelectorAll("[data-top-row]").forEach((el) => ro.observe(el));
    return () => ro.disconnect();
  }, [stageEl, isDesktop, subject, stageW, stageH, outfit.bodyType]);
  /* the phone stage to the fraction of a pixel: the box the figure is drawn in is sized to it, as the stage itself was */
  const stageBox = stageSize?.exact ?? null;
  /*
    The stage the phone's figure pictures are drawn for: the stage with no
    sheet open (round 4). With one open the stage is smaller, and the same
    pictures are moved and scaled into it by the GPU — drawn again for it,
    they were dropped and begun again each time a sheet opened or closed,
    the sharp one with them. The stage as it was with no sheet open, while
    it is as wide (the phone not turned since) — kept, too, the moment a
    sheet closes, until the stage is measured again (`sheetBox`: the stage
    as laid out with the sheet, still the one measured then).
  */
  const stageNow = useMemo(() => (stageBox && viewport ? { box: stageBox, viewport } : null), [stageBox, viewport]);
  const restStage = useRef<{ box: { width: number; height: number }; viewport: Viewport } | null>(null);
  const sheetBox = useRef<{ width: number; height: number } | null>(null);
  useLayoutEffect(() => {
    if (!stageNow) return;
    if (sheetOpen) sheetBox.current = stageNow.box;
    else if (stageNow.box !== sheetBox.current) restStage.current = stageNow;
  }, [sheetOpen, stageNow]);
  const rest = restStage.current;
  const figureStage = rest && stageNow && Math.abs(rest.box.width - stageNow.box.width) < 0.5 && (sheetOpen || stageNow.box === sheetBox.current) ? rest : stageNow;
  const [exporting, setExporting] = useState(false);

  const stageRef = useRef<SVGSVGElement>(null);
  const product = productByKind(design.productId);
  // Everything the picker, the stage and the share card work from is filtered
  // to the active body first, so a garment cut for the other one can never
  // reach any of them.
  /* as it is sewn, as the stage draws it: no dress above the bust under a jacket — see `yokeWorn` */
  const worn = useMemo(
    () => stack(yokeWorn(wornOn(outfit.worn, outfit.bodyType))),
    [outfit.worn, outfit.bodyType]
  );
  const wardrobe = useMemo(
    () => garmentsFor(outfit.bodyType),
    [outfit.bodyType]
  );
  /*
    The ready-made look the mannequin is wearing, as drawn — its card ticked.
    Compared as their links write them, so a look that arrived in a link is
    ticked too.
  */
  const lookNow = useMemo(() => {
    const now = designPayload(outfit, fabric.id);
    return looksFor(outfit.bodyType).find((l) => designPayload({ ...outfit, worn: l.worn() }, fabric.id) === now)?.id;
  }, [outfit, fabric.id]);

  /**
   * The garment the fabric picker is cutting — only ever one that is actually
   * on the body, so taking a garment off cannot leave the picker editing it.
   */
  const cuttingEntry = worn.find((e) => e.garment.id === cutting.garmentId);
  const cuttingGarment = cuttingEntry?.garment;

  // Auto-replacement can remove the garment being edited — and so can taking
  // off a collar, which removes a region rather than a garment. Follow both.
  useEffect(() => {
    if (worn.length === 0) return;
    const still = worn.find((e) => e.garment.id === cutting.garmentId);
    if (still && regionsOf(still.garment, still.worn).includes(cutting.region)) {
      return;
    }
    const next = still ?? worn[worn.length - 1];
    setCutting({
      garmentId: next.garment.id,
      region: regionsOf(next.garment, next.worn)[0],
    });
  }, [worn, cutting]);

  // Opening from a fabric card dresses everything in that fabric; once inside,
  // picking a fabric only re-cuts the region being edited. A fresh start: the
  // last visit's steps are not this one's to undo.
  const wasOpen = useRef(false);
  useEffect(() => {
    if (isOpen && !wasOpen.current) {
      if (!isDesktop) {
        /* a phone opens on the plain look — her dress, his thobe — cut whole from the fabric, so it fills the figure */
        const body = sidesFor(fabric)[0];
        const lw = plainWorn(body, fabric);
        rebase((s) => ({
          outfit: { ...s.outfit, bodyType: body, worn: lw, away: {}, direction: 0 },
          design: { ...s.design, ...newDesign(s.design.productId, fabric) },
        }));
        const g = garmentById(lw[lw.length - 1].garmentId)!;
        setCutting({ garmentId: g.id, region: g.fabricRegions[0] });
        setFabricPart({});
      } else
      rebase((s) => ({
        // Both mannequins, the one put away as well as the one on the stage.
        outfit: everyWardrobe(s.outfit, (worn) =>
          worn.map((w) => {
            const garment = garmentById(w.garmentId);
            return garment ? cutFrom(garment, fabric.id, w.stitch) : w;
          })
        ),
        design: { ...s.design, ...newDesign(s.design.productId, fabric) },
      }));
      // the phone opens on the whole figure, at each group's first category
      setView(WHOLE_VIEW);
      setPhoneCat({});
    }
    wasOpen.current = isOpen;
    // the layout it opened in decides how; a phone turned past 1024 px later changes nothing here
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, fabric, rebase]);

  /*
    A note on the stage: a sent design opened, or a picture ready to share.
    It goes once it has been read — after a while, when the design it is
    about changes, or with the visualizer.
  */
  const [notice, setNotice] = useState<{ kind: "opened" | "skipped" | "unread"; worn?: string } | null>(null);
  useEffect(() => {
    if (notice?.worn !== undefined && JSON.stringify(outfit.worn) !== notice.worn) setNotice(null);
  }, [outfit.worn, notice]);
  useEffect(() => {
    if (!isOpen) setNotice(null);
  }, [isOpen]);
  const noticeText = notice
    ? notice.kind === "skipped"
      ? `${t("share.opened")} ${t("share.skipped")}`
      : t(notice.kind === "opened" ? "share.opened" : "share.unread")
    : null;

  /*
    A design sent as a link, put on once the visualizer is open — after the
    fresh start above, so it is one step that undo takes back, to the design
    that was there. As a look does, it shows the whole figure and the fabrics
    start at the whole of each garment. The note says so, and says when part
    of the link was left out; a link with nothing in it that can be read
    leaves the design as it was, and says that.
  */
  const sentDone = useRef(0);
  useEffect(() => {
    if (!isOpen || !sent || sentDone.current === sent.at) return;
    sentDone.current = sent.at;
    const { design, skipped } = readDesign(sent.payload, fabric.id);
    if (!design) {
      setNotice({ kind: "unread" });
      return;
    }
    setOutfit((o) => wearSent(o, design, fabric.id));
    setSubject("wardrobe");
    const first = garmentById(design.worn[0].garmentId)!;
    setCutting({ garmentId: first.id, region: first.fabricRegions[0] });
    setFabricPart({});
    setView(WHOLE_VIEW);
    setNotice({ kind: skipped > 0 ? "skipped" : "opened", worn: JSON.stringify(design.worn) });
    /* a ready-made look, sent as it is: the phone shows the looks, its card ticked and in view — see `CategoryBody` */
    const asSent = (worn: Outfit["worn"]) => designPayload({ bodyType: design.body, skinTone: DEFAULT_SKIN_TONE, worn, direction: design.direction }, fabric.id);
    if (looksFor(design.body).some((l) => asSent(l.worn()) === asSent(design.worn))) {
      setTab("cut");
      setPhoneCat((c) => ({ ...c, cut: "looks" }));
    }
  }, [isOpen, sent, fabric, setOutfit]);

  // Close on Escape, undo and redo on their keys, and lock body scroll while open.
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") return close();
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      /* by the key's place, not its letter, so they work on an Arabic keyboard too */
      if (e.code === "KeyZ" && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if (e.code === "KeyY" || (e.code === "KeyZ" && e.shiftKey)) {
        e.preventDefault();
        redo();
      }
    };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [isOpen, close, undo, redo]);

  /** Every worn garment's regions, resolved to fabrics. */
  const outfitFabrics = useMemo(() => {
    const out: Record<string, Partial<Record<FabricRegionId, Fabric>>> = {};
    for (const { garment, worn: w } of worn) {
      const regions: Partial<Record<FabricRegionId, Fabric>> = {};
      for (const region of regionsOf(garment, w)) {
        /* a part with no cloth of its own yet arrives in its garment's — see `clothOf` */
        regions[region] = fabricById(clothOf(w, region) ?? "") ?? fabric;
      }
      out[garment.id] = regions;
    }
    return out;
  }, [worn, fabric]);

  /*
    The figure draws the design a moment behind the panel: a tap paints the
    card it pressed first, then the figure — drawing it can take a while on a
    phone, and nothing should wait on it.
  */
  const stageOutfit = useDeferredValue(outfit);
  const stageFabrics = useDeferredValue(outfitFabrics);

  const partFabrics = useMemo(() => {
    const out: Partial<Record<GarmentPartId, Fabric>> = {};
    for (const part of product.parts) {
      out[part.id] = fabricById(design.parts[part.id] ?? "") ?? fabric;
    }
    return out;
  }, [product, design.parts, fabric]);

  const activeFabric =
    (subject === "wardrobe"
      ? outfitFabrics[cutting.garmentId]?.[cutting.region]
      : partFabrics[activePart]) ?? fabric;

  /**
   * Change the mannequin.
   *
   * Each body keeps its own wardrobe — see `switchBody`. The one leaving is put
   * away exactly as it is and the one arriving comes back exactly as it was
   * left, down to the part that was being cut. Only a body never shown before
   * is dressed from this one.
   */
  const setBody = (id: BodyType) => {
    if (outfit.bodyType === id) return;
    const next = switchBody(outfit, id, fabric.id);
    setOutfit(next);

    // Point the fabric picker at something on the new body in the same commit,
    // or the region row renders empty until the effect below catches up.
    lastCut.current[outfit.bodyType] = cutting;
    const kept = lastCut.current[id];
    const first = next.worn[0] && garmentById(next.worn[0].garmentId);
    setCutting(
      kept && next.worn.some((w) => w.garmentId === kept.garmentId)
        ? kept
        : first
          ? { garmentId: first.id, region: first.fabricRegions[0] }
          : startCutting(id)
    );
  };

  /**
   * Sew a collar onto the garment being cut, or take it off.
   *
   * Only ever one the garment can actually take: the list comes from
   * `collarsForGarment`, and `collarOf` refuses anything else on the way to the
   * renderer even if it were set some other way.
   */
  const chooseCollar = (collarId: string | undefined) => {
    if (!cuttingGarment) return;
    setOutfit((o) => ({
      ...o,
      worn: setCollar(o.worn, cuttingGarment.id, collarId),
    }));
    // Cutting the collar is what you almost always want next.
    setCutting({
      garmentId: cuttingGarment.id,
      region: collarId ? "collar" : cuttingGarment.fabricRegions[0],
    });
  };

  /**
   * Recut the garment being edited.
   *
   * `setNeckline` takes off a collar the new cut cannot carry, and sews on the
   * one a cut is not itself without — the Collared cut arrives wearing a shirt
   * collar, which then stays swappable like any other.
   */
  /**
   * Stripe the garment being cut — along its sailor collar, or its boat
   * neckline — or take its stripes off. They arrive in the plain cloth that
   * stands out most against the cloth they lie on — see `contrastingPlain` —
   * and the picker moves to them, since their cloth is what you almost always
   * want next.
   */
  const chooseStripes = (stripes: StripesId) => {
    if (!cuttingGarment || !cuttingEntry) return;
    const w = cuttingEntry.worn;
    const under = fabricById(w.fabrics.collar ?? w.fabrics[cuttingGarment.fabricRegions[0]] ?? "") ?? fabric;
    setOutfit((o) => ({
      ...o,
      worn: setStripes(o.worn, cuttingGarment.id, stripes, contrastingPlain(under).id),
    }));
    if (stripes === "none") {
      if (cutting.region === "trim") setCutting({ garmentId: cuttingGarment.id, region: cuttingGarment.fabricRegions[0] });
    } else setCutting({ garmentId: cuttingGarment.id, region: "trim" });
  };

  /** Sew the stripes along an edge, or take them off it — the same cloth and count on every edge. */
  const toggleStripes = (edge: StripeEdgeId) => {
    if (!cuttingGarment) return;
    setOutfit((o) => ({ ...o, worn: toggleStripeEdge(o.worn, cuttingGarment.id, edge) }));
  };

  /**
   * Tie the garment being cut, or untie it. A new necktie or bow tie arrives
   * in plain black on a light shirt and plain white on a dark one, so it
   * always shows — see `tieStartOn`; any other tie in the stripes' cloth when
   * it wears stripes, otherwise in the cloth of what it is knotted on — see
   * `setTie` — and the picker moves to it, to cut it from another if wanted.
   */
  const chooseTie = (tie: TieId) => {
    if (!cuttingGarment || !cuttingEntry) return;
    const w = cuttingEntry.worn;
    const shirt = fabricById(w.fabrics.collar ?? w.fabrics[cuttingGarment.fabricRegions[0]] ?? "") ?? fabric;
    setOutfit((o) => ({ ...o, worn: setTie(o.worn, cuttingGarment.id, tie, tieStartOn(shirt).id) }));
    if (tie === "none") {
      if (cutting.region === "tie") setCutting({ garmentId: cuttingGarment.id, region: collarOf(cuttingEntry.worn) ? "collar" : cuttingGarment.fabricRegions[0] });
    } else setCutting({ garmentId: cuttingGarment.id, region: "tie" });
  };

  /** Knot the tie somewhere else — at the neck, or at the belt's front or side. */
  const chooseTieAt = (at: TieAtId) => {
    if (!cuttingGarment) return;
    setOutfit((o) => ({ ...o, worn: setTieAt(o.worn, cuttingGarment.id, at) }));
  };

  const chooseNeckline = (necklineId: string) => {
    if (!cuttingGarment) return;
    setOutfit((o) => ({
      ...o,
      worn: setNeckline(o.worn, cuttingGarment.id, necklineId),
    }));
  };

  /**
   * Recut the garment's sleeves: a new type, a new length, a new cuff.
   *
   * A type keeps the length already worn when it comes in it; otherwise it
   * takes its own first — a bishop has no short length to keep. The cuff is
   * carried along as chosen, so a sleeve taken short and back to long comes
   * back with the cuff it had; `sleeveOf` drops it wherever none is offered.
   */
  const chooseSleeve = (next: Partial<SleeveChoice>) => {
    if (!cuttingGarment || !cuttingEntry) return;
    const current = sleeveOf(cuttingEntry.worn);
    if (!current) return;
    const type = next.type ?? current.type;
    const lengths = sleeveLengthsFor(type, necklineOf(cuttingEntry.worn), cuttingGarment);
    const length =
      next.length && lengths.includes(next.length)
        ? next.length
        : lengths.includes(current.length)
          ? current.length
          : fallbackLength(type, lengths);
    const cuff = next.cuff ?? cuttingEntry.worn.sleeve?.cuff;
    setOutfit((o) => ({
      ...o,
      worn: setSleeve(o.worn, cuttingGarment.id, { type, length, ...(cuff ? { cuff } : {}) }),
    }));
    // A wide band in the dress's own cloth barely shows, so its cloth is what
    // you almost always want next: the picker moves to it, as for the stripes
    // and the tie.
    if (next.cuff === "band" && cuttingGarment.partCloths?.includes("cuff"))
      setCutting({ garmentId: cuttingGarment.id, region: "cuff" });
  };

  /** Recut the skirt of the garment being cut — resolved when read, see `skirtOf`. */
  const chooseSkirt = (next: Partial<SkirtChoice>) => {
    if (!cuttingGarment || !cuttingEntry) return;
    const current = skirtOf(cuttingEntry.worn);
    if (!current) return;
    /*
      a seam above the bust, or none, asked for and not sewn — under a V
      neck or a jacket, see `skirtOf` and `yokeWorn` — stays asked for
      through a new length or shape, to come back with a neck or sleeve that
      takes it
    */
    setOutfit((o) => {
      const asked = o.worn.find((w) => w.garmentId === cuttingGarment.id)?.skirt?.waist;
      return { ...o, worn: setSkirt(o.worn, cuttingGarment.id, { ...current, ...(asked === "yoke" || asked === "none" ? { waist: asked } : {}), ...next }) };
    });
  };

  /** Recut the legs of the trousers being cut — resolved when read, see `legOf`. */
  const chooseLeg = (leg: LegId) => {
    if (!cuttingGarment) return;
    setOutfit((o) => ({ ...o, worn: setLeg(o.worn, cuttingGarment.id, leg) }));
  };

  /** Button the dress being cut down its front so far — resolved when read, see `buttonsOf`. */
  const chooseButtons = (buttons: ButtonsId) => {
    if (!cuttingGarment) return;
    setOutfit((o) => ({ ...o, worn: setButtons(o.worn, cuttingGarment.id, buttons) }));
  };

  /** Button the dress being cut in one row or two — resolved when read, see `buttonRowsOf`. */
  const chooseButtonRows = (rows: ButtonRowsId) => {
    if (!cuttingGarment) return;
    setOutfit((o) => ({ ...o, worn: setButtonRows(o.worn, cuttingGarment.id, rows) }));
  };

  /** Belt the dress being cut — resolved when read, see `beltOf`. */
  const chooseBelt = (belt: BeltId) => {
    if (!cuttingGarment) return;
    setOutfit((o) => ({ ...o, worn: setBelt(o.worn, cuttingGarment.id, belt) }));
  };

  /** Give the dress being cut pockets, or take them off — resolved when read, see `pocketsOf`. */
  const choosePockets = (pockets: PocketsId) => {
    if (!cuttingGarment) return;
    setOutfit((o) => ({ ...o, worn: setPockets(o.worn, cuttingGarment.id, pockets) }));
  };

  /** Colour the buttons of the dress being cut, every one of them — resolved when read, see `buttonColorOf`. */
  const chooseButtonColor = (color: ButtonColorId) => {
    if (!cuttingGarment) return;
    setOutfit((o) => ({ ...o, worn: setButtonColor(o.worn, cuttingGarment.id, color) }));
  };

  /** Tie the sash of the dress being cut somewhere else — at the front, or at her side. */
  const chooseBowAt = (at: BowAtId) => {
    if (!cuttingGarment) return;
    setOutfit((o) => ({ ...o, worn: setBowAt(o.worn, cuttingGarment.id, at) }));
  };

  /** Wear the garment being cut open or closed at the front — resolved when read, see `frontOf`. */
  const chooseFront = (front: FrontId) => {
    if (!cuttingGarment) return;
    setOutfit((o) => ({ ...o, worn: setFront(o.worn, cuttingGarment.id, front) }));
  };

  /** Put a garment on or take it off. Layer and compatibility rules apply. */
  const toggleGarment = (id: string) => {
    const garment = garmentById(id);
    // Never wear something cut for the other mannequin, whatever asked.
    if (!garment || garment.gender !== outfit.bodyType) return;
    const takingOff = isWearing(outfit.worn, id);
    setOutfit((o) => ({
      ...o,
      worn: takingOff
        ? takeOff(o.worn, id)
        : wear(o.worn, cutFrom(garment, fabric.id)),
    }));
    // Putting something on is also choosing what to cut next.
    if (!takingOff) {
      setCutting({ garmentId: id, region: garment.fabricRegions[0] });
    }
  };

  /**
   * Put on a ready-made look: the whole design, in its own cloths, as one
   * step undo takes back. The skin tone stays, and the other mannequin keeps
   * what it wore; the stage shows the whole figure, and the fabrics start at
   * the whole of each garment.
   */
  const wearLook = (look: Look) => {
    const lookWorn = look.worn();
    setOutfit((o) => ({ ...o, worn: lookWorn, direction: 0 }));
    const first = garmentById(lookWorn[0].garmentId)!;
    setCutting({ garmentId: first.id, region: first.fabricRegions[0] });
    setFabricPart({});
    setView(WHOLE_VIEW);
  };

  const cutRegion = (f: Fabric) => {
    if (subject === "wardrobe") {
      setOutfit((o) => ({
        ...o,
        worn: o.worn.map((w) =>
          w.garmentId === cutting.garmentId
            ? withCloth(w, cutting.region, f.id)
            : w
        ),
      }));
    } else {
      setDesign((d) => ({
        ...d,
        parts: { ...d.parts, [activePart]: f.id },
      }));
    }
    setFabric(f);
  };

  const direction = subject === "wardrobe" ? outfit.direction : design.direction;
  const setDirection = (value: number) => {
    if (subject === "wardrobe") setOutfit((o) => ({ ...o, direction: value }));
    else setDesign((d) => ({ ...d, direction: value }));
  };

  const reset = () => {
    setZoom(1);
    setView(WHOLE_VIEW);
    setFabricPart({});
    if (subject === "wardrobe") {
      // Re-dress the mannequin that is actually on the stage. Resetting used
      // to reach for the female default whichever body was showing.
      // Only the mannequin on the stage; the one put away keeps its outfit.
      setOutfit((o) => ({
        ...newOutfit(fabric, o.bodyType),
        skinTone: o.skinTone,
        ...(o.away ? { away: o.away } : {}),
      }));
      setCutting(startCutting(outfit.bodyType));
    } else {
      setDesign((d) => newDesign(d.productId, fabric));
    }
  };

  /**
   * What a close-up centres on — the region being edited.
   *
   * See `garments/closeUp.ts`: a collar's focus lives on the collar's own art,
   * not on the garment's, and looking in the wrong place is what made zooming
   * always land on the middle of the body.
   */
  const focus =
    cuttingGarment && cuttingEntry
      ? focusOf(cuttingGarment, cuttingEntry.worn, cutting.region)
      : undefined;

  /*
    Dragging the stage moves the close-up. Only when zoomed in — at 1× the
    frame is already the whole canvas and there is nowhere to go — and the pan
    resets whenever the thing being looked at changes, so picking a collar
    always lands on the collar rather than wherever the last drag left off.
  */
  const pannable = zoom > 1;

  useEffect(() => {
    setPan([0, 0]);
  }, [cutting.region, cutting.garmentId, outfit.bodyType, subject, design.productId, activePart]);

  /*
    The drawing on the stage, measured — how many screen pixels a unit of it
    takes, and so how big a print comes out on it. Measured again whenever
    the stage swaps its drawing, since each subject draws its own.
  */
  const [measuredPx, setStagePx] = useState(0);
  useEffect(() => {
    const el = stageRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([entry]) => setStagePx(entry.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, [subject, isOpen, isDesktop]);

  /*
    Whether zooming in would show something not showing now — see
    `zoomWouldShow`: a print too small to read where it is, or a surface's
    detail (a denim's streaks, a knit's columns, a wool's flecks) the closest
    view draws. Every print and surface is drawn at its true size whatever
    the zoom, softened where it is only a few pixels across (see
    `printScale.ts`), so when one in view is, and the closest zoom would bring
    it out, say so. Never over a plain cloth with nothing more to show, and
    never where even 8× would not show it — a knit's columns on a phone.
  */
  const smallPrint = useMemo(() => {
    // the phone's stage: its width on screen, as its pictures are drawn for it
    const stagePx = !isDesktop && stageBox ? stageBox.width : measuredPx;
    if (stagePx <= 0) return false;
    // what the stage showing frames: desktop's zoom, focus and drag, or the phone's view
    const [z, at, moved]: [number, readonly [number, number] | undefined, readonly [number, number]] = isDesktop
      ? [zoom, focus, pan]
      : [view.zoom, view.centre ?? undefined, [0, 0]];
    const [cmPerUnit, pxPerUnit, mostPxPerUnit, inView] =
      subject === "wardrobe"
        ? [
            BODY_CANVAS.cmPerUnit,
            stagePx / frameFor(z, at, moved, viewport).w,
            // the phone's closest is its own (`PHONE_MOST_ZOOM`)
            stagePx / frameFor(isDesktop ? MOST_ZOOM : PHONE_MOST_ZOOM, at, moved, viewport).w,
            Object.values(outfitFabrics).flatMap((regions) => Object.values(regions)),
          ]
        : [
            product.cmPerUnit,
            stagePx / (PRODUCT_CANVAS[0] / Math.max(1, zoom)),
            stagePx / (PRODUCT_CANVAS[0] / MOST_ZOOM),
            Object.values(partFabrics),
          ];
    return inView.some((f) => f !== undefined && zoomWouldShow(f, pxPerUnit / cmPerUnit, mostPxPerUnit / cmPerUnit));
  }, [measuredPx, stageBox, subject, zoom, focus, pan, viewport, outfitFabrics, product, partFabrics, isDesktop, view]);

  const onDragStart = (e: React.PointerEvent) => {
    if (!pannable) return;
    drag.current = { x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onDragMove = (e: React.PointerEvent) => {
    const from = drag.current;
    if (!from) return;
    const width = e.currentTarget.getBoundingClientRect().width;
    const [dx, dy] = [e.clientX - from.x, e.clientY - from.y];
    setPan((p) =>
      subject === "wardrobe"
        ? panBy(p, dx, dy, zoom, width, viewport)
        : productPanBy(p, dx, dy, zoom, width, design.productId, activePart)
    );
    drag.current = { x: e.clientX, y: e.clientY };
  };

  const onDragEnd = () => {
    drag.current = null;
  };

  /*
    The phone's stage shows pictures of the figure, never the drawing itself
    (2027-01-01, the user's XR): a soft picture of the whole figure at the
    screen's own pixels, checked before it shows, and zoomed in, a sharp one,
    drawn in quiet moments — see `stagePictures.ts`. The view is the GPU
    moving and scaling the picture there, at once; a drag or a pinch moves
    it under the fingers, nothing drawn. The drawing is kept hidden, at the
    whole figure, only to answer taps.
  */
  const [pics, setPics] = useState<PhonePictures | null>(null);
  useEffect(() => {
    if (!isOpen || isDesktop) return;
    const p = new PhonePictures();
    setPics(p);
    return () => {
      p.dispose();
      setPics(null);
    };
  }, [isOpen, isDesktop]);
  useLayoutEffect(() => {
    pics?.attach(pictureHost.current, moverRef.current);
  });
  /*
    The figure to show: the design as it is now, in the theme's ink, on the
    stage as laid out. Not the stage's own deferred design: the pictures are
    drawn from a copy of their own, in quiet moments after the tapped option
    has painted, and the hidden drawing, only for taps, catches up behind —
    waited for, the picture came about 1.3 s later after an undo.
  */
  useLayoutEffect(() => {
    const svg = stageRef.current;
    if (!pics || !svg || !figureStage || subject !== "wardrobe") return;
    pics.wantFigure({ outfit, fabrics: outfitFabrics, ink: getComputedStyle(svg).color, viewport: figureStage.viewport, box: figureStage.box, px: Math.min(2, window.devicePixelRatio || 1) });
  }, [pics, outfit, outfitFabrics, theme, figureStage, subject]);
  /* the view, at once — unless fingers are moving the picture, which they leave where they lift */
  useLayoutEffect(() => {
    if (!pics || !viewport || gestureOn.current) return;
    pics.rest(view, viewport);
  }, [pics, view, viewport]);
  /* no closer than the phone goes: a view from the desktop's stage, which goes to 8×, brought back to 3× */
  useEffect(() => {
    if (!isDesktop && view.zoom > PHONE_MOST_ZOOM) setView((v) => (v.zoom > PHONE_MOST_ZOOM ? { ...v, zoom: PHONE_MOST_ZOOM } : v));
  }, [isDesktop, view.zoom]);
  const shownSpec = useSyncExternalStore(pics ? pics.subscribe : noPictures, pics ? pics.shown : noShown, noShown);

  /*
    The phone's stage, moved by hand: one finger drags a close-up, two pinch.
    Either is the GPU moving and scaling the picture on screen — it follows
    the fingers with nothing drawn — and where they lift is the view. Either
    is the viewer's own view, which the categories then leave alone
    (`stageView.ts`).
  */
  const fingers = useRef(new Map<number, [number, number]>());
  /* `moving`: past `MOVE_SLOP` — a touch that never got there was a tap, and moves nothing (2026-12-31) */
  const pinch = useRef<{ d0: number; m0: [number, number]; m1: [number, number]; k: number; moving: boolean } | null>(null);
  const slide = useRef<{ start: [number, number]; at: [number, number]; moving: boolean } | null>(null);
  /** The view a gesture started from. */
  const gestureFrom = useRef<Shown | null>(null);
  /** For the diagnostic mode: when the finger touched, when the page saw it, and whether its first move was told. */
  const touchAt = useRef<{ stamp: number; seen: number; told: boolean } | null>(null);
  const stagePoint = (e: React.PointerEvent<HTMLElement>): [number, number] => {
    const r = e.currentTarget.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  /* the controls floating on the stage take their own taps */
  const onControl = (e: React.PointerEvent) => !!(e.target as Element).closest?.("button, a, input, [role=group], [role=menu]");
  /** The picture moved by `t` from where it is for `from` — the frame it first moves in told to the diagnostic mode. */
  const pictureTo = (from: Shown, t: PictureMove) => {
    pics?.move(from, t);
    const a = touchAt.current;
    if (a && !a.told) {
      a.told = true;
      requestAnimationFrame((now) => diagMove({ touch: Math.round(now - a.stamp), seen: Math.round(a.seen - a.stamp) }));
    }
  };
  /* where the gesture leaves the view */
  const gestureEnd = () => {
    const from = gestureFrom.current;
    const pz = pinch.current;
    const sl = slide.current;
    gestureOn.current = false;
    gestureFrom.current = null;
    pinch.current = null;
    slide.current = null;
    if (!from) return;
    const next = pz
      ? pz.moving && (pz.k !== 1 || pz.m1[0] !== pz.m0[0] || pz.m1[1] !== pz.m0[1])
        ? movedView(from.view, from.viewport, pz.m0, pz.m1, pz.k, PHONE_MOST_ZOOM)
        : null
      : sl && sl.moving && (sl.at[0] !== sl.start[0] || sl.at[1] !== sl.start[1])
        ? movedView(from.view, from.viewport, sl.start, sl.at, 1, PHONE_MOST_ZOOM)
        : null;
    /* the picture left where the fingers did, at once — the view set after, which may be the same one */
    pics?.rest(next ?? from.view, from.viewport);
    if (next) setView(next);
  };

  const onTouchDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (onControl(e) || (e.pointerType === "mouse" && e.button !== 0)) return;
    // a pointer the browser does not know — a scripted one — has nothing to capture, and WebKit throws for it
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {
      /* nothing to capture */
    }
    fingers.current.set(e.pointerId, stagePoint(e));
    if (fingers.current.size === 1) touchAt.current = { stamp: e.timeStamp, seen: performance.now(), told: false };
    if (!viewport) return;
    const base: Shown = { view, viewport };
    if (fingers.current.size === 2) {
      const [a, b] = [...fingers.current.values()];
      const m: [number, number] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      gestureOn.current = true;
      gestureFrom.current = base;
      pinch.current = { d0: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, m0: m, m1: m, k: 1, moving: false };
      slide.current = null;
    } else if (fingers.current.size === 1 && view.zoom > 1.001) {
      gestureOn.current = true;
      gestureFrom.current = base;
      const p = stagePoint(e);
      slide.current = { start: p, at: p, moving: false };
    }
  };

  const onTouchMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!fingers.current.has(e.pointerId)) return;
    fingers.current.set(e.pointerId, stagePoint(e));
    const pz = pinch.current;
    const from = gestureFrom.current;
    if (pz && from && fingers.current.size >= 2) {
      const [a, b] = [...fingers.current.values()];
      const m: [number, number] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      // no closer than the phone's closest, no further out than the whole figure
      const k = Math.min(PHONE_MOST_ZOOM / from.view.zoom, Math.max(1 / from.view.zoom, Math.hypot(a[0] - b[0], a[1] - b[1]) / pz.d0));
      pz.m1 = m;
      pz.k = k;
      if (!pz.moving && Math.abs(k - 1) < PINCH_SLOP && Math.hypot(m[0] - pz.m0[0], m[1] - pz.m0[1]) <= MOVE_SLOP) return;
      pz.moving = true;
      pictureTo(from, { k, tx: m[0] - pz.m0[0] * k, ty: m[1] - pz.m0[1] * k });
      return;
    }
    const sl = slide.current;
    if (!sl || !from) return;
    sl.at = stagePoint(e);
    if (!sl.moving && Math.hypot(sl.at[0] - sl.start[0], sl.at[1] - sl.start[1]) <= MOVE_SLOP) return;
    sl.moving = true;
    pictureTo(from, { k: 1, tx: sl.at[0] - sl.start[0], ty: sl.at[1] - sl.start[1] });
  };

  const onTouchEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    fingers.current.delete(e.pointerId);
    // a pinch ends when either finger lifts; the one still down starts nothing until it lifts too
    if (pinch.current && fingers.current.size < 2) gestureEnd();
    else if (slide.current && fingers.current.size === 0) gestureEnd();
  };

  /*
    The phone's stage shows the design as it is now, on the stage as it is
    laid out: its soft picture is on screen, no deferred design still to
    come. The timed words on the stage wait for it: the undo toast and the
    pinch hint (see MobileLayout), and the note below.
  */
  const figureDrawn = !!shownSpec && !!figureStage && shownSpec.outfit === outfit && shownSpec.fabrics === outfitFabrics && shownSpec.viewport === figureStage.viewport && shownSpec.box === figureStage.box;
  /* the design as it is now on the figure, at whatever size the stage has: the phone's «coming» sign waits on this alone — and asks it at any moment, straight from the pictures */
  const designOn = !!shownSpec && shownSpec.outfit === outfit && shownSpec.fabrics === outfitFabrics;
  const designNow = useRef({ outfit, fabrics: outfitFabrics });
  useLayoutEffect(() => {
    designNow.current = { outfit, fabrics: outfitFabrics };
  }, [outfit, outfitFabrics]);
  const designOnNow = useCallback(() => {
    const s = pics?.shown();
    return !!s && s.outfit === designNow.current.outfit && s.fabrics === designNow.current.fabrics;
  }, [pics]);
  const onPicture = useCallback((fn: () => void) => (pics ? pics.subscribe(fn) : () => {}), [pics]);

  /*
    The note's 12 s start once the design it is about is on screen: a sent
    design is drawn afresh, which a slow phone can take seconds over. On a
    phone that is the stage's word above; the desktop's stage draws the
    design as soon as it has caught up with it.
  */
  const noteDrawn = isDesktop ? stageOutfit === outfit && stageFabrics === outfitFabrics : figureDrawn;
  useEffect(() => {
    if (!notice || !noteDrawn) return;
    return afterShown(12_000, () => setNotice(null));
  }, [notice, noteDrawn]);

  /* Safari's own pinch would zoom the page under the stage */
  useEffect(() => {
    if (isDesktop || !stageEl) return;
    const stop = (e: Event) => e.preventDefault();
    stageEl.addEventListener("gesturestart", stop);
    return () => stageEl.removeEventListener("gesturestart", stop);
  }, [isDesktop, stageEl]);

  /**
   * The share card's makings: the whole figure, drawn afresh — see
   * `wholeFigure` — and its fabrics, one row each with the parts cut from
   * them — see `cardList`. Titled with the look's name when it is a
   * ready-made look as it is, «تصميمي» otherwise; in the site's language.
   */
  const cardOptions = useCallback((): ShareCardOptions | null => {
    const and = locale === "ar" ? "، " : ", ";
    const rowsOf = (list: { fabric: Fabric; parts: string[] }[]): ShareRow[] =>
      list.map((r) => ({ fabric: r.fabric, name: pick(r.fabric.name), parts: r.parts.join(and) }));
    let svg: SVGSVGElement | null;
    let rows: ShareRow[];
    let more = 0;
    let title: string;
    if (subject === "wardrobe") {
      svg = wholeFigure(outfit, outfitFabrics, CARD_FIGURE.width, CARD_FIGURE.height);
      const list = cardList(visibleStack(wornOn(outfit.worn, outfit.bodyType)), (g, r) => outfitFabrics[g]?.[r] ?? fabric, pick);
      rows = rowsOf(list.rows);
      more = list.more;
      const look = lookNow ? looksFor(outfit.bodyType).find((l) => l.id === lookNow) : undefined;
      title = look ? pick(look.name) : t("share.myDesign");
    } else {
      svg = stageRef.current;
      // a home piece: its parts, by fabric
      const byFabric: { fabric: Fabric; parts: string[] }[] = [];
      for (const part of product.parts) {
        const f = partFabrics[part.id] ?? fabric;
        const row = byFabric.find((r) => r.fabric.id === f.id);
        if (row) row.parts.push(pick(part.label));
        else byFabric.push({ fabric: f, parts: [pick(part.label)] });
      }
      rows = rowsOf(byFabric.length > 4 ? byFabric.slice(0, 3) : byFabric);
      more = byFabric.length > 4 ? byFabric.length - 3 : 0;
      title = pick(product.label);
    }
    if (!svg) return null;
    return {
      svg,
      /* the whole figure, whatever the stage is showing */
      viewBox: subject === "wardrobe" ? BODY_CANVAS.viewBox : undefined,
      brand: t("brand.name"),
      site: SITE,
      title,
      rows,
      more: more > 0 ? t("share.more").replace("{n}", String(more)) : undefined,
      locale,
      dark: theme === "dark",
      fileName: `mishmishah-${
        subject === "wardrobe" ? "outfit" : design.productId
      }.png`,
    };
  }, [
    subject,
    outfit,
    outfitFabrics,
    lookNow,
    product,
    partFabrics,
    fabric,
    locale,
    theme,
    design.productId,
    t,
    pick,
  ]);

  /** Desktop's «حفظ صورة»: the card, saved as a picture. */
  const savePicture = useCallback(async () => {
    const opts = cardOptions();
    if (!opts) return;
    setExporting(true);
    try {
      await exportShareCard(opts);
    } finally {
      setExporting(false);
    }
  }, [cardOptions]);

  /** The new journey's share sheet: the picture and the line with the link, made as it opens — its button is the tap that shares. */
  const makeCard = useCallback(async () => {
    const opts = cardOptions();
    if (!opts) return null;
    const blob = await shareCardBlob(opts);
    const file = new File([blob], opts.fileName, { type: "image/png" });
    const link = subject === "wardrobe" ? designLink(window.location.origin, outfit, fabric.id) : window.location.origin;
    return { file, text: `${t("share.line")} ${link}` };
  }, [cardOptions, subject, outfit, fabric, t]);

  const wornSkirt = cuttingEntry ? skirtOf(cuttingEntry.worn) : undefined;
  const skirtShapeChoices = cuttingGarment ? skirtShapesFor(cuttingGarment) : [];
  /* the lengths the shape being worn is cut at: a mermaid's, midi and maxi */
  const skirtLengthChoices = cuttingGarment ? skirtLengthsFor(cuttingGarment, wornSkirt?.shape) : [];
  const waistChoices = cuttingGarment ? waistsFor(cuttingGarment) : [];
  /*
    «فوق الصدر» and «بدون قصّة» always in the row, dimmed where the cut, the
    sleeve, the shape or a jacket will not take them — see `waistsFor`
  */
  const yokeDim = !(cuttingEntry && yokeOffered(cuttingEntry.worn) && yokeUnder(outfit.worn));
  const wholeDim = !(cuttingEntry && onePieceOffered(cuttingEntry.worn) && yokeUnder(outfit.worn));
  const waistWords = waistChoices.map((w) => ({
    id: w.id as string,
    label: pick(w.name),
    /* and a waist the shape worn is not yet cut at — «كلوش» above her waist: see `NOT_HUNG` */
    ...((w.id === "yoke" && yokeDim) || (w.id === "none" && wholeDim) || (wornSkirt && !shapeFitsWaist(wornSkirt.shape, w.id as WaistId)) ? { dim: true } : {}),
  }));
  /* in one piece, the shapes it is not cut in dimmed — see `ONE_PIECE_SHAPES` — and every belt but none, for now: see `beltOf` */
  const inOnePiece = wornSkirt?.waist === "none";
  const shapeDim = (shape: string) =>
    (inOnePiece && !(ONE_PIECE_SHAPES as readonly string[]).includes(shape)) || (wornSkirt !== undefined && !shapeFitsWaist(shape as SkirtShapeId, wornSkirt.waist));
  const beltDim = (belt: string) => inOnePiece && belt !== "none";
  const showSkirt = subject === "wardrobe" && (skirtShapeChoices.length > 1 || skirtLengthChoices.length > 1);

  /* how a pair of trousers' legs are cut: straight, slim or wide */
  const legChoices = cuttingGarment ? legsFor(cuttingGarment) : [];
  const wornLeg = cuttingEntry ? legOf(cuttingEntry.worn) : undefined;
  const showLeg = subject === "wardrobe" && legChoices.length > 1 && wornLeg !== undefined;

  /* how a robe is worn at the front, her abaya's: open or closed */
  const frontChoices = cuttingGarment ? frontsFor(cuttingGarment) : [];
  const wornFront = cuttingEntry ? frontOf(cuttingEntry.worn) : undefined;
  const showFront = subject === "wardrobe" && frontChoices.length > 1 && wornFront !== undefined;

  /*
    A dress's buttons, beside the cut they depend on — offered only where its
    centre front is straight — and its belt, beside the waist it sits on.
  */
  const cutNow = cuttingEntry ? necklineOf(cuttingEntry.worn)?.cut : undefined;
  const buttonChoices = cuttingGarment ? buttonsFor(cuttingGarment, cutNow, wornSkirt?.shape) : [];
  const wornButtons = cuttingEntry ? buttonsOf(cuttingEntry.worn) : undefined;
  const showButtons = subject === "wardrobe" && buttonChoices.length > 1 && wornButtons !== undefined;
  /* one row or two, buttoned to the waist on a cut that takes two */
  const rowChoices = cuttingEntry ? buttonRowsFor(buttonRowsOffered(cuttingEntry.worn)) : [];
  const wornRows = cuttingEntry ? buttonRowsOf(cuttingEntry.worn) : undefined;
  const beltChoices = cuttingGarment ? beltsFor(cuttingGarment, cutNow) : [];
  const wornBelt = cuttingEntry ? beltOf(cuttingEntry.worn) : undefined;
  const showBelt = beltChoices.length > 1 && wornBelt !== undefined;
  /* a sash's bow: where it is tied, on a cut that lets it be tied anywhere */
  const bowPlaces = cuttingEntry ? bowPlacesFor(bowPlacesOf(cuttingEntry.worn)) : [];
  /* pockets in its side seams, a dress's */
  const pocketChoices = cuttingGarment ? pocketsFor(cuttingGarment) : [];
  const wornPockets = cuttingEntry ? pocketsOf(cuttingEntry.worn) : undefined;
  const showPockets = pocketChoices.length > 1 && wornPockets !== undefined;
  /* its buttons' colour, all of them together, where it shows a button */
  const buttonColorChoices = cuttingGarment ? buttonColorsFor(cuttingGarment) : [];
  const wornButtonColor = cuttingEntry ? buttonColorOf(cuttingEntry.worn) : undefined;
  const showButtonColor = buttonColorChoices.length > 1 && wornButtonColor !== undefined;
  const wornBowAt = cuttingEntry ? bowAtOf(cuttingEntry.worn) : undefined;

  /*
    Each shape's icon is the garment as worn — its cut, its sleeve, its waist
    and its length — cut to that shape instead, so an icon is what picking it
    gives; and all are framed alike, so a narrower or a fuller one looks it.
  */
  const shapeIcons = (() => {
    if (!showSkirt || !wornSkirt || !cuttingGarment || !cuttingEntry || skirtShapeChoices.length < 2) return null;
    const art = garmentArt(cuttingGarment.asset.front);
    const w = cuttingEntry.worn;
    /* at the length each would be cut at: a mermaid picked at the knee is a midi */
    const lengths = cuttingGarment.skirt?.lengths ?? [];
    const pieces = skirtShapeChoices.map(
      (shape) =>
        art?.silhouette?.({ neckline: necklineOf(w)?.cut, sleeve: sleeveOf(w), skirt: cutAs({ ...wornSkirt, shape: shape.id }, lengths) }) ?? []
    );
    return { pieces, box: boxAround(pieces) };
  })();

  /* each leg's icon: the trousers cut to it, all framed alike, so a slimmer or a wider one looks it */
  const legIcons = (() => {
    if (!showLeg || !cuttingGarment) return null;
    const art = garmentArt(cuttingGarment.asset.front);
    const pieces = legChoices.map((leg) => art?.silhouette?.({ leg: leg.id }) ?? []);
    return { pieces, box: boxAround(pieces) };
  })();

  /**
   * The cuts this garment can be given, and the collars that fit the one it is
   * currently cut to.
   *
   * The second list narrows as the first changes, which is the honest version
   * of what the dress used to do silently: it recut *itself* to a high opening
   * whenever a standing collar was picked. With a neckline you can see, that
   * would make the picker a liar — so a collar that no longer fits comes off,
   * and the chip shows it.
   */
  const necklineChoices = cuttingGarment
    ? necklinesForGarment(cuttingGarment)
    : [];
  const wornNecklineId = cuttingEntry && necklineOf(cuttingEntry.worn)?.id;
  const sleeveChoices =
    cuttingGarment && cuttingEntry
      ? sleeveTypesFor(cuttingGarment, necklineOf(cuttingEntry.worn))
      : [];
  const wornSleeve = cuttingEntry ? sleeveOf(cuttingEntry.worn) : undefined;
  /* the lengths the sleeve worn is cut at, on this garment */
  const sleeveLengths =
    wornSleeve && cuttingEntry
      ? sleeveLengthsFor(wornSleeve.type, necklineOf(cuttingEntry.worn), cuttingGarment)
      : [];
  const collarChoices =
    cuttingGarment && cuttingEntry
      ? collarsFitting(cuttingGarment, cuttingEntry.worn)
      : [];
  const wornCollarId = cuttingEntry && collarOf(cuttingEntry.worn)?.id;
  /*
    Its stripes, where its collar or its neckline takes them — a sailor's, a
    boat's — and how far they go; and, on a collar, its tie.
  */
  const wornCollar = cuttingEntry ? collarOf(cuttingEntry.worn) : undefined;
  const stripeEdges = cuttingEntry ? stripeEdgesFor(stripeEdgesOf(cuttingEntry.worn)) : [];
  const stripeChoices = stripeEdges.length > 0 ? stripesFor(cuttingGarment?.stripes) : [];
  const wornStripes = cuttingEntry ? stripesOf(cuttingEntry.worn) : undefined;
  const wornStripesOn = cuttingEntry ? stripesOnOf(cuttingEntry.worn) : [];
  const tieChoices = cuttingEntry && cuttingGarment ? tiesFor(tiesOffered(cuttingEntry.worn), cuttingGarment.gender) : [];
  const wornTie = cuttingEntry ? tieOf(cuttingEntry.worn) : undefined;
  const tiePlaces = cuttingEntry && wornTie && wornTie !== "none" ? tiePlacesFor(tiePlacesOf(cuttingEntry.worn, wornTie)) : [];
  const wornTieAt = cuttingEntry ? tieAtOf(cuttingEntry.worn) : undefined;

  /*
    The panel, as rows: each choice closed to a line saying what is chosen,
    opening in place. Each row names the part a close-up should look at while
    it is open — the skirt's rows the skirt, the collar's the collar.
  */
  interface RowSpec {
    id: string;
    label: string;
    value?: string;
    region?: FabricRegionId;
    /** Nothing added — no collar, no tie, no belt: left out of the feedback email's design line. */
    none?: boolean;
    body: React.ReactNode;
    /** The same choice on a phone: picture cards, or a few words, and what goes with it — see `MobileLayout`. */
    phone?: Omit<PhoneCategory, "id" | "label">;
    /** Its name among the phone's categories, where that is shorter than desktop's. */
    phoneLabel?: string;
  }
  /* the main cloth — what most of the figure is cut from — and the theme the pictures are drawn for */
  const clothNow = mainCloth(outfit.worn) ?? fabric.id;
  const fabricNow = fabricById(clothNow) ?? fabric;
  const dark = theme === "dark";
  /*
    An option's picture on the garment being cut. On a phone it is drawn again
    as the site's still is framed, in the main cloth's colour — a neckline's
    card the colour of the dress — when its part is first opened, and kept;
    the colour alone until then. Desktop shows the stills' own.
  */
  const recipes = useMemo(
    () => (isDesktop || !cuttingGarment ? null : new Map(pictureRecipes(cuttingGarment.id).map((r) => [r.key, r]))),
    [isDesktop, cuttingGarment]
  );
  const tint = fabricNow.color;
  const tinted = useMemo(() => tintedCloth(tint), [tint]);
  const pic = (kind: PictureKind, id?: string): { src: string } | { node: React.ReactNode } | undefined => {
    if (!cuttingGarment) return undefined;
    const recipe = recipes?.get(optionPictureKey(cuttingGarment.id, kind, id));
    if (!recipe) {
      const src = pictureSrc(cuttingGarment.id, kind, id);
      return src ? { src } : undefined;
    }
    const key = JSON.stringify(["option", recipe.key, tint, outfit.skinTone, dark]);
    const drawn = { bodyType: recipe.body, skinTone: outfit.skinTone, worn: recipe.worn, direction: 0 };
    const contrast = contrastFor(tint);
    const cloth = (c: string) => (c === PICTURE_CLOTH ? tinted : c === PICTURE_CONTRAST ? contrast : undefined);
    const view = { zoom: recipe.zoom, focus: recipe.focus, ...OPTION_PICTURE };
    return { node: <DrawnPicture key={key} id={key} color={tint} draw={() => drawPicture(key, drawn, clothsOf(drawn, tinted, cloth), dark, view, true)} /> };
  };
  /* a choice's words, for the phone's buttons */
  const words = <T extends string>(list: { id: T; name: { en: string; ar: string } }[]) => list.map((c) => ({ id: c.id as string, label: pick(c.name) }));
  const named = (list: { id: string; name: { en: string; ar: string } }[], id: string | undefined) => {
    const hit = list.find((c) => c.id === id);
    return hit ? pick(hit.name) : undefined;
  };

  /* القصّة: how the garment being edited is cut */
  const cutRows: RowSpec[] = [];
  if (subject === "wardrobe" && necklineChoices.length > 0) {
    cutRows.push({
      id: "neckline",
      label: t("viz.neckline"),
      value: named(necklineChoices, wornNecklineId),
      region: "top",
      phone: {
        cards: necklineChoices.map((n) => ({ id: n.id, label: pick(n.name), active: wornNecklineId === n.id, onPick: () => chooseNeckline(n.id), picture: pic("neckline", n.id) })),
      },
      body: (
        <>
          <div className="flex flex-wrap gap-2">
            {necklineChoices.map((n) => (
              <Chip key={n.id} label={pick(n.name)} active={wornNecklineId === n.id} onClick={() => chooseNeckline(n.id)} />
            ))}
          </div>
          <RowHint>{t("viz.necklineHint")}</RowHint>
        </>
      ),
    });
  }
  /*
    Sleeves: how the sleeve is built, then where it ends — two choices, since a
    type offers only the lengths it is made in, and changing type keeps the
    length when it can.
  */
  if (subject === "wardrobe" && sleeveChoices.length > 0 && wornSleeve) {
    const length = sleeveLengthById(wornSleeve.length);
    cutRows.push({
      id: "sleeve",
      label: t("viz.sleeve"),
      value:
        wornSleeve.length === "sleeveless" && length
          ? pick(length.name)
          : [length && sleeveLengths.length > 1 ? pick(length.name) : undefined, pick(sleeveTypeName(cuttingGarment, wornSleeve.type))]
              .filter(Boolean)
              .join(" · "),
      region: "top",
      phone: {
        cards: sleeveChoices.map((id) => ({ id, label: pick(sleeveTypeName(cuttingGarment, id)), active: wornSleeve.type === id, onPick: () => chooseSleeve({ type: id }), picture: pic("sleeve", id) })),
        ...(sleeveLengths.length > 1
          ? {
              follow: {
                label: t("viz.sleeveLength"),
                choices: sleeveLengths.map((id) => ({ id: id as string, label: pick(sleeveLengthById(id)!.name) })),
                active: wornSleeve.length,
                onPick: (id: string) => chooseSleeve({ length: id as SleeveChoice["length"] }),
              },
            }
          : {}),
      },
      body: (
        <>
          <div className="flex flex-wrap gap-2">
            {sleeveChoices.map((id) => (
              <Chip key={id} label={pick(sleeveTypeName(cuttingGarment, id))} active={wornSleeve.type === id} onClick={() => chooseSleeve({ type: id })} />
            ))}
          </div>
          {/* where it ends — not asked of a garment cut at one length only, an abaya's long sleeves */}
          {sleeveLengths.length > 1 && (
            <>
              <RowHeading>{t("viz.sleeveLength")}</RowHeading>
              <div className="flex flex-wrap gap-2">
                {sleeveLengths.map((id) => (
                  <Chip key={id} label={pick(sleeveLengthById(id)!.name)} active={wornSleeve.length === id} onClick={() => chooseSleeve({ length: id })} />
                ))}
              </div>
            </>
          )}
          <RowHint>{t("viz.sleeveHint")}</RowHint>
        </>
      ),
    });
  }
  /* the skirt: its shape, as a row of the garment cut to each, and its length */
  if (showSkirt && wornSkirt) {
    cutRows.push({
      id: "skirt",
      /* «شكل التنورة», not «القصّة» (the whole group's name) nor «التنورة» (a garment's) — on a phone, among the short category words, «التنورة» (the user's call) */
      label: t("viz.skirt"),
      phoneLabel: t("viz.skirtShort"),
      value: [named(skirtShapeChoices, wornSkirt.shape), named(skirtLengthChoices, wornSkirt.length)].filter(Boolean).join(" · "),
      region: "bottom",
      phone: (() => {
        const lengths = { label: t("viz.length"), choices: words(skirtLengthChoices), active: wornSkirt.length as string, onPick: (length: string) => chooseSkirt({ length: length as SkirtChoice["length"] }) };
        if (!shapeIcons) return { main: lengths };
        return {
          cards: skirtShapeChoices.map((shape, i) => ({
            id: shape.id,
            label: pick(shape.name),
            active: wornSkirt.shape === shape.id,
            ...(shapeDim(shape.id) ? { dim: true } : {}),
            onPick: () => chooseSkirt({ shape: shape.id }),
            picture: { node: <Silhouette pieces={shapeIcons.pieces[i]} box={shapeIcons.box} className={cn("h-[68px] w-full", wornSkirt.shape === shape.id ? "text-apricot-500" : "text-muted-foreground")} /> },
          })),
          ...(skirtLengthChoices.length > 1 ? { follow: lengths } : {}),
        };
      })(),
      body: (
        <>
          {shapeIcons && (
            <div role="group" aria-label={t("viz.shape")} className="flex gap-2 overflow-x-auto pb-1">
              {skirtShapeChoices.map((shape, i) => {
                const on = wornSkirt.shape === shape.id;
                const dim = shapeDim(shape.id);
                return (
                  <button
                    key={shape.id}
                    onClick={() => !dim && chooseSkirt({ shape: shape.id })}
                    aria-pressed={on}
                    aria-disabled={dim || undefined}
                    className={cn(
                      "btn-focus flex w-20 shrink-0 flex-col items-center gap-1.5 rounded-2xl border px-2 pb-2 pt-2.5 text-xs font-semibold transition-all",
                      dim
                        ? "cursor-default border-border bg-card text-muted-foreground opacity-40"
                        : on ? "border-apricot-500 bg-apricot-500/10 text-foreground" : "border-border bg-card text-muted-foreground hover:border-apricot-400"
                    )}
                  >
                    <Silhouette pieces={shapeIcons.pieces[i]} box={shapeIcons.box} className={cn("h-16 w-full", on && "text-apricot-500")} />
                    {pick(shape.name)}
                  </button>
                );
              })}
            </div>
          )}
          {skirtLengthChoices.length > 1 && (
            <>
              <RowHeading>{t("viz.length")}</RowHeading>
              <Segmented
                label={t("viz.length")}
                choices={skirtLengthChoices.map((l) => ({ id: l.id, label: pick(l.name) }))}
                active={wornSkirt.length}
                onPick={(length) => chooseSkirt({ length })}
              />
            </>
          )}
        </>
      ),
    });
  }
  /* the waist its skirt hangs from, a dress's */
  if (subject === "wardrobe" && waistChoices.length > 1 && wornSkirt) {
    cutRows.push({
      id: "waist",
      label: t("viz.waist"),
      value: named(waistChoices, wornSkirt.waist),
      region: "bottom",
      phone: { main: { label: t("viz.waist"), choices: waistWords, active: (wornSkirt.waist ?? waistChoices[0].id) as string, onPick: (waist: string) => chooseSkirt({ waist: waist as SkirtChoice["waist"] }) } },
      body: (
        <Segmented
          label={t("viz.waist")}
          choices={waistWords}
          active={(wornSkirt.waist ?? waistChoices[0].id) as string}
          onPick={(waist) => chooseSkirt({ waist: waist as SkirtChoice["waist"] })}
        />
      ),
    });
  }
  /* how it is worn at the front, an abaya's: open or closed */
  if (showFront && wornFront) {
    cutRows.push({
      id: "front",
      label: t("viz.front"),
      value: named(frontChoices, wornFront),
      phone: { main: { label: t("viz.front"), choices: words(frontChoices), active: wornFront, onPick: (f: string) => chooseFront(f as FrontId) } },
      body: (
        <Segmented
          label={t("viz.front")}
          choices={frontChoices.map((f) => ({ id: f.id, label: pick(f.name) }))}
          active={wornFront}
          onPick={chooseFront}
        />
      ),
    });
  }
  /* a pair of trousers' legs: a row of them cut to each */
  if (legIcons && wornLeg) {
    cutRows.push({
      id: "leg",
      /* «شكل البنطلون», not «القصّة» (the whole group's name) nor «بنطلون» (the garment's) */
      label: t("viz.trousersShape"),
      value: named(legChoices, wornLeg),
      phone: {
        cards: legChoices.map((leg, i) => ({
          id: leg.id,
          label: pick(leg.name),
          active: wornLeg === leg.id,
          onPick: () => chooseLeg(leg.id),
          picture: { node: <Silhouette pieces={legIcons.pieces[i]} box={legIcons.box} className={cn("h-[68px] w-full", wornLeg === leg.id ? "text-apricot-500" : "text-muted-foreground")} /> },
        })),
      },
      body: (
        <div role="group" aria-label={t("viz.leg")} className="flex gap-2 overflow-x-auto pb-1">
          {legChoices.map((leg, i) => {
            const on = wornLeg === leg.id;
            return (
              <button
                key={leg.id}
                onClick={() => chooseLeg(leg.id)}
                aria-pressed={on}
                className={cn(
                  "btn-focus flex w-20 shrink-0 flex-col items-center gap-1.5 rounded-2xl border px-2 pb-2 pt-2.5 text-xs font-semibold transition-all",
                  on ? "border-apricot-500 bg-apricot-500/10 text-foreground" : "border-border bg-card text-muted-foreground hover:border-apricot-400"
                )}
              >
                <Silhouette pieces={legIcons.pieces[i]} box={legIcons.box} className={cn("h-16 w-full", on && "text-apricot-500")} />
                {pick(leg.name)}
              </button>
            );
          })}
        </div>
      ),
    });
  }

  /* الإضافات: what is added to it */
  const extraRows: RowSpec[] = [];
  /*
    The collar, as a part rather than a style. It is offered only where a
    garment has a neckline to sew one to, and only the ones cut to fit that
    neckline are listed.
  */
  if (subject === "wardrobe" && collarChoices.length > 0) {
    extraRows.push({
      id: "collar",
      label: t("viz.collar"),
      value: wornCollar ? pick(wornCollar.name) : t("viz.noCollar"),
      none: !wornCollar,
      region: wornCollar ? "collar" : "top",
      phone: {
        cards: [
          { id: "none", label: t("viz.noCollar"), active: !wornCollarId, onPick: () => chooseCollar(undefined), picture: pic("collar", "none") },
          ...collarChoices.map((c) => ({ id: c.id, label: pick(c.name), active: wornCollarId === c.id, onPick: () => chooseCollar(c.id), picture: pic("collar", c.id) })),
        ],
      },
      body: (
        <>
          <div className="flex flex-wrap gap-2">
            <Chip label={t("viz.noCollar")} active={!wornCollarId} onClick={() => chooseCollar(undefined)} />
            {collarChoices.map((c) => (
              <Chip key={c.id} label={pick(c.name)} active={wornCollarId === c.id} onClick={() => chooseCollar(c.id)} />
            ))}
          </div>
          <RowHint>{t("viz.collarHint")}</RowHint>
        </>
      ),
    });
  }
  /*
    Stripes in a cloth of their own: how many, and along which of its edges
    — each on or off on its own, the same count and cloth on all of them.
  */
  if (subject === "wardrobe" && stripeChoices.length > 1 && wornStripes) {
    extraRows.push({
      id: "stripes",
      label: t("viz.stripes"),
      value: [named(stripeChoices, wornStripes), ...(wornStripes !== "none" ? stripeEdges.filter((c) => wornStripesOn.includes(c.id)).map((c) => pick(c.name)) : [])].join(" · "),
      none: wornStripes === "none",
      region: wornStripesOn.length > 0 ? "trim" : undefined,
      phone: {
        main: { label: t("viz.stripes"), choices: words(stripeChoices), active: wornStripes, onPick: (n: string) => chooseStripes(n as StripesId) },
        ...(wornStripes !== "none"
          ? { follow: { label: t("viz.stripesAt"), choices: words(stripeEdges), active: wornStripesOn as string[], onPick: (edge: string) => toggleStripes(edge as StripeEdgeId) } }
          : {}),
      },
      body: (
        <>
          <Segmented label={t("viz.stripes")} choices={stripeChoices.map((c) => ({ id: c.id, label: pick(c.name) }))} active={wornStripes} onPick={chooseStripes} />
          {wornStripes !== "none" && (
            <>
              <RowHeading>{t("viz.stripesAt")}</RowHeading>
              <div role="group" aria-label={t("viz.stripesAt")} className="flex flex-wrap gap-2">
                {stripeEdges.map((c) => (
                  <Chip key={c.id} label={pick(c.name)} active={wornStripesOn.includes(c.id)} onClick={() => toggleStripes(c.id)} />
                ))}
              </div>
            </>
          )}
        </>
      ),
    });
  }
  /* a tie: which, and where it is knotted — at the neck, or on a fabric belt */
  if (subject === "wardrobe" && tieChoices.length > 1 && wornTie) {
    extraRows.push({
      id: "tie",
      label: t("viz.tie"),
      value: [named(tieChoices, wornTie), ...(tiePlaces.length > 1 && wornTieAt ? [named(tiePlaces, wornTieAt)] : [])].join(" · "),
      none: wornTie === "none",
      region: wornTie !== "none" ? "tie" : undefined,
      phone: {
        cards: tieChoices.map((c) => ({ id: c.id, label: pick(c.name), active: wornTie === c.id, onPick: () => chooseTie(c.id), picture: pic("tie", c.id) })),
        ...(tiePlaces.length > 1 && wornTieAt
          ? { follow: { label: t("viz.tieAt"), choices: words(tiePlaces), active: wornTieAt, onPick: (at: string) => chooseTieAt(at as TieAtId) } }
          : {}),
      },
      body: (
        <>
          <Segmented label={t("viz.tie")} choices={tieChoices.map((c) => ({ id: c.id, label: pick(c.name) }))} active={wornTie} onPick={chooseTie} />
          {tiePlaces.length > 1 && wornTieAt && (
            <>
              <RowHeading>{t("viz.tieAt")}</RowHeading>
              <Segmented label={t("viz.tieAt")} choices={tiePlaces.map((c) => ({ id: c.id, label: pick(c.name) }))} active={wornTieAt} onPick={chooseTieAt} />
            </>
          )}
        </>
      ),
    });
  }
  /* a dress's buttons down its front, on a cut with a straight centre front */
  if (showButtons && wornButtons) {
    extraRows.push({
      id: "buttons",
      label: t("viz.buttons"),
      value: [named(buttonChoices, wornButtons), ...(rowChoices.length > 1 && wornRows ? [named(rowChoices, wornRows)] : [])].join(" · "),
      none: wornButtons === "none",
      region: "top",
      phone: {
        main: { label: t("viz.buttons"), choices: words(buttonChoices), active: wornButtons, onPick: (b: string) => chooseButtons(b as ButtonsId) },
        ...(rowChoices.length > 1 && wornRows
          ? { follow: { label: t("viz.buttonRows"), choices: words(rowChoices), active: wornRows, onPick: (r: string) => chooseButtonRows(r as ButtonRowsId) } }
          : {}),
      },
      body: (
        <>
          <Segmented label={t("viz.buttons")} choices={buttonChoices.map((b) => ({ id: b.id, label: pick(b.name) }))} active={wornButtons} onPick={chooseButtons} />
          {rowChoices.length > 1 && wornRows && (
            <>
              <RowHeading>{t("viz.buttonRows")}</RowHeading>
              <Segmented label={t("viz.buttonRows")} choices={rowChoices.map((r) => ({ id: r.id, label: pick(r.name) }))} active={wornRows} onPick={chooseButtonRows} />
            </>
          )}
        </>
      ),
    });
  }
  /* a belt on its waist seam, a dress's: none, its own cloth, leather, or a sash — and where a sash is tied */
  if (subject === "wardrobe" && showBelt && wornBelt) {
    extraRows.push({
      id: "belt",
      label: t("viz.belt"),
      value: [named(beltChoices, wornBelt), ...(bowPlaces.length > 1 && wornBowAt ? [named(bowPlaces, wornBowAt)] : [])].join(" · "),
      none: wornBelt === "none",
      region: "bottom",
      phone: {
        cards: beltChoices.map((b) => ({ id: b.id, label: pick(b.name), active: wornBelt === b.id, ...(beltDim(b.id) ? { dim: true } : {}), onPick: () => chooseBelt(b.id), picture: pic("belt", b.id) })),
        ...(bowPlaces.length > 1 && wornBowAt
          ? { follow: { label: t("viz.bowAt"), choices: words(bowPlaces), active: wornBowAt, onPick: (at: string) => chooseBowAt(at as BowAtId) } }
          : {}),
      },
      body: (
        <>
          <div role="group" aria-label={t("viz.belt")} className="flex flex-wrap gap-2">
            {beltChoices.map((b) => (
              <Chip key={b.id} label={pick(b.name)} active={wornBelt === b.id} dim={beltDim(b.id)} onClick={() => chooseBelt(b.id)} />
            ))}
          </div>
          {bowPlaces.length > 1 && wornBowAt && (
            <>
              <RowHeading>{t("viz.bowAt")}</RowHeading>
              <Segmented label={t("viz.bowAt")} choices={bowPlaces.map((c) => ({ id: c.id, label: pick(c.name) }))} active={wornBowAt} onPick={chooseBowAt} />
            </>
          )}
        </>
      ),
    });
  }
  /* pockets in its side seams, or none */
  if (subject === "wardrobe" && showPockets && wornPockets) {
    extraRows.push({
      id: "pockets",
      label: t("viz.pockets"),
      value: named(pocketChoices, wornPockets),
      none: wornPockets === "none",
      region: "bottom",
      phone: {
        cards: pocketChoices.map((p) => ({ id: p.id, label: pick(p.name), active: wornPockets === p.id, onPick: () => choosePockets(p.id), picture: pic("pocket", p.id) })),
      },
      body: (
        <div role="group" aria-label={t("viz.pockets")} className="flex flex-wrap gap-2">
          {pocketChoices.map((p) => (
            <Chip key={p.id} label={pick(p.name)} active={wornPockets === p.id} onClick={() => choosePockets(p.id)} />
          ))}
        </div>
      ),
    });
  }
  /* its buttons' colour — down its front, on its cuffs, on a half belt — dark or pearl, where it has any */
  if (subject === "wardrobe" && showButtonColor && wornButtonColor) {
    extraRows.push({
      id: "buttonColor",
      label: t("viz.buttonColor"),
      value: named(buttonColorChoices, wornButtonColor),
      region: "top",
      phone: {
        main: { label: t("viz.buttonColor"), choices: words(buttonColorChoices), active: wornButtonColor, onPick: (c: string) => chooseButtonColor(c as ButtonColorId) },
      },
      body: (
        <Segmented
          label={t("viz.buttonColor")}
          choices={buttonColorChoices.map((c) => ({ id: c.id, label: pick(c.name) }))}
          active={wornButtonColor}
          onPick={chooseButtonColor}
        />
      ),
    });
  }
  /* a long sleeve's cuff, on a garment that offers one */
  const cuffChoices = cuttingGarment && wornSleeve ? sleeveCuffsFor(cuttingGarment, wornSleeve) : [];
  if (subject === "wardrobe" && wornSleeve && cuffChoices.length > 0) {
    extraRows.push({
      id: "cuff",
      label: t("viz.cuff"),
      value: wornSleeve.cuff ? pick(sleeveCuffById(wornSleeve.cuff)!.name) : undefined,
      none: !wornSleeve.cuff || wornSleeve.cuff === "none",
      region: "top",
      phone: {
        cards: cuffChoices.map((id) => ({ id, label: pick(sleeveCuffById(id)!.name), active: wornSleeve.cuff === id, onPick: () => chooseSleeve({ cuff: id }), picture: pic("cuff", id) })),
      },
      body: (
        <div className="flex flex-wrap gap-2">
          {cuffChoices.map((id) => (
            <Chip key={id} label={pick(sleeveCuffById(id)!.name)} active={wornSleeve.cuff === id} onClick={() => chooseSleeve({ cuff: id })} />
          ))}
        </div>
      ),
    });
  }

  /*
    الأقمشة: every part on the figure, each with its fabric. Opening one is
    choosing what the swatches cut; it stays open as you try them.
  */
  const fabricRows =
    subject === "wardrobe"
      ? worn.flatMap(({ garment, worn: w }) => {
          const regions = regionsOf(garment, w);
          return regions.map((region) => ({
            key: `${garment.id}:${region}`,
            label:
              worn.length > 1
                ? regions.length > 1
                  ? `${pick(garment.name)} · ${pick(regionLabel(region))}`
                  : pick(garment.name)
                : regions.length > 1
                  ? pick(regionLabel(region))
                  : pick(garment.name),
            fabric: outfitFabrics[garment.id]?.[region] ?? fabric,
            active: cutting.garmentId === garment.id && cutting.region === region,
            choose: () => setCutting({ garmentId: garment.id, region }),
          }));
        })
      : product.parts.map((part) => ({
          key: part.id as string,
          label: pick(part.label),
          fabric: partFabrics[part.id] ?? fabric,
          active: activePart === part.id,
          choose: () => setActivePart(part.id),
        }));

  /* opening a row closes the one open before it, and points a close-up at what it is about */
  const toggleRow = (row: RowSpec) => {
    const opening = openRow[tab] !== row.id;
    setOpenRow((o) => ({ ...o, [tab]: opening ? row.id : undefined }));
    if (opening && row.region && cuttingEntry && regionsOf(cuttingEntry.garment, cuttingEntry.worn).includes(row.region)) {
      setCutting({ garmentId: cuttingEntry.garment.id, region: row.region });
    }
  };
  const rowsOf = (rows: RowSpec[]) =>
    rows.map((row) => (
      <PanelRow key={row.id} id={row.id} label={row.label} value={row.value} open={openRow[tab] === row.id} onToggle={() => toggleRow(row)}>
        {row.body}
      </PanelRow>
    ));

  /* which garment the cut and extras are for, when more than one is worn */
  const editing = subject === "wardrobe" && worn.length > 1 && (
    <div data-editing="">
      <RowHeading>{t("viz.editing")}</RowHeading>
      <div className="mt-2 flex flex-wrap gap-2">
        {worn.map(({ garment }) => (
          <button
            key={garment.id}
            onClick={() => setCutting({ garmentId: garment.id, region: garment.fabricRegions[0] })}
            aria-pressed={cutting.garmentId === garment.id}
            className={cn(
              "btn-focus rounded-full border px-3 py-1 text-xs font-medium transition-all",
              cutting.garmentId === garment.id
                ? "border-apricot-500 bg-apricot-500/10 text-foreground"
                : "border-border bg-card text-muted-foreground hover:border-apricot-400"
            )}
          >
            {pick(garment.name)}
          </button>
        ))}
      </div>
    </div>
  );

  /* the fabrics: a row per part, the swatches under the one open */
  const fabricsList = (
    <>
      {fabricRows.map((row) => (
        <PanelRow
          key={row.key}
          id={`fabric-${row.key}`}
          label={row.label}
          value={pick(row.fabric.name)}
          lead={
            <span
              className="h-7 w-7 shrink-0 rounded-full border border-border"
              style={fabricBackground(row.fabric, { viewCm: 4, elementPx: 28, fitRepeat: true })}
            />
          }
          open={row.active && fabricsOpen}
          onToggle={() => {
            if (row.active) setFabricsOpen((o) => !o);
            else {
              row.choose();
              setFabricsOpen(true);
            }
          }}
        >
          <FabricPicker
            fabrics={offeredFabrics}
            activeId={activeFabric.id}
            onPick={cutRegion}
            filter={fabricFilter}
            onFilter={setFabricFilter}
            swatchPx={44}
          />
          <RowHint>
            {t(`material.${activeFabric.material}`)} · {t(isReal(activeFabric) ? "card.real" : "card.sample")} · {t("viz.repeat")}:{" "}
            <span className="font-semibold text-foreground">
              {fabricRepeatCm(activeFabric).toFixed(1)} {t("unit.cm")}
            </span>
            {activeFabric.suits.length > 0 && (
              <>
                <br />
                {t("card.suits")}: {suitsNames(activeFabric).map(pick).join(locale === "ar" ? "، " : ", ")}
              </>
            )}
          </RowHint>
        </PanelRow>
      ))}
      {/*
        Which way the pattern is laid, for a pattern that has a way:
        lengthwise, across or on the bias. A plain cloth or a print that looks
        the same any way round is not asked — the choice would change nothing
        on the figure.
      */}
      {fabricHasDirection(activeFabric) && (
        <div className="flex flex-col gap-2 pt-1">
          <RowHeading>{t("viz.rotation")}</RowHeading>
          <div role="group" aria-label={t("viz.rotation")} className="flex gap-2">
            {GRAIN_PRESETS.map((d) => (
              <Choice key={d} active={direction === d} onClick={() => setDirection(d)}>
                {t(GRAIN_LABELS[d])}
              </Choice>
            ))}
          </div>
        </div>
      )}
    </>
  );

  /*
    The line a feedback email opens with (lib/feedback.ts): what is on the
    figure — the garments, the main parts of the one being edited as its rows
    name them, and every part's fabric — so a tester's words come with what
    they were looking at.
  */
  const designLine = (() => {
    const [sep, comma] = locale === "ar" ? ["؛ ", "، "] : ["; ", ", "];
    const parts = [...cutRows, ...extraRows].filter((r) => r.value && !r.none).map((r) => `${r.label}: ${r.value}`);
    const what =
      subject === "wardrobe"
        ? worn
            .map(({ garment }) =>
              garment.id === cuttingGarment?.id && parts.length > 0 ? `${pick(garment.name)} (${parts.join(sep)})` : pick(garment.name)
            )
            .join(" + ")
        : pick(product.label);
    const cloths = fabricRows.map((r) => `${r.label}: ${pick(r.fabric.name)}`).join(comma);
    return `${t("feedback.design")}: ${what} — ${t("viz.tabFabrics")}: ${cloths}`;
  })();

  const TABS: { id: PanelTab; label: string }[] = [
    { id: "cut", label: t("viz.tabCut") },
    { id: "extras", label: t("viz.tabExtras") },
    { id: "fabrics", label: t("viz.tabFabrics") },
  ];

  /*
    The phone panel: each group's categories — the garments first, then the
    rows above, each as picture cards or a few words — the one open, and the
    way on from it, «التالي».
  */
  const piecesCat: PhoneCategory = {
    id: "pieces",
    label: t("viz.pieces"),
    cards: wardrobe.map((g) => ({
      id: g.id,
      label: pick(g.name),
      active: isWearing(outfit.worn, g.id),
      onPick: () => toggleGarment(g.id),
      picture: (() => {
        const src = pictureSrc(g.id, "garment");
        return src ? { src } : undefined;
      })(),
    })),
  };
  /* the ready-made looks for the mannequin on the stage */
  const looksCat: PhoneCategory = {
    id: "looks",
    label: t("viz.looks"),
    cards: looksFor(outfit.bodyType).map((look) => ({
      id: look.id,
      label: pick(look.name),
      active: lookNow === look.id,
      onPick: () => wearLook(look),
      picture: (() => {
        const src = pictureSrc(look.body, "look", look.id);
        return src ? { src } : undefined;
      })(),
    })),
  };
  const asCats = (rows: RowSpec[]): PhoneCategory[] => rows.flatMap((r) => (r.phone ? [{ id: r.id, label: r.phoneLabel ?? r.label, ...r.phone }] : []));
  const phoneCats: Record<"cut" | "extras", PhoneCategory[]> = {
    cut: subject === "wardrobe" ? [looksCat, piecesCat, ...asCats(cutRows)] : [],
    extras: subject === "wardrobe" ? asCats(extraRows) : [],
  };
  const cats = tab === "fabrics" ? [] : phoneCats[tab];
  const catNow = cats.find((c) => c.id === phoneCat[tab])?.id ?? cats[0]?.id;
  /* a collar's close-up centres on the collar's own drawing */
  const ownFocus = catNow === "collar" && cuttingGarment && cuttingEntry && wornCollar ? focusOf(cuttingGarment, cuttingEntry.worn, "collar") : undefined;

  /* a category chosen — by a tap, or by another garment not having the last one — frames its part */
  useEffect(() => {
    if (isDesktop) return;
    const part = tab === "fabrics" ? null : partView(catNow ?? "", outfit.bodyType, ownFocus);
    /* no closer than the phone goes: a collar's 3.2× is 3× */
    setView((v) => viewForPart(v, part && { ...part, zoom: Math.min(part.zoom, PHONE_MOST_ZOOM) }));
    // the category, not every recut: a new collar on the same category leaves the view where it is
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDesktop, tab, catNow, cutting.garmentId, outfit.bodyType]);

  /*
    The phone's fabrics: the garment being edited — the whole of it first,
    «الفستان كله», then each of its parts — and what the swatches cut.
  */
  const fabricsOn = cuttingEntry;
  const partsOn = fabricsOn ? regionsOf(fabricsOn.garment, fabricsOn.worn) : [];
  const wholeOn = fabricsOn ? offersWhole(fabricsOn.garment, fabricsOn.worn) : false;
  const partOn = (() => {
    if (!fabricsOn) return undefined;
    const want = fabricPart[fabricsOn.garment.id];
    if (want === "whole" && wholeOn) return "whole";
    if (want && partsOn.includes(want as FabricRegionId)) return want;
    return wholeOn ? "whole" : partsOn[0];
  })();
  const regionOn = (partOn === "whole" ? partsOn[0] : partOn) as FabricRegionId | undefined;
  const phoneFabric = (fabricsOn && regionOn && outfitFabrics[fabricsOn.garment.id]?.[regionOn]) || fabric;
  const choosePart = (id: string) => {
    if (!fabricsOn) return;
    setFabricPart((p) => ({ ...p, [fabricsOn.garment.id]: id }));
    setCutting({ garmentId: fabricsOn.garment.id, region: (id === "whole" ? partsOn[0] : id) as FabricRegionId });
  };
  const cutPart = (f: Fabric) => {
    if (!fabricsOn || !partOn) return;
    const g = fabricsOn.garment;
    setOutfit((o) => ({
      ...o,
      worn: o.worn.map((w) =>
        w.garmentId !== g.id ? w : partOn === "whole" ? wearWhole(w, g, f.id) : withCloth(w, partOn as FabricRegionId, f.id)
      ),
    }));
    setFabric(f);
  };
  const editingSwitch =
    subject === "wardrobe" && worn.length > 1
      ? {
          label: t("viz.editing"),
          choices: worn.map(({ garment }) => ({ id: garment.id, label: pick(garment.name) })),
          active: cutting.garmentId,
          onPick: (id: string) => {
            const g = garmentById(id);
            if (g) setCutting({ garmentId: g.id, region: g.fabricRegions[0] });
          },
        }
      : null;
  /*
    The phone's journey: the fabric is the product. It opens on the plain look
    in it; a look is a shape to see it on, put on in the cloth the design is
    mostly cut from; «لها / له» goes to the plain look; a fabric picked from
    the bar recuts that main cloth wherever it is. A sheet left open while
    things are tried is one step back — see `history.ts`'s groups.
  */
  const dressIn = (lw: WornGarment[]) => {
    const g = garmentById(lw[lw.length - 1].garmentId)!;
    setCutting({ garmentId: g.id, region: g.fabricRegions[0] });
    setFabricPart({});
    setTab("cut");
    setPhoneCat((c) => ({ ...c, cut: "looks" }));
    setView(WHOLE_VIEW);
  };
  const wearIn = (lw: WornGarment[]) => {
    setOutfit((o) => ({ ...o, worn: lw, direction: 0 }));
    dressIn(lw);
  };
  const setBodyNew = (id: string) => {
    const b = id as BodyType;
    if (outfit.bodyType === b) return;
    if (outfit.away?.[b]?.length) return setBody(b);
    const lw = plainWorn(b, fabricNow);
    setOutfit((o) => ({ ...switchBody(o, b, clothNow), worn: lw, direction: 0 }));
    dressIn(lw);
  };
  const recutMain = (f: Fabric) => {
    setOutfit((o) => {
      const from = mainCloth(o.worn);
      return from ? { ...o, worn: swapCloth(o.worn, from, f.id) } : o;
    });
    setFabric(f);
  };
  /* «البدء من جديد»: the plain look on this body, in the main cloth; the body put away keeps its outfit */
  const startOverNew = () => wearIn(plainWorn(outfit.bodyType, fabricNow));
  /* a part opened frames it, as choosing its category does; none, the whole figure */
  const openPart = (id: string | null) => {
    const where: PanelTab | null = id === null ? null : phoneCats.extras.some((c) => c.id === id) ? "extras" : phoneCats.cut.some((c) => c.id === id) ? "cut" : null;
    if (id === null || where === null) {
      setTab("cut");
      setPhoneCat((c) => ({ ...c, cut: "looks" }));
      setView(WHOLE_VIEW);
      return;
    }
    setTab(where);
    setPhoneCat((c) => ({ ...c, [where]: id }));
    const row = [...cutRows, ...extraRows].find((r) => r.id === id);
    if (row?.region && cuttingEntry && regionsOf(cuttingEntry.garment, cuttingEntry.worn).includes(row.region)) {
      setCutting({ garmentId: cuttingEntry.garment.id, region: row.region });
    }
  };

  /* the looks: the plain one first, then the ready-made ones the fabric suits — each drawn in it */
  const nowPayload = designPayload(outfit, clothNow);
  const lookChoices = [
    ...(suitsGarment(fabricNow, defaultGarment(outfit.bodyType).id)
      ? [{ id: "plain", label: pick(defaultGarment(outfit.bodyType).name), worn: plainWorn(outfit.bodyType, fabricNow) }]
      : []),
    ...looksIn(outfit.bodyType, fabricNow).map((look) => ({ id: look.id, label: pick(look.name), worn: lookIn(look, clothNow) })),
  ].map((c) => {
    const drawn = { bodyType: outfit.bodyType, skinTone: outfit.skinTone, worn: c.worn, direction: 0 };
    return { ...c, drawn, key: pictureKey(drawn, dark) };
  });
  const [, setPictured] = useState(0);
  const wantPictures = () => {
    for (const c of lookChoices) {
      if (madePicture(c.key)) continue;
      void drawPicture(c.key, c.drawn, clothsOf(c.drawn, fabricNow), dark).then((url) => {
        if (url) setPictured((n) => n + 1);
      });
    }
  };
  /*
    Asked for a second after opening, so the looks are ready by the time
    «التصميم» is — and nothing waits on them: each is drawn in a quiet
    moment, the figure's own drawing first (`drawPicture`). Asked for after
    2.5 s, as when they were drawn all at once, a sheet opened at 2 s found
    none of them begun (2026-12-31).
  */
  const wantPicturesNow = useRef(wantPictures);
  wantPicturesNow.current = wantPictures;
  useEffect(() => {
    if (!isOpen || isDesktop) return;
    const id = setTimeout(() => wantPicturesNow.current(), 1000);
    return () => clearTimeout(id);
  }, [isOpen, isDesktop]);
  /*
    Desktop's row of looks (2027-01-01): asked for a second after «القصّة»
    shows, and again once what they are drawn in changes — the body, its
    skin, the cloth, the theme. Each is drawn in a quiet moment, one at a
    time, as the phone's are; the row shows the cloth's colour meanwhile.
  */
  useEffect(() => {
    if (!isOpen || !isDesktop || subject !== "wardrobe" || tab !== "cut") return;
    const id = setTimeout(() => wantPicturesNow.current(), 1000);
    return () => clearTimeout(id);
  }, [isOpen, isDesktop, subject, tab, outfit.bodyType, outfit.skinTone, clothNow, dark]);
  const mobileLooks: PhoneCategory = {
    ...looksCat,
    cards: lookChoices.map((c) => {
      const src = madePicture(c.key);
      return {
        id: c.id,
        label: c.label,
        active: designPayload({ ...outfit, worn: c.worn, direction: 0 }, clothNow) === nowPayload,
        onPick: () => wearIn(c.worn),
        picture: src ? { src } : { node: <span className="block h-full w-full" style={{ backgroundColor: fabricNow.color }} /> },
      };
    }),
  };
  const mobileParts = [...phoneCats.cut.filter((c) => c.id !== "looks"), ...phoneCats.extras];

  /* a cloth for each part: the garment being edited, the whole of it first */
  const mobileFabricParts =
    subject === "wardrobe" && fabricsOn
      ? {
          parts: [
            ...(wholeOn ? [{ id: "whole", label: pick(WHOLE_NAMES[fabricsOn.garment.id]), active: partOn === "whole" }] : []),
            ...partsOn.map((r) => ({ id: r as string, label: partsOn.length > 1 ? pick(regionLabel(r)) : pick(fabricsOn.garment.name), active: partOn === r })),
          ],
          onPart: choosePart,
          fabric: phoneFabric,
          onPick: cutPart,
          /* «قماش الأعلى»: the part whose cloth it is, as a tap's bubble opened it */
          title: (() => {
            const l = partOn === "whole" ? WHOLE_NAMES[fabricsOn.garment.id] : partOn && partsOn.length > 1 ? regionLabel(partOn as FabricRegionId) : fabricsOn.garment.name;
            return l ? pick({ en: `${l.en} fabric`, ar: `قماش ${l.ar}` }) : t("viz.selectedFabric");
          })(),
        }
      : null;
  /* the print's direction, wherever some cloth on the figure has one to turn */
  const anyDirection = Object.values(outfitFabrics).some((r) => Object.values(r).some((f) => !!f && fabricHasDirection(f)));
  const mobileDirection = anyDirection
    ? {
        label: t("viz.rotation"),
        choices: GRAIN_PRESETS.map((d) => ({ id: String(d), label: t(GRAIN_LABELS[d]) })),
        active: String(direction),
        onPick: (id: string) => setDirection(Number(id)),
      }
    : null;

  /*
    A tap on the phone's figure (2026-12-25): what lies under the finger, and
    round it — a small part takes touches a little past its drawing, see
    `chooseTarget`. With no sheet open it only points (2026-12-26):
    MobileLayout's bubble names the part; with a sheet open it switches the
    sheet. Nothing lights up: the glow went on 2027-01-01 (the user: "the
    bubble is enough").
  */
  const tapRef = useRef<StageTap | null>(null);
  /* the part's name, and the region of cloth it is cut in — what its bubble's «القماش» changes (`partWords`) */
  const describe = (target: TapTarget, hit: StageHit): Pick<TapPoint, "name" | "cloth"> => {
    const g = target.garmentId ? garmentById(target.garmentId) : undefined;
    const entry = worn.find((e) => e.garment.id === target.garmentId);
    const garment = g && entry ? { name: g.name, regions: regionsOf(g, entry.worn) as string[] } : null;
    return partWords(target, hit, garment, pick, (r) => regionLabel(r as FabricRegionId));
  };
  /*
    A tap is answered by the drawing, kept hidden at the whole figure
    (2027-01-01): shown for that moment only — never painted so — and asked
    at the point of it under the finger. The picture on screen is the whole
    figure moved and scaled to the view (`transformBetween`); the point
    goes back the same way. Its sizes on screen are the view's: `k` times
    the drawing's.
  */
  const viewNow = useRef(view);
  viewNow.current = view;
  /*
    The drawing asked, for a whole task's asks at once — a tap's, a bubble's
    places: where the screen's points lie on it worked out once, and, for a
    tap's own asks (the browser's hit test finds the buttons and buckles),
    the drawing shown from the first and hidden again in a microtask, before
    anything can be painted. Shown and hidden for each ask, Safari restyled
    all of it twice an ask, and a bubble's places are a thousand asks: it
    came 0.7 s after the tap instead of 0.1 s (the lab, 2027-01-01). Those
    are the quick asks, by its shapes alone: the drawing stays hidden.
  */
  const asking = useRef<Asking | null>(null);
  const asked = (): Asking => {
    if (asking.current) return asking.current;
    const el = stageEl;
    let a: Asking = { x: (x) => x, y: (y) => y, k: 1, shown: false };
    /* desktop's stage is the drawing itself, as it shows at its zoom: asked where it is, as it is (2027-01-02) */
    if (el && viewport && !isDesktop) {
      const r = el.getBoundingClientRect();
      const t = transformBetween({ view: WHOLE_VIEW, viewport }, { view: viewNow.current, viewport });
      a = { x: (x) => r.left + (x - r.left - t.tx) / t.k, y: (y) => r.top + (y - r.top - t.ty) / t.k, k: t.k, shown: false };
    }
    asking.current = a;
    queueMicrotask(() => {
      asking.current = null;
      const svg = stageRef.current;
      if (a.shown && svg) svg.style.visibility = "";
    });
    return a;
  };
  /** What lies under a point of the screen, as the figure on screen shows it. */
  const probeAt = (probe: StageTap, x: number, y: number, fast?: boolean): StageHit | null => {
    const a = asked();
    const svg = stageRef.current;
    if (!fast && !a.shown && svg && !isDesktop) {
      svg.style.visibility = "visible";
      a.shown = true;
    }
    const hit = probe(a.x(x), a.y(y), fast);
    return hit && { ...hit, scale: hit.scale * a.k };
  };
  const tapAt = (cx: number, cy: number): TapPoint | null => {
    const probe = tapRef.current;
    if (!probe) return null;
    const k = asked().k;
    const found: { target: TapTarget; px: number; size: number; hit: StageHit; x: number; y: number }[] = [];
    const look = (px: number, x: number, y: number) => {
      const hit = probeAt(probe, x, y);
      const target = tapTarget(hit, hit?.garmentId ? garmentById(hit.garmentId) : undefined);
      if (!hit || !target) return;
      /* how big the part shows: a sleeve, the arm's width; a collar, a tie, a belt, a placket, its own drawing */
      const own = () => {
        const part = hit.layer && hit.layer !== "cloth" ? `[data-layer="${hit.layer}"]` : `[data-region="${hit.region}"]`;
        const box = document.querySelector(`[data-garment="${hit.garmentId}"] ${part}`)?.getBoundingClientRect();
        return box ? Math.min(box.width, box.height) * k : Infinity;
      };
      const size = !target.small ? Infinity : target.open.kind === "part" && target.open.ids[0] === "sleeve" ? ARM_UNITS * hit.scale : own();
      found.push({ target, px, size, hit, x, y });
    };
    look(0, cx, cy);
    for (const r of [6, 12, 18]) {
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * 2 * Math.PI;
        look(r, cx + r * Math.cos(a), cy + r * Math.sin(a));
      }
    }
    const target = chooseTarget(found);
    if (!target) return null;
    /* the point it was found at: the tap's own, or the nearest of the small part it reached */
    const at = found.filter((f) => targetKey(f.target) === targetKey(target)).sort((a, b) => a.px - b.px)[0];
    return { target, ...describe(target, at.hit), at: { x: at.x, y: at.y } };
  };
  /*
    How much of the part shows in a box of the screen — the bubble is put
    where none does: points across the box, nearest `near` first, counted
    up to `enough`.
  */
  const tapCovers = (target: TapTarget, box: { left: number; top: number; right: number; bottom: number }, near: { x: number; y: number }, enough = Infinity) => {
    const probe = tapRef.current;
    if (!probe) return 0;
    const key = targetKey(target);
    const points: [number, number][] = [];
    for (let i = 0; i <= 5; i++) for (let j = 0; j <= 5; j++) points.push([box.left + 2 + ((box.right - box.left - 4) * i) / 5, box.top + 2 + ((box.bottom - box.top - 4) * j) / 5]);
    points.sort((a, b) => Math.hypot(a[0] - near.x, a[1] - near.y) - Math.hypot(b[0] - near.x, b[1] - near.y));
    let over = 0;
    for (const [x, y] of points) {
      const hit = probeAt(probe, x, y, true);
      const t = tapTarget(hit, hit?.garmentId ? garmentById(hit.garmentId) : undefined);
      if (t && targetKey(t) === key && ++over >= enough) break;
    }
    return over;
  };
  /* a part's own cloth, from its bubble: its garment the one edited, that region the part its cloth goes on */
  const partClothOf = (garmentId: string, region: string) => {
    setFabricPart((p) => ({ ...p, [garmentId]: region }));
    setCutting({ garmentId, region: region as FabricRegionId });
  };

  /*
    A click on desktop's figure (2027-01-02): the part clicked, changed, as a
    tap with a sheet open does on the phone — desktop's panel is always open
    (`clickPart.ts`). The part is found as the phone finds it (`tapAt`), on
    the drawing as it shows, zoomed or not; a small part takes clicks a little
    past its drawing. Over a part the pointer is a hand, and a small label
    names it as the phone's bubble does. A press that moved is a drag, never
    a click. The panel stays the way to every choice by keyboard.
  */
  /* a part's row, waiting for its garment to be the one edited */
  const [clicked, setClicked] = useState<{ garmentId: string; open: TapOpen } | null>(null);
  /* the place a click opened, lit a moment: in the panel, or the skin tone over the stage (still) */
  const [lit, setLit] = useState<{ sel: string; still: boolean; n: number } | null>(null);
  const light = useCallback((sel: string, still = false) => setLit((l) => ({ sel, still, n: (l?.n ?? 0) + 1 })), []);
  const rowsNow = useRef<{ cut: RowSpec[]; extras: RowSpec[]; several: boolean }>({ cut: [], extras: [], several: false });
  rowsNow.current = { cut: cutRows, extras: extraRows, several: worn.length > 1 };
  useEffect(() => {
    if (!clicked || !cuttingEntry || cuttingEntry.garment.id !== clicked.garmentId) return;
    setClicked(null);
    const { cut, extras, several } = rowsNow.current;
    const row = rowFor(clicked.open, { cut: cut.map((r) => r.id), extras: extras.map((r) => r.id) });
    /*
      A jacket's, an abaya's, or a part with no row of its own: the garment
      itself, now the one edited, where its rows are — the phone's «تخصيص»,
      all its parts: «القصّة», or «الإضافات» where it has none there (a jacket).
    */
    if (!row) {
      setTab((g) => {
        const has = { cut: cut.length > 0, extras: extras.length > 0 };
        if (g !== "fabrics" && has[g]) return g;
        return has.cut ? "cut" : has.extras ? "extras" : g === "fabrics" ? "cut" : g;
      });
      return light(several ? "[data-editing]" : "[data-rows]");
    }
    /* as opening the row by hand does (`toggleRow`): a close-up pointed at what it is about */
    setTab(row.group);
    setOpenRow((o) => ({ ...o, [row.group]: row.id }));
    const spec = [...cut, ...extras].find((r) => r.id === row.id);
    if (spec?.region && regionsOf(cuttingEntry.garment, cuttingEntry.worn).includes(spec.region)) {
      setCutting({ garmentId: cuttingEntry.garment.id, region: spec.region });
    }
    light(`[data-row="${row.id}"]`);
  }, [clicked, cuttingEntry, light]);
  /* into view in the panel, clear of its tabs, and ringed a moment so the eye finds it */
  useEffect(() => {
    if (!lit) return;
    const el = document.querySelector<HTMLElement>(`[data-viz-desktop] ${lit.sel}`);
    if (!el) return;
    const panel = el.closest("aside");
    if (panel) {
      const [b, p] = [el.getBoundingClientRect(), panel.getBoundingClientRect()];
      const head = panel.querySelector<HTMLElement>(":scope > .sticky")?.offsetHeight ?? 0;
      const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (b.top < p.top + head || b.bottom > p.bottom) panel.scrollTo({ top: panel.scrollTop + b.top - p.top - head - 12, behavior: still ? "auto" : "smooth" });
    }
    const kind = lit.still ? "viz-lit-still" : "viz-lit";
    /* a ring still on: taken off and laid out, so it starts again */
    if (el.classList.contains("viz-lit") || el.classList.contains("viz-lit-still")) {
      el.classList.remove("viz-lit", "viz-lit-still");
      void el.offsetWidth;
    }
    el.classList.add(kind);
    const id = setTimeout(() => el.classList.remove(kind), 1600);
    return () => {
      clearTimeout(id);
      el.classList.remove(kind);
    };
  }, [lit]);

  /*
    The label and the hand: set by hand, never by a render. The whole ask — the
    point and the rings round it, as a click asks (`tapAt`) — once the pointer
    rests: it is some 15 ms of the browser's hit tests (up to 36), too much for
    every frame of a moving pointer — asked each frame, 9-11 of 120 frames over
    a sweep took over 33 ms, against none without it (Edge, 2027-01-02). While
    it moves, the point alone, each frame: the hand, and the label kept beside
    it while it stays on the same part.
  */
  const hoverLabel = useRef<HTMLDivElement>(null);
  const hover = useRef({ x: 0, y: 0, on: false, frame: 0, rest: 0, hand: false, key: "", said: { key: "", until: 0 } });
  /*
    What the pointer is over: a bare layer laid on the figure, which takes its
    presses and shows its hand. The hand on the drawing itself restyled all of
    it: a frame of 85-100 ms each time it came or went (Edge, 2027-01-02). The
    part is still asked of the drawing under it (`tapAt`: the browser's hit
    test sees through to it).
  */
  const stageCover = useRef<HTMLDivElement>(null);
  /* a press on the figure: a click where it lets go, unless it moved — then a drag, the close-up's when zoomed in */
  const press = useRef<{ x: number; y: number; id: number; moved: boolean; slop: number } | null>(null);
  const hand = (on: boolean) => {
    const cover = stageCover.current;
    if (!cover || hover.current.hand === on) return;
    hover.current.hand = on;
    cover.style.cursor = on ? "pointer" : "";
  };
  const showLabel = (text: string | null, x = 0, y = 0) => {
    const el = hoverLabel.current;
    const box = stageEl?.getBoundingClientRect();
    if (!el) return;
    if (!text || !box) {
      el.style.display = "none";
      return;
    }
    if (el.textContent !== text) el.textContent = text;
    el.style.display = "";
    /* beside the pointer, inside the stage */
    const [w, h] = [el.offsetWidth, el.offsetHeight];
    let [left, top] = [x - box.left + 14, y - box.top + 20];
    if (left + w > box.width - 8) left = x - box.left - 14 - w;
    if (top + h > box.height - 8) top = y - box.top - 12 - h;
    el.style.transform = `translate(${Math.round(Math.max(8, left))}px, ${Math.round(Math.max(8, top))}px)`;
  };
  const hoverRest = () => {
    const h = hover.current;
    h.rest = 0;
    const tap = h.on ? tapAt(h.x, h.y) : null;
    hand(!!tap);
    h.key = tap ? targetKey(tap.target) : "";
    /* a click's words — «قماش الأعلى» — kept a moment while the pointer stays on that part */
    if (tap && h.key === h.said.key && performance.now() < h.said.until) return showLabel(hoverLabel.current?.textContent ?? tap.name, h.x, h.y);
    showLabel(tap?.name ?? null, h.x, h.y);
  };
  const onStageHover = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse" || subject !== "wardrobe") return;
    const h = hover.current;
    /* let go off the figure: that press is over */
    if (press.current && e.buttons === 0) press.current = null;
    [h.x, h.y] = [e.clientX, e.clientY];
    h.on = !press.current && e.target === stageCover.current;
    clearTimeout(h.rest);
    h.rest = window.setTimeout(hoverRest, 80);
    if (h.frame) return;
    h.frame = requestAnimationFrame(() => {
      h.frame = 0;
      const probe = tapRef.current;
      const hit = h.on && probe ? probeAt(probe, h.x, h.y) : null;
      const target = hit ? tapTarget(hit, hit.garmentId ? garmentById(hit.garmentId) : undefined) : null;
      hand(!!target);
      if (target && targetKey(target) === h.key) return showLabel(hoverLabel.current?.textContent ?? null, h.x, h.y);
      h.key = "";
      showLabel(null);
    });
  };
  const onStageLeave = () => {
    const h = hover.current;
    h.on = false;
    h.key = "";
    clearTimeout(h.rest);
    hand(false);
    showLabel(null);
  };

  /* said once on this computer, 3.2 s once the figure is drawn; a click on the figure ends it */
  const [clickHint, setClickHint] = useState(false);
  useEffect(() => {
    if (!isOpen || !isDesktop || subject !== "wardrobe") return;
    try {
      if (localStorage.getItem(CLICK_SEEN)) return;
      localStorage.setItem(CLICK_SEEN, "1");
    } catch {
      return;
    }
    setClickHint(true);
  }, [isOpen, isDesktop, subject]);
  useEffect(() => {
    if (!clickHint || !noteDrawn) return;
    return afterShown(3200, () => setClickHint(false));
  }, [clickHint, noteDrawn]);

  const clickAt = (x: number, y: number) => {
    const tap = tapAt(x, y);
    const todo = clickTodo(tap, tab);
    if (!tap || !todo) return;
    setClickHint(false);
    if (todo.kind === "skin") return light("[data-skin-bar]", true);
    if (todo.kind === "cloth") {
      setCutting({ garmentId: todo.garmentId, region: todo.region as FabricRegionId });
      setFabricsOpen(true);
      hover.current.said = { key: targetKey(tap.target), until: performance.now() + 1600 };
      hover.current.key = hover.current.said.key;
      showLabel(todo.label, x, y);
      return light(`[data-row="fabric-${todo.garmentId}:${todo.region}"]`);
    }
    const g = garmentById(todo.garmentId);
    if (g && todo.garmentId !== cuttingEntry?.garment.id) setCutting({ garmentId: g.id, region: g.fabricRegions[0] });
    setClicked({ garmentId: todo.garmentId, open: todo.open });
  };
  const onStageDown = (e: React.PointerEvent<HTMLDivElement>) => {
    press.current = e.button === 0 ? { x: e.clientX, y: e.clientY, id: e.pointerId, moved: false, slop: e.pointerType === "mouse" ? 4 : 10 } : null;
    if (press.current) {
      clearTimeout(hover.current.rest);
      hover.current.key = "";
      hand(false);
      showLabel(null);
    }
    onDragStart(e);
  };
  const onStageMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const p = press.current;
    if (p && p.id === e.pointerId && !p.moved) {
      if (Math.hypot(e.clientX - p.x, e.clientY - p.y) <= p.slop) return;
      p.moved = true;
    }
    onDragMove(e);
  };
  const onStageUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const p = press.current;
    press.current = null;
    onDragEnd();
    if (p && p.id === e.pointerId && !p.moved && subject === "wardrobe") clickAt(e.clientX, e.clientY);
  };
  const onStageCancel = () => {
    press.current = null;
    onDragEnd();
  };

  if (!isOpen) return null;

  if (!isDesktop) {
    return (
      <div role="dialog" aria-modal="true" aria-label={t("viz.title")} dir={dir} className="fixed inset-0 z-[100] h-[100dvh] animate-fade-in bg-background">
        <PublishDesign line={designLine} />
        <MobileLayout
          stage={
            /*
              The drawing itself, never shown (2027-01-01): at the whole
              figure, nothing cut, only to answer taps — what shows is its
              pictures (`stagePictures.ts`).
            */
            <MannequinStage
              ref={stageRef}
              outfit={stageOutfit}
              fabrics={stageFabrics}
              viewport={viewport}
              shownWidth={stageBox?.width}
              sharpWidth={0}
              className="invisible absolute inset-0 h-full w-full text-foreground"
              tapParts
              tapRef={tapRef}
            />
          }
          pictureHost={pictureHost}
          tapAt={tapAt}
          tapCovers={tapCovers}
          onPartCloth={partClothOf}
          editingId={cuttingEntry?.garment.id}
          zoomed={view.zoom > 1.01}
          onSheet={(open) => {
            pics?.setEditing(open);
            setSheetOpen(open);
          }}
          setStageEl={setStageEl}
          moverRef={moverRef}
          gestures={{ onPointerDown: onTouchDown, onPointerMove: onTouchMove, onPointerUp: onTouchEnd, onPointerCancel: onTouchEnd }}
          onWhole={() => setView(WHOLE_VIEW)}
          close={close}
          steps={{ undo, redo, canUndo, canRedo, group: stepGroup, inGroup }}
          fabric={fabricNow}
          fabrics={offeredFabrics}
          onFabric={recutMain}
          filter={fabricFilter}
          onFilter={setFabricFilter}
          body={{ active: outfit.bodyType, onPick: setBodyNew, bodies: bodyTypes.map((b) => ({ id: b.id, label: pick(b.label) })), label: t("viz.body") }}
          skin={{
            tones: skinTones.map((x) => ({ id: x.id, label: pick(x.label), color: x.color })),
            active: outfit.skinTone,
            onPick: (id) => setOutfit((o) => ({ ...o, skinTone: id as Outfit["skinTone"] })),
          }}
          looks={mobileLooks}
          onLooks={wantPictures}
          parts={mobileParts}
          editing={editingSwitch}
          fabricParts={mobileFabricParts}
          direction={mobileDirection}
          onPart={openPart}
          onStartOver={startOverNew}
          makeCard={makeCard}
          notice={noticeText ? { text: noticeText, undo: notice?.kind === "opened" || notice?.kind === "skipped" } : null}
          onNotice={() => setNotice(null)}
          drawn={figureDrawn}
          designOn={designOn}
          designOnNow={designOnNow}
          onPicture={onPicture}
        />
      </div>
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t("viz.title")}
      dir={dir}
      data-viz-desktop=""
      className="fixed inset-0 z-[100] flex items-stretch justify-center animate-fade-in"
    >
      <PublishDesign line={designLine} />
      {/* backdrop */}
      <button
        aria-label={t("viz.close")}
        onClick={close}
        className="absolute inset-0 cursor-default bg-charcoal/60 backdrop-blur-sm"
      />

      {/* sheet */}
      <div className="relative z-10 m-0 flex h-full w-full max-w-6xl flex-col overflow-hidden bg-background shadow-lift animate-scale-in sm:m-4 sm:h-[calc(100%-2rem)] sm:rounded-3xl">
        {/* header: what this is; then undo, redo, share and close */}
        <header className="flex items-center justify-between gap-3 border-b border-border px-4 py-3 sm:px-7 sm:py-4">
          <div className="flex min-w-0 items-center gap-3">
            <span className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-full bg-apricot-500/15 text-apricot-600 sm:inline-flex">
              <Sparkles className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h2 className="heading-display truncate text-lg leading-none">{t("viz.title")}</h2>
              <p className="mt-1 hidden text-xs text-muted-foreground sm:block">{t("viz.subtitle")}</p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <button
              onClick={undo}
              disabled={!canUndo}
              aria-label={t("viz.undo")}
              title={t("viz.undo")}
              className="btn-focus inline-flex h-10 w-10 items-center justify-center rounded-full border border-border text-foreground transition-colors hover:bg-muted disabled:opacity-35 disabled:hover:bg-transparent"
            >
              <Undo2 className="h-[18px] w-[18px] rtl:-scale-x-100" />
            </button>
            <button
              onClick={redo}
              disabled={!canRedo}
              aria-label={t("viz.redo")}
              title={t("viz.redo")}
              className="btn-focus inline-flex h-10 w-10 items-center justify-center rounded-full border border-border text-foreground transition-colors hover:bg-muted disabled:opacity-35 disabled:hover:bg-transparent"
            >
              <Redo2 className="h-[18px] w-[18px] rtl:-scale-x-100" />
            </button>
            <button
              onClick={savePicture}
              disabled={exporting}
              aria-label={t("viz.saveImage")}
              className="btn-focus inline-flex h-10 items-center justify-center gap-1.5 rounded-full border border-border px-3 text-sm font-semibold text-foreground transition-colors hover:bg-muted disabled:opacity-60 sm:px-4"
            >
              {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
              <span className="hidden sm:inline">{t("viz.saveImage")}</span>
            </button>
            <button
              onClick={close}
              aria-label={t("viz.close")}
              className="btn-focus inline-flex h-10 w-10 items-center justify-center rounded-full border border-border text-foreground transition-colors hover:bg-muted"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </header>

        <div className="flex min-h-0 flex-1 flex-col overflow-hidden lg:flex-row">
          {/*
            stage — a fixed share of a phone's height, so the controls below
            scroll without squeezing the mannequin out of sight
          */}
          <div
            ref={setStageEl}
            onPointerMove={onStageHover}
            onPointerLeave={onStageLeave}
            className="relative flex h-[58svh] shrink-0 items-center justify-center overflow-hidden bg-gradient-to-b from-muted/40 to-background p-6 sm:p-10 lg:h-auto lg:flex-1 lg:shrink"
          >
            <div className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-apricot-radial" />

            {/* a note, under the mannequin's button: a sent design opened */}
            {noticeText && (
              <div className="pointer-events-none absolute inset-x-0 top-16 z-30 flex justify-center px-4">
                <StageNote text={noticeText} onClose={() => setNotice(null)} />
              </div>
            )}

            {/* which mannequin, behind a small button in the stage's corner */}
            {subject === "wardrobe" && (
              <div className="absolute start-3 top-3 z-30">
                <BodyButton
                  label={t("viz.body")}
                  bodies={bodyTypes.map((b) => ({ id: b.id, label: pick(b.label) }))}
                  active={outfit.bodyType}
                  onPick={setBody}
                />
              </div>
            )}

            {subject === "wardrobe" ? (
              <MannequinStage
                ref={stageRef}
                outfit={outfit}
                fabrics={outfitFabrics}
                zoom={zoom}
                focus={focus}
                pan={pan}
                viewport={viewport}
                tapParts
                tapRef={tapRef}
                className={cn(
                  // The whole stage, not a box the figure's shape: see `viewport`.
                  "absolute inset-0 z-10 h-full w-full text-foreground drop-shadow-[0_24px_48px_rgba(27,23,20,0.22)]",
                  // Held back until the stage is measured, so it opens where it stays.
                  !viewport && "invisible"
                )}
              />
            ) : (
              <ProductTemplate
                ref={stageRef}
                kind={design.productId}
                fabrics={partFabrics}
                direction={design.direction}
                stitch={design.stitch}
                zoom={zoom}
                focusPart={activePart}
                pan={pan}
                onPointerDown={onDragStart}
                onPointerMove={onDragMove}
                onPointerUp={onDragEnd}
                onPointerCancel={onDragEnd}
                className={cn(
                  "relative z-10 h-full max-h-[440px] w-full max-w-[440px] text-foreground drop-shadow-[0_24px_48px_rgba(27,23,20,0.22)]",
                  pannable && "cursor-grab touch-none active:cursor-grabbing"
                )}
              />
            )}

            {/*
              Over the figure, its presses and its hand (`stageCover`): a click changes a part,
              a drag moves the close-up. `touch-none` so a drag on a touch screen moves it
              instead of scrolling the page.
            */}
            {subject === "wardrobe" && (
              <div
                ref={stageCover}
                data-stage-cover=""
                aria-hidden="true"
                onPointerDown={onStageDown}
                onPointerMove={onStageMove}
                onPointerUp={onStageUp}
                onPointerCancel={onStageCancel}
                className={cn("absolute inset-0 z-10", !viewport && "hidden", pannable && "cursor-grab touch-none active:cursor-grabbing")}
              />
            )}
            {/* the part under the pointer, named as the phone's bubble names it — moved and filled by hand, never by a render */}
            <div
              ref={hoverLabel}
              data-part-label=""
              aria-hidden="true"
              style={{ display: "none" }}
              className="pointer-events-none absolute left-0 top-0 z-30 whitespace-nowrap rounded-full bg-foreground/85 px-2.5 py-1 text-xs font-semibold text-background shadow-soft will-change-transform"
            />
            {clickHint && (
              <div className="pointer-events-none absolute inset-x-0 top-[42%] z-30 flex justify-center">
                <div data-hint="click" className="flex items-center gap-2 rounded-full bg-foreground/85 px-4 py-2.5 text-[15px] font-semibold text-background shadow-lift">
                  <Pointer className="h-5 w-5" />
                  {t("viz.clickHint")}
                </div>
              </div>
            )}

            {/*
              Under the figure: the skin it is worn on, then the close-up. Laid
              over the stage, and measured, so a zoomed-out figure stands clear
              of it and a close-up runs on underneath.
            */}
            <div
              ref={setDockEl}
              className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex flex-col items-center gap-2 px-2 pb-3 sm:px-4 sm:pb-4"
            >
              {/* the skin tone stays out under the figure: the fabric on your own skin is the point */}
              {subject === "wardrobe" && (
                <div data-skin-bar="" className="pointer-events-auto flex max-w-full flex-col items-center gap-1.5 rounded-2xl border border-border/60 bg-card/85 px-3 py-2 shadow-soft backdrop-blur sm:px-4 sm:py-2.5">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    {t("viz.skinTone")}
                    <span className="ms-1.5 font-medium normal-case tracking-normal text-foreground/80">
                      {pick(skinToneById(outfit.skinTone).label)}
                    </span>
                  </span>
                  <div role="group" aria-label={t("viz.skinTone")} className="flex items-center gap-1.5 py-1 sm:gap-2">
                    {skinTones.map((s) => (
                      <SkinSwatch
                        key={s.id}
                        label={pick(s.label)}
                        color={s.color}
                        active={outfit.skinTone === s.id}
                        onClick={() => setOutfit((o) => ({ ...o, skinTone: s.id }))}
                      />
                    ))}
                  </div>
                </div>
              )}

              {/*
                close-up — the only way a 1 cm herringbone is ever visible.

                The slider has a row to itself and nothing in the dock changes
                size with the zoom. It used to share a centred row with the
                note below, whose text changes at 1× — so the row re-centred,
                the slider slid 85px under a pointer dragging it, the pointer
                now meant another value, the note changed back, and the zoom
                flicked between 1× and a close-up on every move. The arrow keys
                never read the pointer, which is why they worked. The dock's
                height also frames the figure (`viewport`), so it must not
                change with the zoom either.
              */}
              <div className="pointer-events-auto flex shrink-0 items-center gap-2 rounded-full bg-card/85 px-3 py-1.5 shadow-soft backdrop-blur">
                <ZoomIn className="h-3.5 w-3.5 shrink-0 text-apricot-500" />
                <input
                  type="range"
                  min={1}
                  max={MOST_ZOOM}
                  step={0.5}
                  value={zoom}
                  onChange={(e) => setZoom(Number(e.target.value))}
                  aria-label={t("viz.zoom")}
                  className="h-1.5 w-28 cursor-pointer appearance-none rounded-full bg-muted accent-apricot-500"
                />
                <span className="w-8 shrink-0 text-xs tabular-nums text-muted-foreground">{zoom}×</span>
              </div>
              {/*
                Zoomed in, the useful thing to say is that the picture can be
                moved — the close-up is aimed at whatever is being edited, and
                until you know you can drag it there is no way to go and look
                at anything else. One line whatever it says, so saying
                something else moves nothing. A print too small to read where
                it is says so first: it is drawn at its true size, softened,
                and zooming in is the way to see it.
              */}
              <span className="pointer-events-auto inline-flex h-7 max-w-full items-center gap-1.5 whitespace-nowrap rounded-full bg-card/80 px-3 text-xs font-medium text-muted-foreground shadow-soft backdrop-blur">
                {smallPrint ? (
                  <>
                    <ZoomIn className="h-3.5 w-3.5 shrink-0 text-apricot-500" />
                    <span className="truncate">{t("viz.zoomToSee")}</span>
                  </>
                ) : pannable ? (
                  <>
                    <Move className="h-3.5 w-3.5 shrink-0 text-apricot-500" />
                    <span className="truncate">{t("viz.drag")}</span>
                  </>
                ) : (
                  <>
                    <Ruler className="h-3.5 w-3.5 shrink-0 text-apricot-500" />
                    <span className="truncate sm:hidden">{t("viz.trueScaleShort")}</span>
                    <span className="hidden truncate sm:inline">{t("viz.trueScale")}</span>
                  </>
                )}
              </span>
            </div>
          </div>

          {/* controls */}
          <aside className="flex min-h-0 w-full flex-1 flex-col overflow-y-auto border-t border-border bg-card/40 lg:w-[380px] lg:flex-none lg:border-s lg:border-t-0">
            {/* the three groups, kept in view while the panel scrolls */}
            {subject === "wardrobe" && (
              <div className="sticky top-0 z-10 border-b border-border/60 bg-background/95 px-4 py-3 backdrop-blur sm:px-7">
                <PanelTabs label={t("viz.title")} tabs={TABS} active={tab} onPick={setTab} />
              </div>
            )}

            <div
              role={subject === "wardrobe" ? "tabpanel" : undefined}
              id={subject === "wardrobe" ? `viz-panel-${tab}` : undefined}
              aria-labelledby={subject === "wardrobe" ? `viz-tab-${tab}` : undefined}
              className="flex flex-col gap-4 p-4 sm:p-7"
            >
              {/* what we are dressing: clothes, or a home product while those are switched on */}
              {FEATURES.home && (
                <div className="grid grid-cols-2 gap-2 rounded-full bg-muted/60 p-1">
                  {(
                    [
                      ["wardrobe", t("viz.wardrobe"), <Shirt key="s" className="h-4 w-4" />],
                      ["home", t("viz.home"), <Sofa key="h" className="h-4 w-4" />],
                    ] as const
                  ).map(([key, label, icon]) => (
                    <button
                      key={key}
                      onClick={() => {
                        setSubject(key);
                        setZoom(1);
                      }}
                      aria-pressed={subject === key}
                      className={cn(
                        "btn-focus inline-flex items-center justify-center gap-1.5 rounded-full px-3 py-2 text-sm font-semibold transition-all",
                        subject === key ? "bg-card text-foreground shadow-soft" : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      {icon}
                      {label}
                    </button>
                  ))}
                </div>
              )}

              {subject === "home" ? (
                <>
                  <div>
                    <RowHeading>{t("viz.chooseProduct")}</RowHeading>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {productTemplates.map((p) => (
                        <Chip
                          key={p.kind}
                          label={pick(p.label)}
                          active={design.productId === p.kind}
                          onClick={() => {
                            setDesign((d) => ({ ...newDesign(p.kind, fabric), direction: d.direction, stitch: d.stitch }));
                            setActivePart(productByKind(p.kind).parts[0].id);
                          }}
                        />
                      ))}
                    </div>
                  </div>
                  {fabricsList}
                </>
              ) : tab === "cut" ? (
                <>
                  {/*
                    The ready-made looks, as the phone has them (2027-01-01): the
                    same looks, names and order — the plain one first, then those
                    the fabric is cut for — each drawn in the cloth the design is
                    mostly cut from. A click puts the whole look on, one step undo
                    takes back, and shows the whole figure.
                  */}
                  <div>
                    <RowHeading>{t("viz.looks")}</RowHeading>
                    <div role="group" aria-label={t("viz.looks")} className="mt-2 flex gap-2 overflow-x-auto pb-1">
                      {(mobileLooks.cards ?? []).map((c) => (
                        <button
                          key={c.id}
                          onClick={() => {
                            c.onPick();
                            setZoom(1);
                          }}
                          aria-pressed={c.active}
                          className="btn-focus group flex w-[76px] shrink-0 flex-col items-center gap-1.5 text-center"
                        >
                          <span
                            className={cn(
                              "block w-full overflow-hidden rounded-2xl border-2 bg-muted/40 transition-colors",
                              c.active ? "border-apricot-500" : "border-border group-hover:border-apricot-400"
                            )}
                          >
                            {c.picture && "src" in c.picture ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={c.picture.src} alt="" className="aspect-[3/4] w-full object-contain" />
                            ) : (
                              <span className="block aspect-[3/4] w-full">{c.picture?.node}</span>
                            )}
                          </span>
                          <span className={cn("text-xs leading-tight", c.active ? "font-bold text-apricot-600 dark:text-apricot-400" : "font-semibold text-foreground")}>{c.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                  {/* what she is wearing */}
                  <div>
                    <RowHeading>{t("viz.wear")}</RowHeading>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {wardrobe.map((g) => {
                        const on = isWearing(outfit.worn, g.id);
                        return (
                          <button
                            key={g.id}
                            onClick={() => toggleGarment(g.id)}
                            aria-pressed={on}
                            className={cn(
                              "btn-focus rounded-full border px-3.5 py-1.5 text-sm font-medium transition-all",
                              on ? "border-apricot-500 bg-apricot-500 text-white shadow-soft" : "border-border bg-card text-foreground hover:border-apricot-400"
                            )}
                          >
                            {pick(g.name)}
                          </button>
                        );
                      })}
                    </div>
                    <p className="mt-2 text-[11px] text-muted-foreground">{t("viz.layersHint")}</p>
                  </div>
                  {editing}
                  <div data-rows="" className="flex flex-col gap-4">
                    {rowsOf(cutRows)}
                  </div>
                </>
              ) : tab === "extras" ? (
                <>
                  {editing}
                  {extraRows.length > 0 ? (
                    <div data-rows="" className="flex flex-col gap-4">
                      {rowsOf(extraRows)}
                    </div>
                  ) : (
                    <RowHint>{t("viz.noExtras")}</RowHint>
                  )}
                </>
              ) : (
                fabricsList
              )}

              <div className="mt-2 flex flex-col gap-4 border-t border-border/60 pt-4">
                <button
                  onClick={reset}
                  className="btn-focus inline-flex items-center gap-1.5 self-start text-sm font-medium text-muted-foreground transition-colors hover:text-apricot-600"
                >
                  <RotateCcw className="h-4 w-4" />
                  {t("viz.reset")}
                </button>
                <Button variant="primary" className="w-full" onClick={savePicture}>
                  <Download className="h-4 w-4" />
                  {t("viz.saveImage")}
                </Button>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}

/** Whether desktop's layout is showing: 1024 px wide or more. The server renders nothing here (the sheet is closed), so its answer never shows. */
function useIsDesktop() {
  return useSyncExternalStore(
    (changed) => {
      const m = window.matchMedia(DESKTOP);
      m.addEventListener("change", changed);
      return () => m.removeEventListener("change", changed);
    },
    () => window.matchMedia(DESKTOP).matches,
    () => true
  );
}

/**
 * An element's size in CSS pixels, once it has been laid out — `null` until
 * then. Takes the element itself, not a ref, so it notices an element that
 * mounts after the component does (the sheet renders nothing while closed).
 */
function useElementSize(el: HTMLElement | null) {
  const [size, setSize] = useState<{ width: number; height: number; exact: { width: number; height: number } } | null>(
    null
  );

  useEffect(() => {
    if (!el || typeof ResizeObserver === "undefined") {
      setSize(null);
      return;
    }
    const ro = new ResizeObserver(([entry]) => {
      // Padding included: what is drawn into it is positioned against that box.
      const width = el.clientWidth;
      const height = el.clientHeight;
      // and to the fraction of a pixel those round away — what a box filling it must match (its content box)
      const exact = { width: entry.contentRect.width, height: entry.contentRect.height };
      setSize((prev) =>
        prev && prev.width === width && prev.height === height && prev.exact.width === exact.width && prev.exact.height === exact.height
          ? prev
          : width > 0 && height > 0
            ? { width, height, exact }
            : null
      );
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);

  return size;
}


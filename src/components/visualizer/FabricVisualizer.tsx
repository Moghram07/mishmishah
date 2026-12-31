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
import { TapGlow } from "./TapGlow";
import { ARM_UNITS, LAYER_REGION, chooseTarget, tapTarget, targetKey, type TapPoint, type TapTarget } from "@/lib/visualizer/tapPart";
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
  STILL,
  WHOLE_VIEW,
  composeMoves,
  coveringMove,
  cssTransform,
  flatBox,
  frameOf,
  isStill,
  movedView,
  partView,
  stillCovers,
  transformBetween,
  viewForPart,
  type PictureMove,
  type Shown,
  type StageView,
} from "@/lib/visualizer/stageView";
import { drawFlat, flatOf, letGo, type FlatFigure } from "./flatFigure";
import { diagFlatWait } from "@/lib/diag/note";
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

/** The size the figure is drawn at for the share card, in CSS pixels: about the size it takes there. */
const CARD_FIGURE = { width: 480, height: 970 };

/** The closest the close-up goes: the zoom slider's top. */
const MOST_ZOOM = 8;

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
  /**
   * What the phone's stage has drawn — its view on a stage of its size. The
   * requested `view` gets there in two steps: the picture already drawn is
   * moved and scaled by the GPU at once (soft for a moment), then the new one
   * is drawn sharp once — see `transformBetween`. A stage that changes size,
   * the fabrics panel rising, goes the same way. `box` is the stage it was
   * drawn for, to the fraction of a pixel: the box it is drawn in keeps that
   * size until the new one is drawn, so nothing is laid out again before.
   */
  const [shown, setShown] = useState<(Shown & { box: { width: number; height: number } }) | null>(null);
  /**
   * The phone's stage is drawn at 2× pixels: on a 3× screen at two thirds of
   * its size, scaled up by the GPU — under half the pixels of filters and
   * masks to draw. A change to the figure made while zoomed in (a neckline,
   * at 2×) is drawn first at half that, at once — soft for a moment — and
   * sharp right after, as a zoom is. `quickFor` is the figure drawn quick.
   */
  const sharpScale = typeof window === "undefined" ? 1 : Math.min(1, 2 / (window.devicePixelRatio || 1));
  const [quickFor, setQuickFor] = useState<object | null>(null);
  const renderScale = subject !== "wardrobe" ? 1 : quickFor ? sharpScale / 2 : sharpScale;
  /** The box the phone's stage is drawn in: what is moved and scaled. */
  const moverRef = useRef<HTMLDivElement | null>(null);
  /** A pinch or a drag under way: the stage follows the fingers, nothing else moves it. */
  const gestureOn = useRef(false);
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
      setShown(null);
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
    // the phone's stage is drawn at a scale (see `renderScale`): its width on screen
    const stagePx = !isDesktop && shown ? shown.box.width : measuredPx;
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
            stagePx / frameFor(MOST_ZOOM, at, moved, viewport).w,
            Object.values(outfitFabrics).flatMap((regions) => Object.values(regions)),
          ]
        : [
            product.cmPerUnit,
            stagePx / (PRODUCT_CANVAS[0] / Math.max(1, zoom)),
            stagePx / (PRODUCT_CANVAS[0] / MOST_ZOOM),
            Object.values(partFabrics),
          ];
    return inView.some((f) => f !== undefined && zoomWouldShow(f, pxPerUnit / cmPerUnit, mostPxPerUnit / cmPerUnit));
  }, [measuredPx, shown, subject, zoom, focus, pan, viewport, outfitFabrics, product, partFabrics, isDesktop, view]);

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
    The picture on screen, while it moves (2026-12-31). The stage has drawn
    `shown`; `want` is where its picture is to be — a move from a view, the
    one a gesture started from or a step is going to. Every frame shows one
    whole picture: the drawn one, while moved it still covers the stage
    (zoomed in on); otherwise the flat picture of the whole figure
    (`flatFigure.ts`), the drawn one hidden — past the drawn picture's edges
    each layer stops at its own cut, and Safari showed that while it moved:
    the print ending in a straight line, a white skirt, the legs through it.
    The flat picture not drawn yet, the drawn one is held to what still
    covers the stage until it is. Still again, the sharp picture of the new
    view goes under the flat one, which goes once that has been painted: the
    sharp one swapped in all at once, nothing half drawn between.
  */
  const want = useRef<{ rel: Shown; t: PictureMove } | null>(null);
  /** What the stage has drawn, the stage's size and the scale it is drawn at — as of the last commit, for the moves that come between. */
  const drawnNow = useRef<{ shown: typeof shown; stage: { width: number; height: number } | null; scale: number }>({ shown: null, stage: null, scale: 1 });
  /** The figure the stage draws, as of the last commit. */
  const figureNow = useRef({ outfit: stageOutfit, fabrics: stageFabrics });
  const flat = useRef<FlatFigure | null>(null);
  const flatHost = useRef<HTMLDivElement | null>(null);
  /** The flat picture showing, the drawn one hidden — until a swap ends it. */
  const flatOn = useRef(false);
  /** A swap under way, by number: a move that comes first calls it off. */
  const swap = useRef(0);
  /** A move held for the flat picture: told to the diagnostic mode once. */
  const heldForFlat = useRef(false);
  useLayoutEffect(() => {
    drawnNow.current = { shown, stage: stageBox, scale: renderScale };
    figureNow.current = { outfit: stageOutfit, fabrics: stageFabrics };
  });
  const inkOf = (svg: SVGSVGElement) => getComputedStyle(svg).color;
  /** The stage drawn whole, at 1×, in CSS pixels a canvas unit: what the flat picture is drawn at. */
  const flatDensity = (s: NonNullable<typeof shown>) => {
    const f = frameOf(WHOLE_VIEW, s.viewport);
    return Math.round(Math.min(s.box.width / f.w, s.box.height / f.h) * 1000) / 1000;
  };
  /** The flat picture of the figure drawn now — or, while it shows, the one showing. */
  const flatNow = (): FlatFigure | null => {
    const f = flat.current;
    const svg = stageRef.current;
    if (!f || !svg) return null;
    return flatOn.current || flatOf(f, figureNow.current.outfit, figureNow.current.fabrics, inkOf(svg)) ? f : null;
  };
  /** The flat picture laid exactly over the figure drawn for `s`, in the pixels of the box it is drawn in. */
  const placeFlat = (s: NonNullable<typeof shown>) => {
    const f = flat.current;
    const host = flatHost.current;
    if (!f || !host) return;
    if (f.canvas.parentNode !== host) host.replaceChildren(f.canvas);
    const scale = drawnNow.current.scale;
    const b = flatBox(f.frame, s, { width: s.box.width * scale, height: s.box.height * scale });
    Object.assign(f.canvas.style, { position: "absolute", left: `${b.left}px`, top: `${b.top}px`, width: `${b.width}px`, height: `${b.height}px` });
  };
  /*
    Hidden, out of the layout too: a canvas bigger than the stage, merely
    hidden, still widens the box the GPU draws the stage in — zoomed in 8×,
    the box passed 16384 pixels a side and WebKit stopped drawing for minutes.
  */
  const showFlat = (on: boolean) => {
    flatOn.current = on;
    const host = flatHost.current;
    if (host) Object.assign(host.style, { visibility: on ? "visible" : "hidden", display: on ? "" : "none" });
  };
  const showLive = (on: boolean) => {
    const svg = stageRef.current;
    if (svg) svg.style.visibility = on ? "" : "hidden";
  };
  /**
   * Ask for the flat picture of the figure drawn now — in a quiet moment, or
   * `now` — unless one fine enough is in hand: a finer one is kept, as a
   * sheet opening shrinks the stage and closing it gives the room back.
   */
  const askFlat = (now: boolean) => {
    const svg = stageRef.current;
    const s = drawnNow.current.shown;
    if (isDesktop || !svg || !s) return;
    const { outfit: o, fabrics: fs } = figureNow.current;
    const ink = inkOf(svg);
    const density = flatDensity(s);
    const have = flat.current;
    if (have && flatOf(have, o, fs, ink) && have.density >= density * 0.85) return;
    void drawFlat({ outfit: o, fabrics: fs, ink, density, scale: Math.min(2, window.devicePixelRatio || 1) }, now).then((f) => {
      if (!f) return;
      const old = flat.current;
      flat.current = f;
      const d = drawnNow.current.shown;
      // the one showing replaced where it lies; any other laid by, out of sight, for the next move
      if (flatOn.current && d) placeFlat(d);
      else flatHost.current?.replaceChildren(f.canvas);
      if (old && old !== f) letGo(old.canvas);
      // a move held for it goes on
      placePicture();
    });
  };
  /** The picture put where `want` says, as one whole picture — see above. */
  const placePicture = () => {
    const { shown: s, stage, scale } = drawnNow.current;
    const mover = moverRef.current;
    if (!s || !mover) return;
    const w = want.current;
    let t = w ? composeMoves(w.t, transformBetween(s, w.rel)) : STILL;
    const room = stage ?? s.box;
    if (isStill(t)) t = STILL;
    else if (!flatOn.current && (s.view.zoom <= 1.001 || stillCovers(t, s.box, room))) {
      /*
        The drawn picture moved: the whole figure drawn, nothing of it is cut —
        as a sheet opening shrinks the stage and fits the figure in again, not
        the flat picture asked for at once over the sheet's own drawing; or
        zoomed in on, still covering the stage, nothing past its edges shows
      */
    } else if (flatNow()) {
      swap.current++;
      heldForFlat.current = false;
      placeFlat(s);
      showFlat(true);
      showLive(false);
    } else {
      /* the flat picture not drawn yet: the drawn one held to what still covers the stage, and the flat one asked for at once */
      t = coveringMove(t, s.box, room);
      askFlat(true);
      if (!heldForFlat.current) diagFlatWait();
      heldForFlat.current = true;
    }
    mover.style.transform = cssTransform({ ...t, k: t.k / scale });
    if (t !== STILL || !flatOn.current) return;
    /* still, the stage drawn at the view: the sharp picture under the flat one, which goes once that is painted */
    heldForFlat.current = false;
    placeFlat(s);
    showLive(true);
    const n = ++swap.current;
    requestAnimationFrame(() =>
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          if (swap.current === n && !gestureOn.current) showFlat(false);
        })
      )
    );
  };
  /** The picture to be moved by `t` from where it is drawn for `rel`. */
  const pictureTo = (rel: Shown, t: PictureMove) => {
    want.current = { rel, t };
    placePicture();
  };

  /*
    The phone's stage, moved by hand: one finger drags a close-up, two pinch.
    Either is shown as the GPU moving and scaling the picture already drawn —
    the box it is drawn in is a layer of its own — so it follows the fingers
    without a redraw; the stage is drawn again once, sharp, when they lift.
    Either is the viewer's own view, which the categories then leave alone
    (`stageView.ts`).
  */
  const fingers = useRef(new Map<number, [number, number]>());
  /* `moving`: past `MOVE_SLOP` — a touch that never got there was a tap, and moves nothing (2026-12-31) */
  const pinch = useRef<{ d0: number; m0: [number, number]; m1: [number, number]; k: number; moving: boolean } | null>(null);
  const slide = useRef<{ start: [number, number]; at: [number, number]; moving: boolean } | null>(null);
  /** The view a gesture started from: what is drawn. */
  const gestureFrom = useRef<Shown | null>(null);
  const stagePoint = (e: React.PointerEvent<HTMLElement>): [number, number] => {
    const r = e.currentTarget.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  /* the controls floating on the stage take their own taps */
  const onControl = (e: React.PointerEvent) => !!(e.target as Element).closest?.("button, a, input, [role=group], [role=menu]");
  /* where the gesture leaves the view: drawn there sharp once — see the transition below */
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
        ? movedView(from.view, from.viewport, pz.m0, pz.m1, pz.k)
        : null
      : sl && sl.moving && (sl.at[0] !== sl.start[0] || sl.at[1] !== sl.start[1])
        ? movedView(from.view, from.viewport, sl.start, sl.at, 1)
        : null;
    if (next) setView(next);
    else pictureTo(from, STILL);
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
    if (!shown) return;
    const base = viewport && stageBox ? { view, viewport, box: stageBox } : shown;
    if (fingers.current.size === 2) {
      const [a, b] = [...fingers.current.values()];
      const m: [number, number] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      gestureOn.current = true;
      // a step to a new view still under way: the gesture starts from where it was going
      if (base.view !== shown.view || base.viewport !== shown.viewport) setShown(base);
      gestureFrom.current = base;
      pinch.current = { d0: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, m0: m, m1: m, k: 1, moving: false };
      slide.current = null;
    } else if (fingers.current.size === 1 && view.zoom > 1.001) {
      gestureOn.current = true;
      if (base.view !== shown.view || base.viewport !== shown.viewport) setShown(base);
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
      // no closer than the closest zoom, no further out than the whole figure
      const k = Math.min(MOST_ZOOM / from.view.zoom, Math.max(1 / from.view.zoom, Math.hypot(a[0] - b[0], a[1] - b[1]) / pz.d0));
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
    The step to a new view — or to a new size of stage: the picture already
    drawn moved and scaled there at once by the GPU, and once that frame is on
    screen, the new view drawn sharp. Nothing waits on it: the panel answers
    first, then the soft picture, then the sharp one.
  */
  useLayoutEffect(() => {
    if (isDesktop || !isOpen || !viewport || !stageBox) return;
    if (!shown) {
      setShown({ view, viewport, box: stageBox });
      return;
    }
    if (gestureOn.current) return;
    if (shown.view === view && shown.viewport === viewport) {
      // where it should be: a stage a fraction of a pixel taller or shorter only resizes the box with it
      if (shown.box.width !== stageBox.width || shown.box.height !== stageBox.height) setShown({ ...shown, box: stageBox });
      return;
    }
    pictureTo({ view, viewport }, STILL);
    let live = true;
    requestAnimationFrame(() =>
      setTimeout(() => {
        if (live) startTransition(() => setShown({ view, viewport, box: stageBox }));
      }, 0)
    );
    return () => {
      live = false;
    };
  }, [isDesktop, isOpen, view, viewport, stageBox, shown]);

  /*
    The new view drawn, or the box drawn at another scale: the picture put
    where it is wanted again — back where it belongs, the sharp one swapped
    in; or, a step or a gesture still under way, where its soft one goes.
  */
  useLayoutEffect(() => {
    if (!shown) return;
    placePicture();
    // the drawn view and the scale it is drawn at; a step to a new view sets its own soft picture
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, renderScale]);

  /*
    A new figure while zoomed in: drawn quick, in the frame it arrives in —
    set before the browser paints — then sharp once that frame is on screen.
  */
  const lastFigure = useRef<{ outfit: unknown; fabrics: unknown } | null>(null);
  useLayoutEffect(() => {
    const was = lastFigure.current;
    lastFigure.current = { outfit: stageOutfit, fabrics: stageFabrics };
    if (!was || isDesktop || !shown || shown.view.zoom <= 1.001) return;
    if (was.outfit !== stageOutfit || was.fabrics !== stageFabrics) setQuickFor({});
    // only a new figure
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stageOutfit, stageFabrics]);
  useEffect(() => {
    if (!quickFor) return;
    let live = true;
    requestAnimationFrame(() =>
      setTimeout(() => {
        if (live) startTransition(() => setQuickFor(null));
      }, 0)
    );
    return () => {
      live = false;
    };
  }, [quickFor]);

  /*
    The phone's stage has drawn the design as it is now, at the view asked
    for: no new view, no sharp picture and no deferred design still to come.
    The timed words on the stage wait for it: the undo toast and the pinch
    hint (see MobileLayout), and the note below.
  */
  const figureDrawn = !!shown && shown.view === view && shown.viewport === viewport && !quickFor && stageOutfit === outfit && stageFabrics === outfitFabrics;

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
    The flat picture the phone's stage moves, drawn again for each new
    figure, theme or size of stage — once the figure is zoomed in on, the
    only time a move needs it (the whole figure is not dragged, and a zoom in
    moves the drawn one); in a quiet moment once the phone's other pictures
    are drawn (`flatFigure.ts`) — and let go with the visualizer. Asked for
    as it opened, it held up the pressed look's picture when «التصميم» opened
    with it: 0.6 s after the tap became 1.6–2.3 s.
  */
  const flatDensityNow = !isDesktop && shown ? flatDensity(shown) : 0;
  const zoomedIn = view.zoom > 1.001;
  useEffect(() => {
    if (isDesktop || !isOpen || !flatDensityNow || !zoomedIn) return;
    askFlat(false);
    // the figure as drawn, the theme and the stage's size: what the flat picture is of — once zoomed in on
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDesktop, isOpen, stageOutfit, stageFabrics, dark, flatDensityNow, zoomedIn]);
  useEffect(() => {
    if (isOpen && !isDesktop) return;
    if (flat.current) letGo(flat.current.canvas);
    flat.current = null;
    flatOn.current = false;
    want.current = null;
  }, [isOpen, isDesktop]);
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
    <div>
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
    setView((v) => viewForPart(v, tab === "fabrics" ? null : partView(catNow ?? "", outfit.bodyType, ownFocus)));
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
    `chooseTarget` — lit at once (`TapGlow`). With no sheet open it only
    points (2026-12-26): the part stays lit while MobileLayout's bubble names
    it (`held`), and goes when that does (`releaseGlow`); with a sheet open
    it switches the sheet, and the glow comes and goes in a second.
  */
  const tapRef = useRef<StageTap | null>(null);
  const [glow, setGlow] = useState<(TapTarget["glow"] & { n: number; held: boolean }) | null>(null);
  /* a glow not held goes when its second is over (`onDone`) — or after 3 s, if that never comes */
  useEffect(() => {
    if (!glow || glow.held) return;
    const id = setTimeout(() => setGlow(null), 3000);
    return () => clearTimeout(id);
  }, [glow]);
  const releaseGlow = () => setGlow((g) => (g && g.held ? { ...g, held: false } : g));
  const fabricOf = (l: { en: string; ar: string }) => pick({ en: `${l.en} fabric`, ar: `قماش ${l.ar}` });
  /* the part's name, and the region of cloth it is cut in — what its bubble's «القماش» changes */
  const describe = (target: TapTarget, hit: StageHit): Pick<TapPoint, "name" | "cloth"> => {
    if (target.open.kind === "skin" || !target.garmentId) return { name: pick({ en: "Skin", ar: "البشرة" }), cloth: null };
    const g = garmentById(target.garmentId);
    const entry = worn.find((e) => e.garment.id === target.garmentId);
    if (!g || !entry) return { name: "", cloth: null };
    const regions = regionsOf(g, entry.worn) as string[];
    const own = hit.layer && hit.layer !== "cloth" ? LAYER_REGION[hit.layer] : undefined;
    const region = hit.region && regions.includes(hit.region) ? hit.region : own && regions.includes(own) ? own : regions[0];
    const label = (r: string) => (regions.length > 1 ? regionLabel(r as FabricRegionId) : g.name);
    const cloth = region ? { region, label: fabricOf(label(region)) } : null;
    const first = target.open.kind === "part" ? target.open.ids[0] : undefined;
    const name =
      target.open.kind === "custom"
        ? pick(g.name)
        : first === "sleeve"
          ? pick(regionLabel("sleeve"))
          : first === "skirt"
            ? regions.includes("bottom")
              ? pick({ en: "Skirt", ar: "التنورة" })
              : pick(g.name)
            : first === "neckline"
              ? regions.includes("top")
                ? pick(regionLabel("top"))
                : pick(g.name)
              : hit.region === "placket"
                ? pick(regionLabel("placket"))
                : own
                  ? pick(regionLabel(own as FabricRegionId))
                  : first === "buttons"
                    ? pick({ en: "Buttons", ar: "الأزرار" })
                    : pick(g.name);
    return { name, cloth };
  };
  /* a tap read while the flat picture shows: the drawn figure answers it, shown for that moment only — never painted so */
  const withLive = <T,>(read: () => T): T => {
    const svg = stageRef.current;
    if (!svg || svg.style.visibility !== "hidden") return read();
    svg.style.visibility = "";
    try {
      return read();
    } finally {
      svg.style.visibility = "hidden";
    }
  };
  const tapAt = (cx: number, cy: number, held: boolean): TapPoint | null => {
    const probe = tapRef.current;
    if (!probe) return null;
    const found: { target: TapTarget; px: number; size: number; hit: StageHit; x: number; y: number }[] = [];
    const look = (px: number, x: number, y: number) => {
      const hit = withLive(() => probe(x, y));
      const target = tapTarget(hit, hit?.garmentId ? garmentById(hit.garmentId) : undefined);
      if (!hit || !target) return;
      /* how big the part shows: a sleeve, the arm's width; a collar, a tie, a belt, a placket, its own drawing */
      const own = () => {
        const part = hit.layer && hit.layer !== "cloth" ? `[data-layer="${hit.layer}"]` : `[data-region="${hit.region}"]`;
        const box = document.querySelector(`[data-garment="${hit.garmentId}"] ${part}`)?.getBoundingClientRect();
        return box ? Math.min(box.width, box.height) : Infinity;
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
    setGlow((g) => ({ ...target.glow, n: (g?.n ?? 0) + 1, held }));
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
      const hit = withLive(() => probe(x, y, true));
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

  if (!isOpen) return null;

  if (!isDesktop) {
    return (
      <div role="dialog" aria-modal="true" aria-label={t("viz.title")} dir={dir} className="fixed inset-0 z-[100] h-[100dvh] animate-fade-in bg-background">
        <PublishDesign line={designLine} />
        <MobileLayout
          stage={
            <MannequinStage
              ref={stageRef}
              outfit={stageOutfit}
              fabrics={stageFabrics}
              zoom={shown?.view.zoom ?? 1}
              focus={shown?.view.centre ?? undefined}
              viewport={shown?.viewport ?? null}
              shownWidth={shown?.box.width}
              sharpWidth={shown ? shown.box.width * sharpScale : undefined}
              className={cn("absolute inset-0 z-10 h-full w-full text-foreground", !shown && "invisible")}
              tapParts
              tapRef={tapRef}
            />
          }
          glow={
            glow && shown ? (
              <TapGlow
                key={glow.n}
                onDone={() => setGlow((g) => (g && g.n === glow.n ? null : g))}
                pieces={glow.pieces}
                clip={glow.clip}
                cut={glow.cut}
                over={glow.over}
                plus={glow.plus}
                held={glow.held}
                body={stageOutfit.bodyType}
                viewBox={frameFor(shown.view.zoom ?? 1, shown.view.centre ?? undefined, undefined, shown.viewport ?? null).viewBox}
                className="absolute inset-0 z-20 h-full w-full"
              />
            ) : null
          }
          flat={<div ref={flatHost} aria-hidden className="pointer-events-none absolute left-0 top-0 z-[15]" style={{ visibility: "hidden", display: "none" }} />}
          tapAt={tapAt}
          tapCovers={tapCovers}
          releaseGlow={releaseGlow}
          onPartCloth={partClothOf}
          editingId={cuttingEntry?.garment.id}
          zoomed={(shown?.view.zoom ?? 1) > 1.01}
          setStageEl={setStageEl}
          moverRef={moverRef}
          moverSize={shown ? shown.box : null}
          moverScale={renderScale}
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
                onPointerDown={onDragStart}
                onPointerMove={onDragMove}
                onPointerUp={onDragEnd}
                onPointerCancel={onDragEnd}
                className={cn(
                  // The whole stage, not a box the figure's shape: see `viewport`.
                  "absolute inset-0 z-10 h-full w-full text-foreground drop-shadow-[0_24px_48px_rgba(27,23,20,0.22)]",
                  // Held back until the stage is measured, so it opens where it stays.
                  !viewport && "invisible",
                  // `touch-none` so a drag on a phone moves the close-up
                  // instead of scrolling the sheet out from under it.
                  pannable && "cursor-grab touch-none active:cursor-grabbing"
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
                <div className="pointer-events-auto flex max-w-full flex-col items-center gap-1.5 rounded-2xl border border-border/60 bg-card/85 px-3 py-2 shadow-soft backdrop-blur sm:px-4 sm:py-2.5">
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
                  {rowsOf(cutRows)}
                </>
              ) : tab === "extras" ? (
                <>
                  {editing}
                  {extraRows.length > 0 ? rowsOf(extraRows) : <RowHint>{t("viz.noExtras")}</RowHint>}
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


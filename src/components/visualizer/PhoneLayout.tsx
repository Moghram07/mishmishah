"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Expand,
  Loader2,
  Maximize2,
  MessageCircle,
  MoreHorizontal,
  Move,
  Palette,
  Redo2,
  RotateCcw,
  Ruler,
  Scissors,
  Share,
  Sparkles,
  Undo2,
  X,
  ZoomIn,
} from "lucide-react";
import { useI18n } from "@/lib/i18n/I18nProvider";
import { FeedbackEmail, FeedbackLink } from "@/components/feedback/Feedback";
import { cn } from "@/lib/utils/cn";
import { BodyButton, type PanelTab } from "./PanelControls";

/**
 * The visualizer on a phone, and on a tablet held upright — anything under
 * 1024 px wide; desktop keeps its own layout untouched.
 *
 * The figure stays in view at the top, over half the screen, with few
 * controls floating on it: the mannequin, closing, «المزيد» — which holds
 * sharing, the whole screen, starting again, the true size and the beta —
 * the skin tone and the close-up; undo, and sharing on the figure, once
 * something has changed. Under it, one choice at a time: the categories as
 * words, one row of picture cards for the one chosen — tap one and the
 * figure changes — and the three groups as tabs at the bottom, where a
 * thumb is. Nothing in the panel scrolls up and down; a row of cards scrolls
 * sideways, from the right in Arabic. Every target is at least 44 px.
 *
 * A visitor's first time here also shows what the picture is — the true
 * size — the beta, the skin tone's name, and a line under the cards; from
 * the next time on they are in «المزيد», or not needed.
 */

export interface PhoneCard {
  id: string;
  label: string;
  active: boolean;
  onPick: () => void;
  /** A still of the option, or a drawing of it; without one the card shows its name alone. */
  picture?: { src: string } | { node: React.ReactNode };
}

export interface PhoneChoices {
  label: string;
  choices: { id: string; label: string }[];
  /** One pressed, or — for choices that each go on or off, the stripes' edges — any. */
  active: string | string[];
  onPick: (id: string) => void;
}

export interface PhoneCategory {
  /** The part it is about: what the stage zooms to (`stageView.ts`). */
  id: string;
  label: string;
  /** Picture cards — or, for two to four words, `main` instead. */
  cards?: PhoneCard[];
  main?: PhoneChoices;
  /** The second choice that goes with it: a sleeve's length, where a bow is tied. */
  follow?: PhoneChoices;
  /** Said under the cards when there is no second choice — on a visitor's first time here. */
  hint?: string;
}

/**
 * Starting again, in «المزيد»: hard to do by mistake — a tap asks for a
 * second, «تأكيد», before anything is cleared, and even then it is one step
 * undo takes back.
 */
export interface PhoneReset {
  label: string;
  confirm: string;
  cancel: string;
  onConfirm: () => void;
}

interface Props {
  title: string;
  /** The stage: the figure, and what it is measured and moved by. */
  stage: React.ReactNode;
  setStageEl: (el: HTMLDivElement | null) => void;
  /**
   * The box the figure is drawn in: a layer of its own, which the GPU moves
   * and scales — a pinch, a drag, a step to a new view — without a redraw.
   * Sized to what is drawn, so a stage that changes size does not redraw it
   * until the new one is drawn sharp.
   */
  moverRef: React.Ref<HTMLDivElement>;
  moverSize: { width: number; height: number } | null;
  /** What the box is drawn at, of its size on screen: two thirds is 2× pixels on a 3× phone — see `FabricVisualizer`. */
  moverScale: number;
  gestures: {
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => void;
    onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => void;
    onPointerUp: (e: React.PointerEvent<HTMLDivElement>) => void;
    onPointerCancel: (e: React.PointerEvent<HTMLDivElement>) => void;
  };
  zoom: number;
  /** A stage too narrow for the way back to sit between the round buttons: it goes above them. */
  narrow: boolean;
  onZoom: () => void;
  onWhole: () => void;
  note: "trueScale" | "zoomToSee" | "drag";
  body: { label: string; bodies: { id: string; label: string }[]; active: string; onPick: (id: string) => void } | null;
  skin: { label: string; tones: { id: string; label: string; color: string }[]; active: string; onPick: (id: string) => void } | null;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  /**
   * Shares a picture of the design — the figure, and each part's fabric —
   * with a line and the link to the design, through the phone's share sheet.
   */
  share: () => void;
  /**
   * Sharing's sign fits beside «المزيد» without moving the figure — not on
   * an SE, a 360 px phone or held sideways: there sharing stays in
   * «المزيد», its sign out only for the second tap Safari can ask for.
   */
  shareRoom: boolean;
  /** The note asks for a second tap of «مشاركة»: Safari let the moment of the first one pass. */
  shareAgain: boolean;
  exporting: boolean;
  /** A note on the stage — a sent design opened, a picture ready to share — and the way to put it away. */
  notice: { text: string; onClose: () => void } | null;
  close: () => void;
  /**
   * The figure on the whole screen: the panel and every control but the
   * close-up's put away, and a way back in the top corner — see `full` in
   * the visualizer, which also takes the phone's back swipe there.
   */
  full: boolean;
  onFull: () => void;
  onBack: () => void;
  reset: PhoneReset | null;
  /** A visitor's first time here — see `useFirstVisit`; given, for a test, it is taken as it is. */
  firstVisit?: boolean;
  /** The panel. */
  tabs: { id: PanelTab; label: string }[];
  tab: PanelTab;
  onTab: (tab: PanelTab) => void;
  categories: PhoneCategory[];
  category: string | undefined;
  onCategory: (id: string) => void;
  /** Which garment the categories are for, when more than one is worn. */
  editing: PhoneChoices | null;
  next: { label: string; go: () => void } | null;
  /** Said when the group has nothing to offer the garment. */
  empty?: string;
  /** The fabrics group: `PhoneFabrics`. */
  fabrics: React.ReactNode;
}

const TAB_ICONS: Record<PanelTab, React.ReactNode> = {
  cut: <Scissors className="h-5 w-5" />,
  extras: <Sparkles className="h-5 w-5" />,
  fabrics: <Palette className="h-5 w-5" />,
};

/** A round button floating on the stage, a finger's size. */
const FLOAT =
  "btn-focus pointer-events-auto inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-border/60 bg-card/90 text-foreground shadow-soft hover:bg-card disabled:text-foreground/25";

/** Kept since a first visit opened the skin tones: a visitor who has it has been here before. */
const SKIN_SEEN = "mishmishah:skin-tones-seen";
/** The visualizer has opened on this phone before. */
const VIZ_SEEN = "mishmishah:viz-seen";

/**
 * Whether the visualizer is opening on this phone for the first time: read as
 * it opens and remembered from then on, so the whole of that first time is
 * the first visit. A visitor from before this was kept, who saw the skin
 * tones open, has been here.
 */
export function useFirstVisit(): boolean {
  const [first] = useState(() => {
    try {
      return !localStorage.getItem(VIZ_SEEN) && !localStorage.getItem(SKIN_SEEN);
    } catch {
      return false; // nothing can be kept: shown as for a visitor who has been here
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(VIZ_SEEN, "1");
    } catch {
      // nothing can be kept
    }
  }, []);
  return first;
}

export function PhoneLayout(p: Props) {
  const { t, dir } = useI18n();
  const Forward = dir === "rtl" ? ChevronLeft : ChevronRight;
  const Back = dir === "rtl" ? ChevronRight : ChevronLeft;
  const zoomed = p.zoom > 1.001;
  const firstHere = useFirstVisit();
  const first = p.firstVisit ?? firstHere;
  /* something has changed since it opened: from then on undo, and sharing on the figure, keep their places */
  const [changed, setChanged] = useState(p.canUndo);
  useEffect(() => {
    if (p.canUndo) setChanged(true);
  }, [p.canUndo]);
  /* …and sharing, once a share has begun from «المزيد»: a note asking for a second tap of «مشاركة» finds it in view */
  const [shared, setShared] = useState(p.exporting);
  useEffect(() => {
    if (p.exporting) setShared(true);
  }, [p.exporting]);
  /*
    Where it fits without moving the figure, the sign sits beside «المزيد»
    from then on. Where it doesn't (an SE, a 360 px phone, held sideways),
    sharing stays in «المزيد», and the sign comes out under the row only
    while the note asks for the second tap.
  */
  const signOnRow = p.shareRoom && (changed || shared);
  const signUnder = !p.shareRoom && p.shareAgain;

  return (
    <div className="flex h-full w-full flex-col bg-background land:flex-row">
      {/* the stage: the figure, always in view */}
      <div
        ref={p.setStageEl}
        {...p.gestures}
        data-phone-stage
        className="relative min-h-0 flex-1 touch-none select-none overflow-hidden bg-gradient-to-b from-muted/40 to-background"
      >
        <div className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-apricot-radial" />
        <div
          ref={p.moverRef}
          className="absolute left-0 top-0 will-change-transform"
          style={{
            width: p.moverSize ? `${p.moverSize.width * p.moverScale}px` : "100%",
            height: p.moverSize ? `${p.moverSize.height * p.moverScale}px` : "100%",
            transformOrigin: "0 0",
            // the figure's shadow, sized for the box's own scale so it falls on screen as it always has
            filter: `drop-shadow(0 ${24 * p.moverScale}px ${48 * p.moverScale}px rgba(27,23,20,0.22))`,
          }}
        >
          {p.stage}
        </div>

        <div className="pointer-events-none absolute inset-0 z-20">
          {/*
            On the whole screen, top, at the start: the way back, said in
            words, and sharing beside it — the design seen big is the moment
            to send it.
          */}
          {p.full && (
            <div className="absolute start-3 top-3 flex gap-2">
              <button
                onClick={p.onBack}
                className="btn-focus pointer-events-auto inline-flex h-11 shrink-0 items-center gap-1 rounded-full border border-border/60 bg-card/90 pe-4 ps-2.5 text-sm font-semibold text-foreground shadow-soft hover:bg-card"
              >
                <Back className="h-5 w-5" />
                {t("viz.back")}
              </button>
              <ShareButton onClick={p.share} busy={p.exporting} />
            </div>
          )}

          {/*
            top, at the start: which mannequin; under it what the picture is —
            the true size on a first visit (after that it is in «المزيد»),
            and a close-up's hint whenever it applies
          */}
          <div className={cn("absolute start-3 top-3 flex flex-col items-start gap-2", p.full && "hidden")}>
            {p.body && (
              <div data-top-row className="pointer-events-auto">
                <BodyButton large label={p.body.label} bodies={p.body.bodies} active={p.body.active} onPick={p.body.onPick} />
              </div>
            )}
            {(p.note !== "trueScale" || first) && (
            <span className="inline-flex h-7 max-w-[11rem] items-center gap-1.5 whitespace-nowrap rounded-full bg-card/85 px-2.5 text-[11px] font-medium text-muted-foreground shadow-soft">
              {p.note === "zoomToSee" ? (
                <ZoomIn className="h-3.5 w-3.5 shrink-0 text-apricot-500" />
              ) : p.note === "drag" ? (
                <Move className="h-3.5 w-3.5 shrink-0 text-apricot-500" />
              ) : (
                <Ruler className="h-3.5 w-3.5 shrink-0 text-apricot-500" />
              )}
              <span className="truncate">
                {t(p.note === "zoomToSee" ? "viz.zoomToSee" : p.note === "drag" ? "viz.drag" : "viz.trueScaleShort")}
              </span>
            </span>
            )}
          </div>

          {/*
            top, at the end: closing, in the corner; «المزيد» beside it, with
            everything else; sharing beside that once there is something to
            share, where it fits without moving the figure — its sign alone
            (in words it reached over the head); where it doesn't, under the
            row for the second tap only; and on a first visit, the beta under
            them
          */}
          <div className={cn("absolute end-3 top-3 flex flex-col items-end gap-2", p.full && "hidden")}>
            {/*
              the top row's controls, at either end, `data-top-row`: the
              figure's head stays clear of them — see `editorTop`. Sharing's
              sign is not one of them: it only goes where it moves nothing.
            */}
            <div className="flex gap-2">
              {signOnRow && <ShareSign onClick={p.share} busy={p.exporting} />}
              <MoreMenu share={p.share} exporting={p.exporting} onFull={p.onFull} reset={p.reset} />
              <button data-top-row onClick={p.close} aria-label={t("viz.close")} title={t("viz.close")} className={FLOAT}>
                <X className="h-5 w-5" />
              </button>
            </div>
            {signUnder && <ShareSign onClick={p.share} busy={p.exporting} />}
            {first && <BetaButton />}
          </div>

          {/*
            A note: above undo, which it may name — or, on the whole screen,
            under the top row; above the way back to the whole figure when
            that sits over the round buttons.
          */}
          {p.notice && (
            <div className={cn("absolute inset-x-3 flex", p.full ? "top-[64px]" : zoomed && p.narrow ? "bottom-[120px]" : "bottom-[64px]")}>
              <StageNote {...p.notice} />
            </div>
          )}

          {/* bottom, at the start: undo, once something has changed; redo beside it, once something is undone */}
          {changed && (
            <div className={cn("absolute bottom-3 start-3 flex gap-2", p.full && "hidden")}>
              <button onClick={p.undo} disabled={!p.canUndo} aria-label={t("viz.undo")} title={t("viz.undo")} className={FLOAT}>
                <Undo2 className="h-5 w-5 rtl:-scale-x-100" />
              </button>
              {p.canRedo && (
                <button onClick={p.redo} aria-label={t("viz.redo")} title={t("viz.redo")} className={FLOAT}>
                  <Redo2 className="h-5 w-5 rtl:-scale-x-100" />
                </button>
              )}
            </div>
          )}

          {/* bottom, in the middle: the way back to the whole figure, whenever it is not all in view */}
          {zoomed && (
            <div className={cn("absolute inset-x-0 flex justify-center", p.narrow ? "bottom-[64px]" : "bottom-3")}>
              <button
                onClick={p.onWhole}
                className="btn-focus pointer-events-auto inline-flex h-11 items-center gap-2 rounded-full bg-foreground/90 px-4 text-sm font-semibold text-background shadow-lift"
              >
                <Maximize2 className="h-4 w-4" />
                {t("viz.wholeFigure")}
              </button>
            </div>
          )}

          {/* bottom, at the end: the skin tone, and the close-up */}
          <div className="absolute bottom-3 end-3 flex gap-2">
            {p.skin && !p.full && <SkinButton {...p.skin} named={first} />}
            <button onClick={p.onZoom} aria-label={`${t("viz.zoom")}: ${zoomLabel(p.zoom)}`} title={t("viz.zoom")} className={cn(FLOAT, "text-xs font-bold tabular-nums")}>
              {/* «2×», never «×2»: a number and its sign read left to right in Arabic too */}
              <span dir="ltr">{zoomLabel(p.zoom)}</span>
            </button>
          </div>
        </div>
      </div>

      {/* the panel: one choice at a time, the groups at the bottom */}
      <section
        aria-label={p.title}
        className={cn(
          "flex shrink-0 flex-col border-t border-border bg-card land:h-auto land:w-[56%] land:border-s land:border-t-0",
          // the fabrics rise to two-thirds of the screen; the figure stays in view above them
          p.tab === "fabrics" && "h-[66.7%]",
          // on the whole screen, put away: the stage grows into its place
          p.full && "hidden land:hidden"
        )}
      >
        <div
          role="tabpanel"
          id={`viz-panel-${p.tab}`}
          aria-labelledby={`viz-tab-${p.tab}`}
          className={cn("flex flex-col land:min-h-0 land:flex-1", p.tab === "fabrics" ? "min-h-0 flex-1" : "h-[236px] shrink-0")}
        >
          {p.tab === "fabrics" ? (
            p.fabrics
          ) : (
            <>
              <CategoryRow {...p} />
              <CategoryBody category={p.categories.find((c) => c.id === p.category)} empty={p.empty} next={p.next} Forward={Forward} first={first} />
            </>
          )}
        </div>
        <nav
          role="tablist"
          aria-label={p.title}
          className="grid shrink-0 grid-cols-3 border-t border-border bg-background"
          style={{ height: "calc(58px + env(safe-area-inset-bottom, 0px))", paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
        >
          {p.tabs.map((tab) => {
            const on = tab.id === p.tab;
            return (
              <button
                key={tab.id}
                role="tab"
                id={`viz-tab-${tab.id}`}
                aria-selected={on}
                aria-controls={`viz-panel-${tab.id}`}
                onClick={() => p.onTab(tab.id)}
                className={cn(
                  "btn-focus flex flex-col items-center justify-center gap-0.5 text-[12px] font-semibold",
                  on ? "text-apricot-600 dark:text-apricot-400" : "text-muted-foreground hover:text-foreground"
                )}
              >
                <span className={cn("inline-flex h-7 w-12 items-center justify-center rounded-full", on && "bg-apricot-500/15")}>
                  {TAB_ICONS[tab.id]}
                </span>
                {tab.label}
              </button>
            );
          })}
        </nav>
      </section>
    </div>
  );
}

/** Sharing, said in words, with the share sign a phone uses — not left to an arrow. */
function ShareButton({ onClick, busy }: { onClick: () => void; busy: boolean }) {
  const { t } = useI18n();
  return (
    <button
      onClick={onClick}
      disabled={busy}
      className="btn-focus pointer-events-auto inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full border border-border/60 bg-card/90 px-3.5 text-sm font-semibold text-foreground shadow-soft hover:bg-card disabled:text-foreground/40"
    >
      {busy ? <Loader2 className="h-[18px] w-[18px] animate-spin" /> : <Share className="h-[18px] w-[18px]" />}
      {t("viz.share")}
    </button>
  );
}

/** Sharing on the figure, once there is something to share: the share sign a phone uses, «مشاركة» read out. */
function ShareSign({ onClick, busy }: { onClick: () => void; busy: boolean }) {
  const { t } = useI18n();
  return (
    <button onClick={onClick} disabled={busy} aria-label={t("viz.share")} title={t("viz.share")} className={FLOAT}>
      {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Share className="h-5 w-5" />}
    </button>
  );
}

/**
 * «المزيد»: what the figure no longer carries. Opened under its button, its
 * end on the stage's end — over the panel too, where it reaches it; a tap
 * anywhere else, or Escape, closes it.
 */
function MoreMenu({ share, exporting, onFull, reset }: { share: () => void; exporting: boolean; onFull: () => void; reset: PhoneReset | null }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState<React.CSSProperties | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  // measured as it opens, upright or held sideways: the stage clips what it holds, so the menu is placed on the screen
  useLayoutEffect(() => {
    if (!open || !button.current) return;
    const b = button.current.getBoundingClientRect();
    const stage = button.current.closest("[data-phone-stage]")?.getBoundingClientRect() ?? { left: 0, right: window.innerWidth };
    const rtl = getComputedStyle(button.current).direction === "rtl";
    setPlace({
      top: b.bottom + 8,
      insetInlineEnd: rtl ? stage.left + 12 : window.innerWidth - stage.right + 12,
      maxHeight: window.innerHeight - b.bottom - 20,
    });
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      /* the menu alone: the visualizer, which closes on Escape from the window, stays open */
      e.stopPropagation();
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("pointerdown", away, true);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", away, true);
      document.removeEventListener("keydown", key);
    };
  }, [open]);
  return (
    <div ref={box} data-top-row="more" className="pointer-events-auto relative">
      <button
        ref={button}
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={t("viz.more")}
        title={t("viz.more")}
        className={FLOAT}
      >
        <MoreHorizontal className="h-5 w-5" />
      </button>
      {open && place && (
        <MoreItems
          style={place}
          exporting={exporting}
          onShare={() => {
            setOpen(false);
            share();
          }}
          onFull={() => {
            setOpen(false);
            onFull();
          }}
          reset={reset && { ...reset, onConfirm: () => (setOpen(false), reset.onConfirm()) }}
        />
      )}
    </div>
  );
}

/**
 * What «المزيد» holds: sharing; the figure on the whole screen; starting
 * again, which asks first; what the picture is — the true size; and the beta,
 * with the way to send feedback behind it.
 */
export function MoreItems({
  style,
  exporting,
  onShare,
  onFull,
  reset,
}: {
  style?: React.CSSProperties;
  exporting: boolean;
  onShare: () => void;
  onFull: () => void;
  reset: PhoneReset | null;
}) {
  const { t } = useI18n();
  const [asking, setAsking] = useState(false);
  const [beta, setBeta] = useState(false);
  return (
    <div
      role="menu"
      aria-label={t("viz.more")}
      style={style}
      className="fixed z-40 w-[17rem] max-w-[calc(100vw-1.5rem)] overflow-y-auto overscroll-contain rounded-2xl border border-border bg-card p-1.5 text-start shadow-lift"
    >
      <MenuItem icon={exporting ? <Loader2 className="h-5 w-5 animate-spin" /> : <Share className="h-5 w-5" />} label={t("viz.share")} disabled={exporting} onClick={onShare} />
      <MenuItem icon={<Expand className="h-5 w-5" />} label={t("viz.fullScreen")} onClick={onFull} />
      {reset &&
        (asking ? (
          <div role="group" aria-label={reset.label} className="flex gap-1.5 p-1">
            <button
              role="menuitem"
              onClick={() => {
                setAsking(false);
                reset.onConfirm();
              }}
              className="btn-focus inline-flex h-11 flex-1 items-center justify-center gap-1.5 rounded-full bg-apricot-500 px-3 text-sm font-semibold text-white"
            >
              <RotateCcw className="h-4 w-4" />
              {reset.confirm}
            </button>
            <button role="menuitem" onClick={() => setAsking(false)} className="btn-focus h-11 flex-1 rounded-full border border-border bg-background px-3 text-sm font-semibold text-foreground">
              {reset.cancel}
            </button>
          </div>
        ) : (
          <MenuItem icon={<RotateCcw className="h-5 w-5" />} label={reset.label} onClick={() => setAsking(true)} />
        ))}
      <div role="separator" className="mx-2 my-1 h-px bg-border" />
      <div className="flex items-start gap-3 px-3 py-2.5">
        <Ruler className="mt-0.5 h-5 w-5 shrink-0 text-apricot-500" />
        <span className="min-w-0">
          <span className="block text-[15px] font-semibold leading-snug text-foreground">{t("viz.trueScaleShort")}</span>
          <span className="block text-xs leading-snug text-muted-foreground">{t("viz.trueScaleLine")}</span>
        </span>
      </div>
      {beta ? (
        <div className="px-3 pb-2 pt-1">
          <BetaBox />
        </div>
      ) : (
        <MenuItem icon={<MessageCircle className="h-5 w-5" />} label={`${t("common.beta")} · ${t("feedback.send")}`} onClick={() => setBeta(true)} />
      )}
    </div>
  );
}

function MenuItem({ icon, label, onClick, disabled }: { icon: React.ReactNode; label: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      role="menuitem"
      onClick={onClick}
      disabled={disabled}
      className="btn-focus flex h-12 w-full items-center gap-3 rounded-xl px-3 text-start text-[15px] font-semibold text-foreground hover:bg-muted/70 disabled:text-foreground/40"
    >
      <span className="shrink-0 text-apricot-500">{icon}</span>
      {label}
    </button>
  );
}

/** A short note on the stage, read out as it comes, with a way to put it away. */
export function StageNote({ text, onClose }: { text: string; onClose: () => void }) {
  const { t } = useI18n();
  return (
    <div role="status" className="pointer-events-auto flex max-w-sm items-start gap-1 rounded-2xl border border-border/60 bg-card/95 pe-1 ps-3.5 text-[13px] font-medium leading-snug text-foreground shadow-lift">
      <p className="py-3">{text}</p>
      <button onClick={onClose} aria-label={t("viz.close")} title={t("viz.close")} className="btn-focus inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:text-foreground">
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}

const zoomLabel = (zoom: number) => `${Math.round(zoom * 10) / 10}×`;

/**
 * The categories: the garment being edited first, when there is a choice of
 * one; then each part — as words, the one chosen underlined, so the cards
 * under them are the one row of boxes.
 */
function CategoryRow({ categories, category, onCategory, editing }: Props) {
  const row = useRef<HTMLDivElement>(null);
  // the chosen one in view: «التالي» can choose one off the edge
  useLayoutEffect(() => {
    const el = row.current?.querySelector<HTMLElement>('[data-on="true"]');
    if (el && row.current) centreIn(row.current, el, false);
  }, [category]);
  return (
    <div ref={row} className="no-scrollbar flex h-[52px] shrink-0 items-end gap-1 overflow-x-auto border-b border-border px-3">
      {editing && (
        <div role="group" aria-label={editing.label} className="me-1 flex shrink-0 gap-1 self-center rounded-full bg-muted/70 p-1">
          {editing.choices.map((c) => (
            <button
              key={c.id}
              onClick={() => editing.onPick(c.id)}
              aria-pressed={editing.active === c.id}
              className={cn(
                "btn-focus h-11 shrink-0 rounded-full px-3.5 text-sm font-semibold",
                editing.active === c.id ? "bg-card text-foreground shadow-soft" : "text-muted-foreground"
              )}
            >
              {c.label}
            </button>
          ))}
        </div>
      )}
      {categories.map((c) => {
        const on = c.id === category;
        return (
          <button
            key={c.id}
            data-on={on}
            onClick={() => onCategory(c.id)}
            aria-pressed={on}
            className={cn(
              "btn-focus h-11 shrink-0 whitespace-nowrap border-b-[3px] px-2.5 text-[15px]",
              on ? "border-apricot-500 font-bold text-apricot-600 dark:text-apricot-400" : "border-transparent font-semibold text-muted-foreground hover:text-foreground"
            )}
          >
            {c.label}
          </button>
        );
      })}
    </div>
  );
}

/**
 * One category's choices: its cards (or a few words), then what goes with it
 * — or, on a first visit, a line about them — and the way on to the next.
 */
function CategoryBody({
  category,
  empty,
  next,
  Forward,
  first,
}: {
  category: PhoneCategory | undefined;
  empty?: string;
  next: Props["next"];
  Forward: typeof ChevronLeft;
  first: boolean;
}) {
  const { t } = useI18n();
  const strip = useRef<HTMLDivElement>(null);
  /*
    A new category opens on what is chosen in it, in the middle — from the
    start of the row when that is the first. And whatever is chosen stays in
    view: chosen out of sight — a look a link put on, a step undone — the row
    brings it to the middle; a card tapped is in view already, and stays put.
  */
  const chosen = category?.cards?.find((c) => c.active)?.id;
  const shownCategory = useRef<string | undefined>(undefined);
  useLayoutEffect(() => {
    const row = strip.current;
    if (!row) return;
    const el = row.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (shownCategory.current !== category?.id) {
      shownCategory.current = category?.id;
      if (el) centreIn(row, el, false);
      else row.scrollTo({ left: 0 });
    } else if (el && !inView(row, el)) centreIn(row, el, false);
  }, [category?.id, chosen]);

  const nextChip = next && (
    <button
      onClick={next.go}
      className="btn-focus inline-flex h-11 shrink-0 items-center gap-1 self-center whitespace-nowrap rounded-full border border-dashed border-apricot-400/70 px-4 text-sm font-semibold text-apricot-700 hover:bg-apricot-500/10 dark:text-apricot-300"
    >
      {t("viz.next")}: {next.label}
      <Forward className="h-4 w-4" />
    </button>
  );

  if (!category) {
    return (
      <div className="flex min-h-0 flex-1 flex-col items-start justify-center gap-3 px-4">
        {empty && <p className="text-sm text-muted-foreground">{empty}</p>}
        {nextChip}
      </div>
    );
  }

  // what goes with the cards — a sleeve's length — always; the line about them on a first visit only
  const second = category.follow ? (
    <SmallChoices choices={category.follow} />
  ) : first && category.hint ? (
    <p className="line-clamp-3 text-xs leading-[1.2] text-muted-foreground">{category.hint}</p>
  ) : null;
  return (
    <div className="flex min-h-0 flex-1 flex-col justify-center gap-2 pb-2">
      <div ref={strip} role="group" aria-label={category.label} className="no-scrollbar flex h-[124px] shrink-0 items-stretch gap-2 overflow-x-auto px-3">
        {category.cards
          ? category.cards.map((card) => <Card key={card.id} card={card} />)
          : category.main && <BigChoices choices={category.main} />}
        {nextChip}
      </div>
      {second && <div className="no-scrollbar flex h-11 shrink-0 items-center gap-2 overflow-x-auto px-3">{second}</div>}
    </div>
  );
}

/** A picture card: the option drawn, its name under it; the one chosen ringed and ticked. */
function Card({ card }: { card: PhoneCard }) {
  return (
    <button
      onClick={card.onPick}
      aria-pressed={card.active}
      className={cn(
        "btn-focus relative flex w-24 shrink-0 flex-col overflow-hidden rounded-2xl border-2 bg-background text-center",
        card.active ? "border-apricot-500" : "border-border hover:border-apricot-400"
      )}
    >
      <span className="relative flex h-20 w-full shrink-0 items-center justify-center bg-muted/50">
        {card.picture && "src" in card.picture ? (
          // a still, a few kilobytes, kept by the phone (see `optionPictures.ts`)
          // eslint-disable-next-line @next/next/no-img-element
          <img src={card.picture.src} alt="" width={96} height={80} loading="lazy" decoding="async" draggable={false} className="h-full w-full object-cover" />
        ) : card.picture ? (
          card.picture.node
        ) : null}
        {card.active && (
          <span className="absolute end-1 top-1 inline-flex h-5 w-5 items-center justify-center rounded-full bg-apricot-500 text-white shadow-soft">
            <Check className="h-3.5 w-3.5" strokeWidth={3} />
          </span>
        )}
      </span>
      <span className={cn("line-clamp-2 flex flex-1 items-center justify-center px-1 text-[12.5px] font-semibold leading-tight", card.active ? "text-foreground" : "text-muted-foreground")}>
        {card.label}
      </span>
    </button>
  );
}

const isOn = (c: PhoneChoices, id: string) => (Array.isArray(c.active) ? c.active.includes(id) : c.active === id);

/** Two to four words in place of cards: a waist, buttons, stripes — big, a finger's size. */
function BigChoices({ choices }: { choices: PhoneChoices }) {
  return (
    <div className="flex shrink-0 items-center gap-2 self-center">
      {choices.choices.map((c) => (
        <button
          key={c.id}
          onClick={() => choices.onPick(c.id)}
          aria-pressed={isOn(choices, c.id)}
          className={cn(
            "btn-focus h-12 min-w-[4.5rem] shrink-0 whitespace-nowrap rounded-2xl border-2 px-4 text-sm font-semibold",
            isOn(choices, c.id) ? "border-apricot-500 bg-apricot-500/10 text-foreground" : "border-border bg-background text-muted-foreground hover:border-apricot-400"
          )}
        >
          {c.label}
        </button>
      ))}
    </div>
  );
}

/** The second choice, under the cards: its name, then its words. */
function SmallChoices({ choices }: { choices: PhoneChoices }) {
  return (
    <div role="group" aria-label={choices.label} className="flex shrink-0 items-center gap-1.5">
      <span className="me-0.5 max-w-[4.5rem] shrink-0 text-[11px] font-semibold leading-tight text-muted-foreground">{choices.label}</span>
      {choices.choices.map((c) => (
        <button
          key={c.id}
          onClick={() => choices.onPick(c.id)}
          aria-pressed={isOn(choices, c.id)}
          className={cn(
            "btn-focus h-11 shrink-0 whitespace-nowrap rounded-full border px-3 text-[13px] font-semibold",
            isOn(choices, c.id) ? "border-apricot-500 bg-apricot-500 text-white" : "border-border bg-background text-foreground hover:border-apricot-400"
          )}
        >
          {c.label}
        </button>
      ))}
    </div>
  );
}

/**
 * The skin tone, behind one small button in its own colour; tapped, all ten.
 * On a visitor's first visit the button says what it is, so they find it —
 * the ten no longer open over the dress by themselves. Anywhere else closes them.
 */
function SkinButton({ label, tones, active, onPick, named }: NonNullable<Props["skin"]> & { named: boolean }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const current = tones.find((s) => s.id === active) ?? tones[0];

  const shut = () => {
    setOpen(false);
    try {
      localStorage.setItem(SKIN_SEEN, "1");
    } catch {
      // private browsing: it will open again next time
    }
  };
  // a tap anywhere else closes it — and still does what it was for
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) shut();
    };
    document.addEventListener("pointerdown", away, true);
    return () => document.removeEventListener("pointerdown", away, true);
  }, [open]);

  return (
    <div ref={box} className="pointer-events-auto relative">
      <button
        onClick={() => (open ? shut() : setOpen(true))}
        aria-expanded={open}
        aria-label={`${label}: ${current.label}`}
        title={label}
        className={cn(FLOAT, named && "w-auto gap-2 pe-3.5 ps-2")}
      >
        <span className="h-7 w-7 shrink-0 rounded-full ring-1 ring-black/10 dark:ring-white/20" style={{ backgroundColor: current.color }} />
        {named && <span className="whitespace-nowrap text-sm font-semibold">{label}</span>}
      </button>
      {open && (
        <div role="group" aria-label={label} className="absolute bottom-full end-0 mb-2 w-max rounded-2xl border border-border bg-card p-2 shadow-lift">
          <p className="mb-1 px-1.5 text-xs font-semibold text-muted-foreground">
            {label}: <span className="text-foreground">{current.label}</span>
          </p>
          <div className="grid grid-cols-5">
            {tones.map((s) => (
              <button
                key={s.id}
                onClick={() => {
                  onPick(s.id);
                  shut();
                }}
                aria-pressed={s.id === active}
                aria-label={s.label}
                title={s.label}
                className="btn-focus inline-flex h-11 w-11 items-center justify-center rounded-full"
              >
                <span
                  className={cn("h-8 w-8 rounded-full", s.id === active ? "ring-2 ring-apricot-500 ring-offset-2 ring-offset-card" : "ring-1 ring-black/10 dark:ring-white/15")}
                  style={{ backgroundColor: s.color }}
                />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/** The beta, in words, and the way to send feedback: the email, and the address with its copy button. */
function BetaBox() {
  const { t } = useI18n();
  return (
    <>
      <p className="text-xs leading-relaxed text-muted-foreground">{t("beta.banner")}</p>
      <FeedbackLink className="btn-focus mt-3 inline-flex h-11 w-full items-center justify-center rounded-full bg-apricot-500 px-4 text-sm font-semibold text-white hover:bg-apricot-600" />
      <FeedbackEmail className="mt-2.5" />
    </>
  );
}

/**
 * «تجريبي» on a first visit, with the way to send feedback behind it — the
 * site's bar is out of reach under the visualizer; after that, in «المزيد».
 */
function BetaButton() {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", away, true);
    return () => document.removeEventListener("pointerdown", away, true);
  }, [open]);
  return (
    <div ref={box} className="pointer-events-auto relative">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="btn-focus inline-flex h-11 items-center gap-1.5 rounded-full px-1 text-xs font-semibold"
      >
        <span className="inline-flex h-7 items-center gap-1.5 rounded-full border border-apricot-500/30 bg-apricot-50 px-2.5 text-apricot-800 shadow-soft dark:bg-apricot-950/80 dark:text-apricot-200">
          <MessageCircle className="h-3.5 w-3.5" />
          {t("common.beta")}
        </span>
      </button>
      {open && (
        <div className="absolute end-0 top-full z-30 mt-1 w-[17rem] rounded-2xl border border-border bg-card p-3 text-start shadow-lift">
          <BetaBox />
        </div>
      )}
    </div>
  );
}

/** Whether `el` is wholly in view in the row it sits in. */
function inView(row: HTMLElement, el: HTMLElement) {
  const r = row.getBoundingClientRect();
  const e = el.getBoundingClientRect();
  return e.left >= r.left - 1 && e.right <= r.right + 1;
}

/** Scroll `el` to the middle of the row it sits in — right to left as well as left to right. */
function centreIn(row: HTMLElement, el: HTMLElement, smooth: boolean) {
  const r = row.getBoundingClientRect();
  const e = el.getBoundingClientRect();
  const delta = e.left + e.width / 2 - (r.left + r.width / 2);
  if (Math.abs(delta) > 1) row.scrollBy({ left: delta, behavior: smooth ? "smooth" : "auto" });
}


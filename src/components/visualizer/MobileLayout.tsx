"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronLeft, ChevronRight, Hand, Loader2, Pointer, Redo2, RotateCcw, Share, Shirt, SlidersHorizontal, Undo2, X } from "lucide-react";
import type { Fabric } from "@/types";
import { useI18n } from "@/lib/i18n/I18nProvider";
import { cn } from "@/lib/utils/cn";
import { fabricBackground } from "@/lib/fabrics/artwork";
import { COLOR_FAMILIES, filterChoices, filterFabrics, isFiltered, swatchOrder, type FabricFilter } from "@/lib/fabrics/filters";
import { downloadBlob } from "@/lib/share/shareCard";
import { useWords, type MobileWords } from "@/components/mobile/words";
import { afterShown } from "./afterShown";
import type { TapOpen, TapTarget } from "@/lib/visualizer/tapPart";

/*
  The phone's visualizer. The figure fills the screen; on it only the way
  back. Under it one bar — القماش · التصميم · مشاركة — each opening a sheet
  with one choice at a time. Fabrics, a part's options, the skin tone, a
  part's cloth and the print's direction go on as they are tapped and the
  sheet stays, so they are compared on the figure above it; a look, or
  starting again, goes on and the sheet goes. Whatever one opening of a sheet
  changed is one step back: «تم · تراجع» says so as it closes, and
  «تراجع / إعادة» in التصميم go further. Four controls at most on the
  figure's screen, the bar included.
*/


/** One picture card: a look, a neckline. */
export interface PhoneCard {
  id: string;
  label: string;
  active: boolean;
  /** One that cannot be had with the rest of the design: shown faint, and does nothing — see `Segmented`. */
  dim?: boolean;
  onPick: () => void;
  /** A still of the option, or a drawing of it; without one the card shows its name alone. */
  picture?: { src: string } | { node: React.ReactNode };
}

/** A few words to choose between: a sleeve's length, where a bow is tied. */
export interface PhoneChoices {
  label: string;
  /** Each word; one that cannot be had with the rest of the design is dimmed and does nothing — see `Segmented`. */
  choices: { id: string; label: string; dim?: boolean }[];
  /** One pressed, or — for choices that each go on or off, the stripes' edges — any. */
  active: string | string[];
  onPick: (id: string) => void;
}

/** A part of the design, as «التصميم» lists it, with its options. */
export interface PhoneCategory {
  /** The part it is about: what the stage zooms to (`stageView.ts`). */
  id: string;
  label: string;
  /** Picture cards — or, for two to four words, `main` instead. */
  cards?: PhoneCard[];
  main?: PhoneChoices;
  /** The second choice that goes with it: a sleeve's length, where a bow is tied. */
  follow?: PhoneChoices;
}

export interface MobileShareCard {
  file: File;
  text: string;
}

export interface MobileSteps {
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  /** Every change from now on joins one step, until `group(undefined)` — see `history.ts`. */
  group: (name: string | undefined) => void;
  /** The group the last step was made in. */
  inGroup: string | undefined;
}

export interface MobileFabricParts {
  /** The garment being edited: the whole of it first, then each part. */
  parts: { id: string; label: string; active: boolean }[];
  onPart: (id: string) => void;
  /** The cloth of the part chosen. */
  fabric: Fabric;
  onPick: (f: Fabric) => void;
}

export interface MobileProps {
  stage: React.ReactNode;
  setStageEl: (el: HTMLDivElement | null) => void;
  moverRef: React.Ref<HTMLDivElement>;
  moverSize: { width: number; height: number } | null;
  moverScale: number;
  gestures: {
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => void;
    onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => void;
    onPointerUp: (e: React.PointerEvent<HTMLDivElement>) => void;
    onPointerCancel: (e: React.PointerEvent<HTMLDivElement>) => void;
  };
  /** Back to the whole figure: a double tap. */
  onWhole: () => void;
  close: () => void;
  steps: MobileSteps;
  /** The cloth the design is mostly cut from: «القماش» recuts it. */
  fabric: Fabric;
  fabrics: readonly Fabric[];
  onFabric: (f: Fabric) => void;
  filter: FabricFilter;
  onFilter: (f: FabricFilter) => void;
  /** «لها / له»: `sides` the bodies the fabric is cut for — the other one is not offered. */
  body: { active: string; sides: readonly string[]; onPick: (id: string) => void } | null;
  skin: { tones: { id: string; label: string; color: string }[]; active: string; onPick: (id: string) => void } | null;
  looks: PhoneCategory;
  /** The looks are about to be shown: their pictures are wanted. */
  onLooks: () => void;
  /** «تخصيص»: the pieces, then each part of the piece being cut. */
  parts: PhoneCategory[];
  /** Which piece the parts are for, when more than one is worn. */
  editing: PhoneChoices | null;
  fabricParts: MobileFabricParts | null;
  direction: PhoneChoices | null;
  /** A part chosen frames it on the figure; null, the whole figure again. */
  onPart: (id: string | null) => void;
  onStartOver: () => void;
  makeCard: () => Promise<MobileShareCard | null>;
  /** A sent design opened, or not: said on the figure; `undo` offers the way back to the design that was there. */
  notice: { text: string; undo: boolean } | null;
  onNotice: () => void;
  /** The stage has drawn the design as it is now, at the view asked for: nothing on it is still to come. */
  drawn: boolean;
  /** The part a tap found, lit for a moment (`TapGlow`): drawn over the stage, in what moves with it. */
  glow?: React.ReactNode;
  /** The part under a point of the screen, lit as it is found; null where there is none — see `tapPart.ts`. */
  tapAt?: (clientX: number, clientY: number) => TapTarget | null;
  /** The garment «تخصيص» lists the parts of. */
  editingId?: string;
  /** The figure is zoomed in: a double tap is the whole of it again, so a tap waits to see it is not the first of two. */
  zoomed?: boolean;
  /** A part's own cloth, from its sheet: «التصميم · القماش» — on the skirt's and the trousers' for now. */
  partCloth?: (id: string) => { fabric: Fabric; onPick: (f: Fabric) => void } | null;
}

type SheetId = "fabric" | "design" | "share";
export type MobileLevel =
  | { kind: "top" }
  | { kind: "filters" }
  | { kind: "custom" }
  | { kind: "part"; id: string }
  | { kind: "skin" }
  | { kind: "cloth" }
  | { kind: "direction" };

const PINCH_SEEN = "mishmishah:m-pinch-seen";
const TAP_SEEN = "mishmishah:m-tap-seen";

export function MobileLayout(p: MobileProps) {
  const w = useWords();
  const { dir } = useI18n();
  const Back = dir === "rtl" ? ChevronRight : ChevronLeft;
  const [sheet, setSheet] = useState<SheetId | null>(null);
  const [level, setLevel] = useState<MobileLevel>({ kind: "top" });
  const [toast, setToast] = useState<{ kind: "done" | "undone"; n: number } | null>(null);
  const [hint, setHint] = useState<"tap" | "pinch" | null>(null);
  const hintsNext = useRef<("tap" | "pinch")[]>([]);

  /* the way back is the phone's too: opening leaves a step in the browser's history, and the back swipe closes */
  const stepped = useRef(false);
  useEffect(() => {
    window.history.pushState({ ...window.history.state, mishmishahM: true }, "");
    stepped.current = true;
    const onPop = () => {
      if (!stepped.current) return;
      stepped.current = false;
      p.close();
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
    // once, as it opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const back = () => (stepped.current ? window.history.back() : p.close());

  /*
    The stage has drawn the figure as it is now. The timed words on it — the
    pinch hint, the toast — start their time only then, and once that frame
    is on screen: a slow phone can take seconds over the figure, time in
    which nothing it is about can be seen. A figure drawn again while they
    show starts their time over.
  */
  const drawn = p.drawn;

  /*
    Tapping a part, then pinching, each said once on this phone: 3.2 s each
    once the figure is on screen, so a first visit on a slow phone still sees
    them. A touch on the figure ends them: it is what they were about.
  */
  useEffect(() => {
    const due: ("tap" | "pinch")[] = [];
    try {
      for (const [key, h] of [[TAP_SEEN, "tap"], [PINCH_SEEN, "pinch"]] as const) {
        if (localStorage.getItem(key)) continue;
        localStorage.setItem(key, "1");
        due.push(h);
      }
    } catch {
      return;
    }
    hintsNext.current = due.slice(1);
    setHint(due[0] ?? null);
  }, []);
  useEffect(() => {
    if (!hint || !drawn) return;
    return afterShown(3200, () => setHint(hintsNext.current.shift() ?? null));
  }, [hint, drawn]);

  /*
    The toast's 4 s start once the figure is on screen. Closing a sheet draws
    the whole figure again, and a slow phone can take seconds over it: time
    in which the change can't be seen yet, so «تراجع» can't be weighed.
  */
  useEffect(() => {
    if (!toast || !drawn) return;
    return afterShown(4000, () => setToast(null));
  }, [toast, drawn]);
  const done = () => setToast((t) => ({ kind: "done", n: (t?.n ?? 0) + 1 }));

  /*
    One opening of a sheet, one step: everything it changes joins one group.
    As it closes, if the last step is that group's, «تم · تراجع» — read
    after the change has been made, so a tap that changed nothing says nothing.
  */
  const session = useRef(0);
  const [ended, setEnded] = useState<string | null>(null);
  const { inGroup } = p.steps;
  useEffect(() => {
    if (ended === null) return;
    if (inGroup === ended) setToast((t) => ({ kind: "done", n: (t?.n ?? 0) + 1 }));
    setEnded(null);
  }, [ended, inGroup]);

  const open = (s: SheetId) => {
    setToast(null);
    if (p.notice) p.onNotice();
    session.current += 1;
    p.steps.group(`sheet-${session.current}`);
    setSheet(s);
    setLevel({ kind: "top" });
    p.onPart(null);
  };
  /* the looks' pictures, wanted when «التصميم» shows them: its top, not a part a tap opened it at */
  const onLooks = useRef(p.onLooks);
  onLooks.current = p.onLooks;
  useEffect(() => {
    if (sheet === "design" && level.kind === "top") onLooks.current();
  }, [sheet, level.kind]);
  /** The sheet away: the whole figure again, and the step it made said. */
  const shut = () => {
    p.steps.group(undefined);
    setSheet(null);
    setLevel({ kind: "top" });
    p.onPart(null);
    setEnded(`sheet-${session.current}`);
  };
  const shutNow = useRef(shut);
  shutNow.current = shut;
  /** A look, or starting again: put on, and the sheet goes. The one already on only puts the sheet away. */
  const chose = (apply: () => void, same = false) => {
    if (!same) apply();
    shut();
  };

  /* Escape puts a sheet away before it closes the visualizer */
  useEffect(() => {
    if (!sheet) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      shutNow.current();
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [sheet]);

  /*
    A tap on a part of the figure opens its sheet (2026-12-25) — the sheets
    «التصميم» has, at that part: see `tapPart.ts`. A part of a garment other
    than the one being edited switches to it first, and its sheet opens once
    it has (`wanted`). A tap on the empty background does nothing, or puts a
    sheet away.
  */
  const [wanted, setWanted] = useState<{ garmentId: string | null; open: TapOpen } | null>(null);
  const openAt = (l: MobileLevel) => {
    if (sheet !== "design") {
      if (sheet) shut();
      open("design");
    }
    setLevel(l);
    p.onPart(l.kind === "part" ? l.id : null);
  };
  const openAtNow = useRef(openAt);
  openAtNow.current = openAt;
  useEffect(() => {
    if (!wanted) return;
    const reachable = !wanted.garmentId || wanted.garmentId === p.editingId || p.editing?.choices.some((c) => c.id === wanted.garmentId);
    if (reachable && wanted.garmentId && wanted.garmentId !== p.editingId) return;
    setWanted(null);
    if (!reachable) return;
    const id = wanted.open.kind === "part" ? wanted.open.ids.find((i) => p.parts.some((c) => c.id === i)) : undefined;
    openAtNow.current(id ? { kind: "part", id } : { kind: "custom" });
  }, [wanted, p.editingId, p.editing, p.parts]);
  const act = (x: number, y: number) => {
    const target = p.tapAt?.(x, y) ?? null;
    if (!target) {
      if (sheet) shut();
      return;
    }
    if (target.open.kind === "skin") return openAt({ kind: "skin" });
    /* the garment being edited: its sheet now, with the glow; another, once it is the one being edited */
    if (!target.garmentId || target.garmentId === p.editingId) {
      const id = target.open.kind === "part" ? target.open.ids.find((i) => p.parts.some((c) => c.id === i)) : undefined;
      return openAt(id ? { kind: "part", id } : { kind: "custom" });
    }
    p.editing?.onPick(target.garmentId);
    setWanted({ garmentId: target.garmentId, open: target.open });
  };
  const actNow = useRef(act);
  actNow.current = act;

  /*
    Only a touch that stayed one finger, still and short is a tap: a pinch or
    a drag never is, however it ends. Zoomed in, a double tap is the whole
    figure again, so a tap waits a moment to see it is not the first of two.
  */
  const touch = useRef<{ x: number; y: number; t: number; fingers: Set<number>; multi: boolean; moved: boolean } | null>(null);
  const lastTap = useRef<{ x: number; y: number; t: number } | null>(null);
  /*
    The browser sends a click after a tap's finger lifts — by then the tap's
    sheet is open, and a low tap (the skirt, the legs) is under it: that click
    would press whatever came there, a tab, a card, a skin tone. The one click
    that follows a tap on the figure, soon and near it, is dropped.
  */
  const ghost = useRef<{ x: number; y: number; t: number } | null>(null);
  useEffect(() => {
    const drop = (e: MouseEvent) => {
      const g = ghost.current;
      if (!g) return;
      ghost.current = null;
      if (performance.now() - g.t > 800 || Math.hypot(e.clientX - g.x, e.clientY - g.y) > 30) return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener("click", drop, true);
    return () => window.removeEventListener("click", drop, true);
  }, []);
  const waiting = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (waiting.current !== null) clearTimeout(waiting.current);
    },
    []
  );
  const tapped = (x: number, y: number) => {
    const now = performance.now();
    /* the click this tap leaves behind comes once a sheet opened, maybe on it */
    ghost.current = { x, y, t: now };
    const l = lastTap.current;
    if (waiting.current !== null && l && now - l.t < 350 && Math.hypot(x - l.x, y - l.y) < 40) {
      clearTimeout(waiting.current);
      waiting.current = null;
      lastTap.current = null;
      if (sheet) shut();
      p.onWhole();
      return;
    }
    lastTap.current = { x, y, t: now };
    if (!p.zoomed) return act(x, y);
    waiting.current = window.setTimeout(() => {
      waiting.current = null;
      actNow.current(x, y);
    }, 300);
  };
  const gestures = {
    ...p.gestures,
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => {
      setHint(null);
      hintsNext.current = [];
      const t = touch.current;
      if (!t) touch.current = { x: e.clientX, y: e.clientY, t: performance.now(), fingers: new Set([e.pointerId]), multi: false, moved: false };
      else {
        t.fingers.add(e.pointerId);
        t.multi = true;
      }
      p.gestures.onPointerDown(e);
    },
    onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => {
      const t = touch.current;
      if (t && Math.hypot(e.clientX - t.x, e.clientY - t.y) > 10) t.moved = true;
      p.gestures.onPointerMove(e);
    },
    onPointerUp: (e: React.PointerEvent<HTMLDivElement>) => {
      p.gestures.onPointerUp(e);
      const t = touch.current;
      if (!t) return;
      t.fingers.delete(e.pointerId);
      /* a finger still down: the gesture goes on */
      if (t.fingers.size > 0) return;
      touch.current = null;
      if ((e.target as Element).closest("button, a")) return;
      if (t.multi || t.moved || Math.hypot(e.clientX - t.x, e.clientY - t.y) > 10 || performance.now() - t.t > 350) return;
      tapped(e.clientX, e.clientY);
    },
    onPointerCancel: (e: React.PointerEvent<HTMLDivElement>) => {
      p.gestures.onPointerCancel(e);
      const t = touch.current;
      if (!t) return;
      t.fingers.delete(e.pointerId);
      t.multi = true;
      if (t.fingers.size === 0) touch.current = null;
    },
  };

  return (
    <div className="flex h-full w-full flex-col bg-background land:flex-row">
      {/* the stage: the figure, as big as the screen allows */}
      <div ref={p.setStageEl} {...gestures} className="relative min-h-0 flex-1 touch-none select-none overflow-hidden bg-gradient-to-b from-muted/40 to-background land:min-w-0">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-apricot-radial" />
        <div
          ref={p.moverRef}
          className="absolute left-0 top-0 will-change-transform"
          style={{
            width: p.moverSize ? `${p.moverSize.width * p.moverScale}px` : "100%",
            height: p.moverSize ? `${p.moverSize.height * p.moverScale}px` : "100%",
            transformOrigin: "0 0",
            filter: `drop-shadow(0 ${24 * p.moverScale}px ${48 * p.moverScale}px rgba(27,23,20,0.22))`,
          }}
        >
          {p.stage}
          {p.glow}
        </div>

        <div className="pointer-events-none absolute inset-0 z-20">
          {/* the one control on the figure: the way back — the head is kept clear of it */}
          <div data-top-row className="absolute start-3 top-3">
            <button
              onClick={back}
              className="btn-focus pointer-events-auto inline-flex h-11 items-center gap-1 rounded-full border border-border/60 bg-card/90 pe-4 ps-2.5 text-[15px] font-semibold text-foreground shadow-soft"
            >
              <Back className="h-5 w-5" />
              {w.back}
            </button>
          </div>

          {hint && (
            <div className="absolute inset-x-0 top-[42%] flex justify-center">
              <div data-hint={hint} className="flex items-center gap-2 rounded-full bg-foreground/85 px-4 py-2.5 text-[15px] font-semibold text-background shadow-lift">
                {hint === "tap" ? <Pointer className="h-5 w-5" /> : <Hand className="h-5 w-5" />}
                {hint === "tap" ? w.tapHint : w.pinch}
              </div>
            </div>
          )}

          {!sheet && toast ? (
            <div className="absolute inset-x-0 bottom-3 flex justify-center">
              <div role="status" className="pointer-events-auto flex h-[52px] items-center gap-2 rounded-full bg-foreground/90 pe-1 ps-4 text-[15px] font-semibold text-background shadow-lift">
                <Check className="h-4 w-4" />
                {toast.kind === "done" ? w.done : w.undone}
                <span aria-hidden className="text-background/50">
                  ·
                </span>
                <button
                  onClick={() => {
                    if (toast.kind === "done") {
                      p.steps.undo();
                      setToast((t) => ({ kind: "undone", n: (t?.n ?? 0) + 1 }));
                    } else {
                      p.steps.redo();
                      done();
                    }
                  }}
                  className="btn-focus h-11 rounded-full px-4 font-bold text-apricot-300"
                >
                  {toast.kind === "done" ? w.undo : w.redo}
                </button>
              </div>
            </div>
          ) : !sheet && p.notice ? (
            <div className="absolute inset-x-3 bottom-3 flex justify-center">
              <div role="status" className="pointer-events-auto flex min-h-[52px] max-w-md items-center gap-2 rounded-2xl bg-foreground/90 py-1 pe-1 ps-4 text-[14px] font-semibold leading-snug text-background shadow-lift">
                <span className="flex-1 py-1.5">{p.notice.text}</span>
                {p.notice.undo && p.steps.canUndo && (
                  <button
                    onClick={() => {
                      p.steps.undo();
                      p.onNotice();
                    }}
                    className="btn-focus h-11 shrink-0 rounded-full px-4 font-bold text-apricot-300"
                  >
                    {w.undo}
                  </button>
                )}
              </div>
            </div>
          ) : null}
        </div>
      </div>

      {sheet === "fabric" ? (
        level.kind === "filters" ? (
          <Sheet w={w} title={w.filter} onClose={shut} onBack={() => setLevel({ kind: "top" })}>
            <Filters fabrics={p.fabrics} filter={p.filter} onFilter={p.onFilter} onDone={() => setLevel({ kind: "top" })} w={w} />
          </Sheet>
        ) : (
          <Sheet w={w} title={w.fabric} onClose={shut}>
            <FabricGrid fabric={p.fabric} fabrics={p.fabrics} filter={p.filter} onFilter={p.onFilter} onFilters={() => setLevel({ kind: "filters" })} onPick={(f) => f.id !== p.fabric.id && p.onFabric(f)} w={w} />
          </Sheet>
        )
      ) : sheet === "design" ? (
        <DesignSheet p={p} w={w} level={level} setLevel={setLevel} onClose={shut} chose={chose} key={level.kind === "part" ? `part-${level.id}` : level.kind} />
      ) : sheet === "share" ? (
        <Sheet w={w} title={w.share} onClose={shut}>
          <ShareSheet make={p.makeCard} w={w} />
        </Sheet>
      ) : (
        <nav className="grid shrink-0 grid-cols-3 border-t border-border bg-card pb-[env(safe-area-inset-bottom)] land:h-full land:w-[92px] land:grid-cols-1 land:grid-rows-3 land:border-s land:border-t-0 land:pb-0">
          <BarButton
            label={w.fabric}
            onClick={() => open("fabric")}
            icon={<span className="h-7 w-7 rounded-full ring-1 ring-black/10 dark:ring-white/20" style={fabricBackground(p.fabric, { viewCm: 8, elementPx: 28 })} />}
          />
          <BarButton label={w.design} onClick={() => open("design")} icon={<Shirt className="h-6 w-6" />} />
          <BarButton label={w.share} onClick={() => open("share")} icon={<Share className="h-6 w-6" />} main />
        </nav>
      )}
    </div>
  );
}

function BarButton({ label, icon, onClick, main }: { label: string; icon: React.ReactNode; onClick: () => void; main?: boolean }) {
  return (
    <button onClick={onClick} className={cn("btn-focus flex h-[68px] flex-col items-center justify-center gap-1 text-[13px] font-semibold land:h-full", main ? "text-apricot-600 dark:text-apricot-400" : "text-foreground")}>
      {icon}
      {label}
    </button>
  );
}

/** A sheet from the bottom — on a phone held sideways, from the side: its name, the way up a level, the way out; under them one choice. */
export function Sheet({ w, title, onClose, onBack, tall, children }: { w: MobileWords; title: string; onClose: () => void; onBack?: () => void; tall?: boolean; children: React.ReactNode }) {
  const { dir } = useI18n();
  const Back = dir === "rtl" ? ChevronRight : ChevronLeft;
  return (
    <section
      aria-label={title}
      className={cn(
        "relative z-30 -mt-5 flex shrink-0 flex-col rounded-t-[28px] border-t border-border bg-card pb-[env(safe-area-inset-bottom)] shadow-lift",
        "land:mt-0 land:h-full land:max-h-none land:w-[min(440px,56vw)] land:rounded-e-none land:rounded-t-none land:rounded-s-[28px] land:border-s land:border-t-0 land:pb-0",
        tall ? "max-h-[72dvh]" : "max-h-[64dvh]"
      )}
    >
      <div className="mx-auto mt-2 h-1.5 w-10 shrink-0 rounded-full bg-border land:hidden" />
      <header className="flex h-12 shrink-0 items-center px-1.5 land:mt-1">
        <div className="w-11">
          {onBack && (
            <button onClick={onBack} aria-label={w.back} className="btn-focus inline-flex h-11 w-11 items-center justify-center rounded-full text-foreground">
              <Back className="h-6 w-6" />
            </button>
          )}
        </div>
        <h2 className="flex-1 text-center text-[17px] font-bold text-foreground">{title}</h2>
        <div className="w-11">
          <button onClick={onClose} aria-label={w.close} className="btn-focus inline-flex h-11 w-11 items-center justify-center rounded-full text-muted-foreground">
            <X className="h-6 w-6" />
          </button>
        </div>
      </header>
      <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4 pt-1">{children}</div>
    </section>
  );
}

/** The colours there are fabrics in, «الكل» first — and, before them, the way to the other filters. */
function ColourRow({ fabrics, filter, onFilter, onFilters, w }: { fabrics: readonly Fabric[]; filter: FabricFilter; onFilter: (f: FabricFilter) => void; onFilters?: () => void; w: MobileWords }) {
  const { pick } = useI18n();
  const colours = COLOR_FAMILIES.filter((c) => fabrics.some((f) => f.colorFamily === c.id));
  const others = Number(!!filter.material) + Number(!!filter.pattern) + Number(!!filter.real);
  return (
    <div role="group" className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-3">
      {onFilters && (
        <button
          onClick={onFilters}
          aria-label={others ? `${w.filter} (${others})` : w.filter}
          className={cn("btn-focus relative inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-[14px] font-semibold", others ? "border-apricot-500 text-foreground" : "border-border text-foreground")}
        >
          <SlidersHorizontal className="h-4 w-4" />
          {w.filter}
          {others > 0 && <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-apricot-500 px-1 text-[12px] font-bold text-white">{others}</span>}
        </button>
      )}
      <button
        onClick={() => onFilter({ ...filter, color: undefined })}
        aria-pressed={!filter.color}
        className={cn("btn-focus h-11 shrink-0 rounded-full border px-4 text-[14px] font-semibold", !filter.color ? "border-foreground bg-foreground text-background" : "border-border text-foreground")}
      >
        {w.all}
      </button>
      {colours.map((c) => (
        <button
          key={c.id}
          onClick={() => onFilter({ ...filter, color: filter.color === c.id ? undefined : c.id })}
          aria-pressed={filter.color === c.id}
          aria-label={pick(c.name)}
          title={pick(c.name)}
          className={cn("btn-focus inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2", filter.color === c.id ? "border-foreground" : "border-transparent")}
        >
          <span className="h-8 w-8 rounded-full ring-1 ring-black/15" style={{ backgroundColor: c.hex }} />
        </button>
      ))}
    </div>
  );
}

/** The fabrics as big pictures, two to a row, the real ones first; a tap puts one on, and the sheet stays to try the next. */
export function FabricGrid({
  fabric,
  fabrics,
  filter,
  onFilter,
  onFilters,
  onPick,
  w,
}: {
  fabric: Fabric;
  fabrics: readonly Fabric[];
  filter: FabricFilter;
  onFilter: (f: FabricFilter) => void;
  onFilters?: () => void;
  onPick: (f: Fabric) => void;
  w: MobileWords;
}) {
  const { pick, t } = useI18n();
  const shown = useMemo(() => filterFabrics(swatchOrder(fabrics), filter), [fabrics, filter]);
  return (
    <>
      <ColourRow fabrics={fabrics} filter={filter} onFilter={onFilter} onFilters={onFilters} w={w} />
      {shown.length === 0 ? (
        <button onClick={() => onFilter({})} className="btn-focus mx-auto mt-6 flex h-12 items-center rounded-full border border-border px-5 text-[15px] font-semibold text-foreground">
          {t("search.clear")}
        </button>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          {shown.map((f) => (
            <button key={f.id} onClick={() => onPick(f)} aria-pressed={f.id === fabric.id} className="btn-focus text-start">
              <span className={cn("block aspect-[4/3] w-full rounded-2xl ring-1 ring-black/10", f.id === fabric.id && "ring-[3px] ring-apricot-500")} style={fabricBackground(f, { viewCm: 16, elementPx: 170 })} />
              <span className="mt-1.5 block text-[14px] font-semibold leading-tight text-foreground">{pick(f.name)}</span>
            </button>
          ))}
        </div>
      )}
    </>
  );
}

/** «تصفية»: the type, the pattern, the real fabrics — each choice with how many it would show; one that would show none dimmed. */
export function Filters({ fabrics, filter, onFilter, onDone, w }: { fabrics: readonly Fabric[]; filter: FabricFilter; onFilter: (f: FabricFilter) => void; onDone: () => void; w: MobileWords }) {
  const { t } = useI18n();
  const choices = useMemo(() => filterChoices(fabrics, filter), [fabrics, filter]);
  const count = useMemo(() => filterFabrics(fabrics, filter).length, [fabrics, filter]);
  return (
    <div className="flex flex-col gap-5">
      <Group label={t("search.filter.typeShort")}>
        {choices.materials.map(({ id, count: n }) => (
          <Chip key={id} on={filter.material === id} count={n} onClick={() => onFilter({ ...filter, material: filter.material === id ? undefined : id })}>
            {t(`material.${id}`)}
          </Chip>
        ))}
      </Group>
      <Group label={t("search.filter.pattern")}>
        {choices.patterns.map(({ id, count: n }) => (
          <Chip key={id} on={filter.pattern === id} count={n} onClick={() => onFilter({ ...filter, pattern: filter.pattern === id ? undefined : id })}>
            {t(`motif.${id}`)}
          </Chip>
        ))}
      </Group>
      <div className="flex flex-wrap gap-2">
        <Chip on={!!filter.real} count={choices.real} onClick={() => onFilter({ ...filter, real: filter.real ? undefined : true })}>
          {t("search.filter.real")}
        </Chip>
      </div>
      <div className="flex gap-2.5">
        {isFiltered(filter) && (
          <button onClick={() => onFilter({})} className="btn-focus h-12 shrink-0 rounded-full border border-border px-4 text-[15px] font-semibold text-foreground">
            {t("search.clear")}
          </button>
        )}
        <button onClick={onDone} className="btn-focus h-12 flex-1 rounded-full bg-apricot-500 text-[16px] font-bold text-white">
          {w.showFabrics} · {count}
        </button>
      </div>
    </div>
  );
}

function Group({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div role="group" aria-label={label}>
      <p className="mb-2 text-[13px] font-semibold text-muted-foreground">{label}</p>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

function Chip({ on, count, onClick, children }: { on: boolean; count: number; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={on}
      disabled={!on && count === 0}
      className={cn(
        "btn-focus inline-flex h-11 items-center gap-1.5 rounded-full border px-4 text-[14px] font-semibold disabled:opacity-40",
        on ? "border-apricot-500 bg-apricot-500 text-white" : "border-border text-foreground"
      )}
    >
      {on && <Check className="h-4 w-4" strokeWidth={3} />}
      {children}
      <span className={cn("text-[12px] font-medium", on ? "text-white/80" : "text-muted-foreground")}>{count}</span>
    </button>
  );
}

/** One picture card: a look, a neckline. A look's picture is the whole figure, so it is shown whole. */
function Card({ c, tall, onPick, className }: { c: PhoneCard; tall?: boolean; onPick: (c: PhoneCard) => void; className?: string }) {
  const box = tall ? "aspect-[3/4]" : "aspect-square";
  return (
    <button
      onClick={() => !c.dim && onPick(c)}
      aria-pressed={c.active}
      aria-disabled={c.dim || undefined}
      className={cn("btn-focus text-center", c.dim && "cursor-default opacity-40", className)}
    >
      <span className={cn("block overflow-hidden rounded-2xl border-2 bg-muted/40", c.active ? "border-apricot-500" : "border-transparent")}>
        {c.picture && "src" in c.picture ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={c.picture.src} alt="" className={cn("w-full", tall ? "object-contain" : "object-cover object-top", box)} />
        ) : c.picture ? (
          <span className={cn("flex w-full items-center justify-center", box)}>{c.picture.node}</span>
        ) : (
          <span className={cn("flex w-full items-center justify-center px-2 text-[15px] font-semibold", box)}>{c.label}</span>
        )}
      </span>
      <span className={cn("mt-1.5 block text-[13.5px] leading-tight", c.active ? "font-bold text-apricot-600 dark:text-apricot-400" : "font-semibold text-foreground")}>{c.label}</span>
    </button>
  );
}

/** A grid of picture cards, three to a row: a part's options. */
function Cards({ cards, onPick }: { cards: PhoneCard[]; onPick: (c: PhoneCard) => void }) {
  return (
    <div className="grid grid-cols-3 gap-3">
      {cards.map((c) => (
        <Card key={c.id} c={c} onPick={onPick} />
      ))}
    </div>
  );
}

/** The looks in one sideways row — so what lies deeper stays in sight under them; the one on is brought into view. */
function Shelf({ cards, onPick }: { cards: PhoneCard[]; onPick: (c: PhoneCard) => void }) {
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    row.current?.querySelector<HTMLElement>("[aria-pressed=true]")?.scrollIntoView({ block: "nearest", inline: "center" });
  }, []);
  return (
    <div ref={row} role="group" className="no-scrollbar -mx-4 flex snap-x gap-3 overflow-x-auto scroll-px-4 px-4 pb-1">
      {cards.map((c) => (
        <Card key={c.id} c={c} tall onPick={onPick} className="w-[31%] shrink-0 snap-start land:w-[27%]" />
      ))}
    </div>
  );
}

/** Two to four words: one big button each. */
function Words({ choices, onPick }: { choices: PhoneChoices; onPick: (id: string) => void }) {
  const on = (id: string) => (Array.isArray(choices.active) ? choices.active.includes(id) : choices.active === id);
  return (
    <div role="group" aria-label={choices.label} className="grid grid-cols-2 gap-2.5">
      {choices.choices.map((c) => (
        <button
          key={c.id}
          onClick={() => !c.dim && onPick(c.id)}
          aria-pressed={on(c.id)}
          aria-disabled={c.dim || undefined}
          className={cn(
            "btn-focus h-14 rounded-2xl border-2 px-3 text-[15px] font-semibold",
            c.dim ? "cursor-default border-border text-muted-foreground opacity-40" : on(c.id) ? "border-apricot-500 bg-apricot-500/10 text-foreground" : "border-border text-foreground"
          )}
        >
          {c.label}
        </button>
      ))}
    </div>
  );
}

/** What a part is now: its card, or its word. */
function valueOf(c: PhoneCategory): string {
  const card = c.cards?.find((x) => x.active);
  if (card) return card.label;
  const m = c.main;
  if (!m) return "";
  const ids = Array.isArray(m.active) ? m.active : [m.active];
  return m.choices.filter((x) => ids.includes(x.id)).map((x) => x.label).join("، ");
}

/** A row of the list in «تخصيص»: the part, what it is now, the way in. */
function ListRow({ label, value, onClick }: { label: string; value?: string; onClick: () => void }) {
  const { dir } = useI18n();
  const Next = dir === "rtl" ? ChevronLeft : ChevronRight;
  return (
    <li>
      <button onClick={onClick} className="btn-focus flex h-14 w-full items-center gap-3 px-4 text-start">
        <span className="flex-1 text-[16px] font-semibold text-foreground">{label}</span>
        {value && <span className="max-w-[45%] truncate text-[14px] text-muted-foreground">{value}</span>}
        <Next className="h-5 w-5 shrink-0 text-muted-foreground" />
      </button>
    </li>
  );
}

/** A switch of two to four: «لها / له», the piece being edited, a part's cloth. */
function Segments({ label, items, onPick }: { label?: string; items: { id: string; label: string; active: boolean }[]; onPick: (id: string) => void }) {
  return (
    <div role="group" aria-label={label} className="no-scrollbar mb-3 flex gap-1 overflow-x-auto rounded-full bg-muted/70 p-1">
      {items.map((c) => (
        <button
          key={c.id}
          onClick={() => onPick(c.id)}
          aria-pressed={c.active}
          className={cn("btn-focus h-11 min-w-fit flex-1 shrink-0 rounded-full px-3 text-[14px] font-semibold", c.active ? "bg-card text-foreground shadow-soft" : "text-muted-foreground")}
        >
          {c.label}
        </button>
      ))}
    </div>
  );
}

export function DesignSheet({
  p,
  w,
  level,
  setLevel,
  onClose,
  chose,
}: {
  p: MobileProps;
  w: MobileWords;
  level: MobileLevel;
  setLevel: (l: MobileLevel) => void;
  onClose: () => void;
  chose: (apply: () => void, same?: boolean) => void;
}) {
  const { dir } = useI18n();
  const Next = dir === "rtl" ? ChevronLeft : ChevronRight;
  const [asking, setAsking] = useState(false);
  const [partTab, setPartTab] = useState<"design" | "fabric">("design");
  const up = (to: MobileLevel) => {
    setLevel(to);
    p.onPart(null);
  };
  const toCustom = () => up({ kind: "custom" });

  if (level.kind === "part") {
    const cat = p.parts.find((c) => c.id === level.id);
    /* the part's own cloth, beside its shape: two tabs — on the skirt's and the trousers' sheet for now */
    const cloth = p.partCloth?.(level.id) ?? null;
    return (
      <Sheet w={w} title={cat?.label ?? ""} onClose={onClose} onBack={toCustom}>
        {cloth && (
          <Segments
            items={[
              { id: "design", label: w.design, active: partTab === "design" },
              { id: "fabric", label: w.fabric, active: partTab === "fabric" },
            ]}
            onPick={(id) => setPartTab(id as "design" | "fabric")}
          />
        )}
        {cloth && partTab === "fabric" ? (
          <FabricGrid fabric={cloth.fabric} fabrics={p.fabrics} filter={p.filter} onFilter={p.onFilter} onPick={(f) => f.id !== cloth.fabric.id && cloth.onPick(f)} w={w} />
        ) : (
          <>
            {cat?.cards && <Cards cards={cat.cards} onPick={(c) => !c.active && c.onPick()} />}
            {cat?.main && <Words choices={cat.main} onPick={(id) => cat.main!.onPick(id)} />}
            {cat?.follow && (
              <div className="mt-4">
                <p className="mb-2 text-[13px] font-semibold text-muted-foreground">{cat.follow.label}</p>
                <Words choices={cat.follow} onPick={(id) => cat.follow!.onPick(id)} />
              </div>
            )}
          </>
        )}
      </Sheet>
    );
  }

  if (level.kind === "cloth" && p.fabricParts) {
    const fp = p.fabricParts;
    return (
      <Sheet w={w} title={w.partCloth} onClose={onClose} onBack={toCustom}>
        {fp.parts.length > 1 && <Segments items={fp.parts} onPick={fp.onPart} />}
        <FabricGrid fabric={fp.fabric} fabrics={p.fabrics} filter={p.filter} onFilter={p.onFilter} onPick={(f) => f.id !== fp.fabric.id && fp.onPick(f)} w={w} />
      </Sheet>
    );
  }

  if (level.kind === "direction" && p.direction) {
    const d = p.direction;
    return (
      <Sheet w={w} title={d.label} onClose={onClose} onBack={toCustom}>
        <Words choices={d} onPick={(id) => d.onPick(id)} />
      </Sheet>
    );
  }

  if (level.kind === "custom" || level.kind === "cloth" || level.kind === "direction") {
    return (
      <Sheet w={w} title={w.customise} onClose={onClose} onBack={() => up({ kind: "top" })}>
        {p.editing && (
          <Segments label={p.editing.label} items={p.editing.choices.map((c) => ({ ...c, active: p.editing!.active === c.id }))} onPick={p.editing.onPick} />
        )}
        <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border">
          {p.fabricParts && <ListRow label={w.partCloth} onClick={() => setLevel({ kind: "cloth" })} />}
          {p.parts.map((c) => (
            <ListRow
              key={c.id}
              label={c.label}
              value={valueOf(c)}
              onClick={() => {
                setLevel({ kind: "part", id: c.id });
                p.onPart(c.id);
              }}
            />
          ))}
          {p.direction && <ListRow label={p.direction.label} value={p.direction.choices.find((c) => c.id === p.direction!.active)?.label} onClick={() => setLevel({ kind: "direction" })} />}
        </ul>
      </Sheet>
    );
  }

  if (level.kind === "skin" && p.skin) {
    const skin = p.skin;
    return (
      <Sheet w={w} title={w.skin} onClose={onClose} onBack={() => up({ kind: "top" })}>
        <div className="grid grid-cols-5 gap-3 pb-1">
          {skin.tones.map((s) => (
            <button
              key={s.id}
              onClick={() => skin.onPick(s.id)}
              aria-pressed={skin.active === s.id}
              aria-label={s.label}
              className={cn("btn-focus mx-auto inline-flex h-14 w-14 items-center justify-center rounded-full border-[3px]", skin.active === s.id ? "border-apricot-500" : "border-transparent")}
            >
              <span className="h-11 w-11 rounded-full ring-1 ring-black/10" style={{ backgroundColor: s.color }} />
            </button>
          ))}
        </div>
      </Sheet>
    );
  }

  /* the top: for her or for him, the looks, the ways deeper, and the steps back */
  const skinNow = p.skin?.tones.find((s) => s.id === p.skin!.active);
  const sides = p.body ? (["female", "male"] as const).filter((b) => p.body!.sides.includes(b) || p.body!.active === b) : [];
  return (
    <Sheet w={w} title={w.design} onClose={onClose} tall>
      {p.body && sides.length > 1 && (
        <Segments items={sides.map((b) => ({ id: b, label: b === "female" ? w.her : w.him, active: p.body!.active === b }))} onPick={p.body.onPick} />
      )}
      {p.looks.cards && <Shelf cards={p.looks.cards} onPick={(c) => chose(c.onPick, c.active)} />}
      <div className="mt-3 grid grid-cols-2 gap-2.5">
        <button onClick={() => setLevel({ kind: "custom" })} className="btn-focus flex h-14 items-center gap-2 rounded-2xl border border-border px-4 text-start">
          <span className="flex-1 text-[16px] font-semibold text-foreground">{w.customise}</span>
          <Next className="h-5 w-5 shrink-0 text-muted-foreground" />
        </button>
        {p.skin && (
          <button onClick={() => setLevel({ kind: "skin" })} className="btn-focus flex h-14 items-center gap-2 rounded-2xl border border-border px-4 text-start">
            <span className="flex-1 text-[16px] font-semibold text-foreground">{w.skin}</span>
            {skinNow && <span className="h-6 w-6 shrink-0 rounded-full ring-1 ring-black/10" style={{ backgroundColor: skinNow.color }} />}
          </button>
        )}
      </div>
      {asking ? (
        <div className="mt-2.5 flex gap-2">
          <button
            onClick={() => {
              setAsking(false);
              chose(p.onStartOver);
            }}
            className="btn-focus inline-flex h-12 flex-1 items-center justify-center gap-1.5 rounded-full bg-apricot-500 text-[15px] font-semibold text-white"
          >
            <RotateCcw className="h-4 w-4" />
            {w.confirm}
          </button>
          <button onClick={() => setAsking(false)} className="btn-focus h-12 flex-1 rounded-full border border-border text-[15px] font-semibold text-foreground">
            {w.cancel}
          </button>
        </div>
      ) : (
        <div className="mt-2.5 flex items-center gap-1">
          <Step label={w.undo} icon={<Undo2 className="h-4 w-4 rtl:-scale-x-100" />} disabled={!p.steps.canUndo} onClick={p.steps.undo} />
          <Step label={w.redo} icon={<Redo2 className="h-4 w-4 rtl:-scale-x-100" />} disabled={!p.steps.canRedo} onClick={p.steps.redo} />
          <span className="flex-1" />
          <Step label={w.startOver} icon={<RotateCcw className="h-4 w-4" />} onClick={() => setAsking(true)} />
        </div>
      )}
    </Sheet>
  );
}

function Step({ label, icon, disabled, onClick }: { label: string; icon: React.ReactNode; disabled?: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick} disabled={disabled} className="btn-focus inline-flex h-12 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-2xl px-3 text-[14px] font-semibold text-muted-foreground disabled:opacity-35">
      {icon}
      {label}
    </button>
  );
}

/** The picture that will be sent, drawn as the sheet opens; one button sends it — the tap Safari asks for is this one. */
function ShareSheet({ make, w }: { make: () => Promise<MobileShareCard | null>; w: MobileWords }) {
  const [card, setCard] = useState<(MobileShareCard & { url: string }) | null>(null);
  useEffect(() => {
    let gone = false;
    let url = "";
    /*
      a beat later, outside React's own work: the card draws the figure afresh
      into a box of its own, and that drawing can't happen from inside an
      effect — the figure came back empty, and the picture never came
    */
    const id = setTimeout(() => {
      make()
        .then((c) => {
          if (gone || !c) return;
          url = URL.createObjectURL(c.file);
          setCard({ ...c, url });
        })
        .catch(() => {});
    }, 0);
    return () => {
      gone = true;
      clearTimeout(id);
      if (url) URL.revokeObjectURL(url);
    };
    // once, as it opens: nothing changes the design while it is up
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const canShare = !!card && typeof navigator.share === "function" && !!navigator.canShare?.({ files: [card.file], text: card.text });
  return (
    <div className="flex flex-col items-center">
      <div className="flex h-[36dvh] w-full items-center justify-center land:h-[52dvh]">
        {card ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={card.url} alt="" className="max-h-full max-w-full rounded-2xl shadow-lift" />
        ) : (
          <Loader2 className="h-8 w-8 animate-spin text-apricot-500" />
        )}
      </div>
      <button
        disabled={!card}
        onClick={() => {
          if (!card) return;
          if (canShare) navigator.share({ files: [card.file], text: card.text }).catch(() => {});
          else downloadBlob(card.file, card.file.name);
        }}
        className="btn-focus mt-4 inline-flex h-14 w-full items-center justify-center gap-2 rounded-full bg-apricot-500 text-[17px] font-bold text-white shadow-lift disabled:opacity-50"
      >
        <Share className="h-5 w-5" />
        {canShare || !card ? w.share : w.save}
      </button>
    </div>
  );
}

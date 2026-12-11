"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronLeft, ChevronRight, Hand, Loader2, RotateCcw, Share, Shirt, X } from "lucide-react";
import type { ColorFamily, Fabric } from "@/types";
import { useI18n } from "@/lib/i18n/I18nProvider";
import { cn } from "@/lib/utils/cn";
import { fabricBackground } from "@/lib/fabrics/artwork";
import { COLOR_FAMILIES, swatchOrder } from "@/lib/fabrics/filters";
import { downloadBlob } from "@/lib/share/shareCard";
import { useWords, type MobileWords } from "@/components/mobile/words";
import type { PhoneCard, PhoneCategory, PhoneChoices } from "./PhoneLayout";

/*
  The new phone journey's visualizer (a prototype at /m, branch mobile-new).
  The figure fills the screen; on it only the way back. Under it one bar —
  القماش · التصميم · مشاركة — each opening a sheet with one choice at a
  time; a choice is put on at once and the sheet goes. After each change a
  short «تم · تراجع». The skin tone is in التصميم, beside «لها / له»: four
  controls at most on the figure's screen, the bar included.
*/

export interface MobileShareCard {
  file: File;
  text: string;
}

interface Props {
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
  undo: () => void;
  redo: () => void;
  fabric: Fabric;
  fabrics: readonly Fabric[];
  onFabric: (f: Fabric) => void;
  body: { active: string; onPick: (id: string) => void } | null;
  skin: { tones: { id: string; label: string; color: string }[]; active: string; onPick: (id: string) => void } | null;
  looks: PhoneCategory;
  /** «تخصيص»: the pieces, then each part of the piece being cut. */
  parts: PhoneCategory[];
  /** Which piece the parts are for, when more than one is worn. */
  editing: PhoneChoices | null;
  /** A part chosen frames it on the figure; null, the whole figure again. */
  onPart: (id: string | null) => void;
  onStartOver: () => void;
  makeCard: () => Promise<MobileShareCard | null>;
}

type SheetId = "fabric" | "design" | "share";
type Level = { kind: "top" } | { kind: "custom" } | { kind: "part"; id: string } | { kind: "skin" };

const PINCH_SEEN = "mishmishah:m-pinch-seen";

export function MobileLayout(p: Props) {
  const w = useWords();
  const { dir } = useI18n();
  const Back = dir === "rtl" ? ChevronRight : ChevronLeft;
  const [sheet, setSheet] = useState<SheetId | null>(null);
  const [level, setLevel] = useState<Level>({ kind: "top" });
  const [toast, setToast] = useState<{ kind: "done" | "undone"; n: number } | null>(null);
  const [hint, setHint] = useState(false);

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

  /* pinching, said once on this phone */
  useEffect(() => {
    try {
      if (localStorage.getItem(PINCH_SEEN)) return;
      localStorage.setItem(PINCH_SEEN, "1");
    } catch {
      return;
    }
    setHint(true);
    const id = setTimeout(() => setHint(false), 3200);
    return () => clearTimeout(id);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(id);
  }, [toast]);
  const done = () => setToast((t) => ({ kind: "done", n: (t?.n ?? 0) + 1 }));

  const open = (s: SheetId) => {
    setToast(null);
    setSheet(s);
    if (s === "design") {
      setLevel({ kind: "top" });
      p.onPart(null);
    }
  };
  const shut = () => setSheet(null);
  /** A choice made: put on, the sheet away, and the way to take it back. The one already on only puts the sheet away — its «تراجع» would take back the change before it. */
  const chose = (apply: () => void, same = false) => {
    if (!same) apply();
    shut();
    if (!same) done();
  };

  /* a double tap on the figure: the whole figure again — or, with a sheet up, the sheet away */
  const down = useRef<{ x: number; y: number; t: number } | null>(null);
  const lastTap = useRef<{ x: number; y: number; t: number } | null>(null);
  const gestures = {
    ...p.gestures,
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => {
      setHint(false);
      down.current = { x: e.clientX, y: e.clientY, t: performance.now() };
      p.gestures.onPointerDown(e);
    },
    onPointerUp: (e: React.PointerEvent<HTMLDivElement>) => {
      p.gestures.onPointerUp(e);
      const d = down.current;
      down.current = null;
      if ((e.target as Element).closest("button, a")) return;
      if (!d || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 12 || performance.now() - d.t > 300) return;
      if (sheet) return shut();
      const now = performance.now();
      const l = lastTap.current;
      if (l && now - l.t < 350 && Math.hypot(e.clientX - l.x, e.clientY - l.y) < 40) {
        lastTap.current = null;
        p.onWhole();
      } else lastTap.current = { x: e.clientX, y: e.clientY, t: now };
    },
  };

  return (
    <div className="flex h-full w-full flex-col bg-background">
      {/* the stage: the figure, as big as the screen allows */}
      <div ref={p.setStageEl} {...gestures} className="relative min-h-0 flex-1 touch-none select-none overflow-hidden bg-gradient-to-b from-muted/40 to-background">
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
              <div className="flex items-center gap-2 rounded-full bg-foreground/85 px-4 py-2.5 text-[15px] font-semibold text-background shadow-lift">
                <Hand className="h-5 w-5" />
                {w.pinch}
              </div>
            </div>
          )}

          {toast && !sheet && (
            <div className="absolute inset-x-0 bottom-3 flex justify-center">
              <div role="status" className="pointer-events-auto flex h-[52px] items-center gap-2 rounded-full bg-foreground/90 pe-1 ps-4 text-[15px] font-semibold text-background shadow-lift">
                <Check className="h-4 w-4" />
                {toast.kind === "done" ? w.done : w.undone}
                <span aria-hidden className="text-background/50">·</span>
                <button
                  onClick={() => {
                    if (toast.kind === "done") {
                      p.undo();
                      setToast((t) => ({ kind: "undone", n: (t?.n ?? 0) + 1 }));
                    } else {
                      p.redo();
                      done();
                    }
                  }}
                  className="btn-focus h-11 rounded-full px-4 font-bold text-apricot-300"
                >
                  {toast.kind === "done" ? w.undo : w.redo}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {sheet === "fabric" ? (
        <Sheet w={w} title={w.fabric} onClose={shut}>
          <FabricSheet fabric={p.fabric} fabrics={p.fabrics} onPick={(f) => chose(() => p.onFabric(f), f.id === p.fabric.id)} w={w} />
        </Sheet>
      ) : sheet === "design" ? (
        <DesignSheet p={p} w={w} level={level} setLevel={setLevel} onClose={shut} chose={chose} key={level.kind === "part" ? `part-${level.id}` : level.kind} />
      ) : sheet === "share" ? (
        <Sheet w={w} title={w.share} onClose={shut}>
          <ShareSheet make={p.makeCard} w={w} />
        </Sheet>
      ) : (
        <nav className="grid shrink-0 grid-cols-3 border-t border-border bg-card pb-[env(safe-area-inset-bottom)]">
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
    <button onClick={onClick} className={cn("btn-focus flex h-[68px] flex-col items-center justify-center gap-1 text-[13px] font-semibold", main ? "text-apricot-600 dark:text-apricot-400" : "text-foreground")}>
      {icon}
      {label}
    </button>
  );
}

/** A sheet from the bottom: its name, the way up a level, the way out; under them one choice. */
function Sheet({ w, title, onClose, onBack, tall, children }: { w: MobileWords; title: string; onClose: () => void; onBack?: () => void; tall?: boolean; children: React.ReactNode }) {
  const { dir } = useI18n();
  const Back = dir === "rtl" ? ChevronRight : ChevronLeft;
  return (
    <section aria-label={title} className={cn("relative z-30 -mt-5 flex shrink-0 flex-col rounded-t-[28px] border-t border-border bg-card pb-[env(safe-area-inset-bottom)] shadow-lift", tall ? "max-h-[72dvh]" : "max-h-[64dvh]")}>
      <div className="mx-auto mt-2 h-1.5 w-10 shrink-0 rounded-full bg-border" />
      <header className="flex h-12 shrink-0 items-center px-1.5">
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

/** The colours there are fabrics in: a row of dots, «الكل» first. */
function ColourRow({ fabrics, value, onChange, w }: { fabrics: readonly Fabric[]; value: ColorFamily | null; onChange: (c: ColorFamily | null) => void; w: MobileWords }) {
  const { pick } = useI18n();
  const colours = COLOR_FAMILIES.filter((c) => fabrics.some((f) => f.colorFamily === c.id));
  return (
    <div role="group" className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-3">
      <button
        onClick={() => onChange(null)}
        aria-pressed={value === null}
        className={cn("btn-focus h-11 shrink-0 rounded-full border px-4 text-[14px] font-semibold", value === null ? "border-foreground bg-foreground text-background" : "border-border text-foreground")}
      >
        {w.all}
      </button>
      {colours.map((c) => (
        <button
          key={c.id}
          onClick={() => onChange(value === c.id ? null : c.id)}
          aria-pressed={value === c.id}
          aria-label={pick(c.name)}
          title={pick(c.name)}
          className={cn("btn-focus inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2", value === c.id ? "border-foreground" : "border-transparent")}
        >
          <span className="h-8 w-8 rounded-full ring-1 ring-black/15" style={{ backgroundColor: c.hex }} />
        </button>
      ))}
    </div>
  );
}

function FabricSheet({ fabric, fabrics, onPick, w }: { fabric: Fabric; fabrics: readonly Fabric[]; onPick: (f: Fabric) => void; w: MobileWords }) {
  const { pick } = useI18n();
  const [colour, setColour] = useState<ColorFamily | null>(null);
  const shown = useMemo(() => swatchOrder(fabrics).filter((f) => !colour || f.colorFamily === colour), [fabrics, colour]);
  return (
    <>
      <ColourRow fabrics={fabrics} value={colour} onChange={setColour} w={w} />
      <div className="grid grid-cols-2 gap-3">
        {shown.map((f) => (
          <button key={f.id} onClick={() => onPick(f)} aria-pressed={f.id === fabric.id} className="btn-focus text-start">
            <span className={cn("block aspect-[4/3] w-full rounded-2xl ring-1 ring-black/10", f.id === fabric.id && "ring-[3px] ring-apricot-500")} style={fabricBackground(f, { viewCm: 16, elementPx: 170 })} />
            <span className="mt-1.5 block text-[14px] font-semibold leading-tight text-foreground">{pick(f.name)}</span>
          </button>
        ))}
      </div>
    </>
  );
}

/** One picture card: a look, a neckline — put on with a tap. */
function Card({ c, tall, onPick, className }: { c: PhoneCard; tall?: boolean; onPick: (c: PhoneCard) => void; className?: string }) {
  const box = tall ? "aspect-[3/4]" : "aspect-square";
  return (
    <button onClick={() => onPick(c)} aria-pressed={c.active} className={cn("btn-focus text-center", className)}>
      <span className={cn("block overflow-hidden rounded-2xl border-2 bg-muted/40", c.active ? "border-apricot-500" : "border-transparent")}>
        {c.picture && "src" in c.picture ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={c.picture.src} alt="" className={cn("w-full object-cover object-top", box)} />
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

/** The looks in one sideways row, big — so what lies deeper stays in sight under them; the one on is brought into view. */
function Shelf({ cards, onPick }: { cards: PhoneCard[]; onPick: (c: PhoneCard) => void }) {
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    row.current?.querySelector<HTMLElement>("[aria-pressed=true]")?.scrollIntoView({ block: "nearest", inline: "center" });
  }, []);
  return (
    <div ref={row} role="group" className="no-scrollbar -mx-4 flex snap-x gap-3 overflow-x-auto scroll-px-4 px-4 pb-1">
      {cards.map((c) => (
        <Card key={c.id} c={c} tall onPick={onPick} className="w-[38%] shrink-0 snap-start" />
      ))}
    </div>
  );
}

/** Two to four words: one big button each. `same` tells a word already on, where one only can be. */
function Words({ choices, onPick }: { choices: PhoneChoices; onPick: (id: string, same: boolean) => void }) {
  const on = (id: string) => (Array.isArray(choices.active) ? choices.active.includes(id) : choices.active === id);
  return (
    <div role="group" aria-label={choices.label} className="grid grid-cols-2 gap-2.5">
      {choices.choices.map((c) => (
        <button
          key={c.id}
          onClick={() => onPick(c.id, !Array.isArray(choices.active) && choices.active === c.id)}
          aria-pressed={on(c.id)}
          className={cn("btn-focus h-14 rounded-2xl border-2 px-3 text-[15px] font-semibold", on(c.id) ? "border-apricot-500 bg-apricot-500/10 text-foreground" : "border-border text-foreground")}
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

function DesignSheet({
  p,
  w,
  level,
  setLevel,
  onClose,
  chose,
}: {
  p: Props;
  w: MobileWords;
  level: Level;
  setLevel: (l: Level) => void;
  onClose: () => void;
  chose: (apply: () => void, same?: boolean) => void;
}) {
  const { dir } = useI18n();
  const Next = dir === "rtl" ? ChevronLeft : ChevronRight;
  const [asking, setAsking] = useState(false);
  const up = (to: Level) => {
    setLevel(to);
    if (to.kind !== "part") p.onPart(null);
  };

  if (level.kind === "part") {
    const cat = p.parts.find((c) => c.id === level.id);
    return (
      <Sheet w={w} title={cat?.label ?? ""} onClose={onClose} onBack={() => up({ kind: "custom" })}>
        {cat?.cards && <Cards cards={cat.cards} onPick={(c) => chose(c.onPick, c.active)} />}
        {cat?.main && <Words choices={cat.main} onPick={(id, same) => chose(() => cat.main!.onPick(id), same)} />}
        {cat?.follow && (
          <div className="mt-4">
            <p className="mb-2 text-[13px] font-semibold text-muted-foreground">{cat.follow.label}</p>
            <Words choices={cat.follow} onPick={(id, same) => chose(() => cat.follow!.onPick(id), same)} />
          </div>
        )}
      </Sheet>
    );
  }

  if (level.kind === "custom") {
    return (
      <Sheet w={w} title={w.customise} onClose={onClose} onBack={() => up({ kind: "top" })}>
        {p.editing && (
          <div role="group" aria-label={p.editing.label} className="mb-3 flex gap-1 rounded-full bg-muted/70 p-1">
            {p.editing.choices.map((c) => (
              <button
                key={c.id}
                onClick={() => p.editing!.onPick(c.id)}
                aria-pressed={p.editing!.active === c.id}
                className={cn("btn-focus h-11 flex-1 rounded-full px-3 text-[14px] font-semibold", p.editing!.active === c.id ? "bg-card text-foreground shadow-soft" : "text-muted-foreground")}
              >
                {c.label}
              </button>
            ))}
          </div>
        )}
        <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border">
          {p.parts.map((c) => (
            <li key={c.id}>
              <button
                onClick={() => {
                  setLevel({ kind: "part", id: c.id });
                  p.onPart(c.id);
                }}
                className="btn-focus flex h-14 w-full items-center gap-3 px-4 text-start"
              >
                <span className="flex-1 text-[16px] font-semibold text-foreground">{c.label}</span>
                <span className="max-w-[45%] truncate text-[14px] text-muted-foreground">{valueOf(c)}</span>
                <Next className="h-5 w-5 shrink-0 text-muted-foreground" />
              </button>
            </li>
          ))}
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
              onClick={() => chose(() => skin.onPick(s.id), skin.active === s.id)}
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

  /* the top: for her or for him, the looks, and the ways deeper */
  const skinNow = p.skin?.tones.find((s) => s.id === p.skin!.active);
  return (
    <Sheet w={w} title={w.design} onClose={onClose} tall>
      {p.body && (
        <div role="group" className="mb-3 flex gap-1 rounded-full bg-muted/70 p-1">
          {(["female", "male"] as const).map((b) => (
            <button
              key={b}
              onClick={() => p.body!.onPick(b)}
              aria-pressed={p.body!.active === b}
              className={cn("btn-focus h-11 flex-1 rounded-full text-[15px] font-bold", p.body!.active === b ? "bg-card text-foreground shadow-soft" : "text-muted-foreground")}
            >
              {b === "female" ? w.her : w.him}
            </button>
          ))}
        </div>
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
      <ul className="mt-2.5">
        <li>
          {asking ? (
            <div className="flex gap-2 py-1">
              <button
                onClick={() => {
                  setAsking(false);
                  chose(p.onStartOver);
                }}
                className="btn-focus inline-flex h-11 flex-1 items-center justify-center gap-1.5 rounded-full bg-apricot-500 text-[15px] font-semibold text-white"
              >
                <RotateCcw className="h-4 w-4" />
                {w.confirm}
              </button>
              <button onClick={() => setAsking(false)} className="btn-focus h-11 flex-1 rounded-full border border-border text-[15px] font-semibold text-foreground">
                {w.cancel}
              </button>
            </div>
          ) : (
            <button onClick={() => setAsking(true)} className="btn-focus flex h-12 w-full items-center justify-center gap-2 rounded-2xl px-4 text-[15px] font-semibold text-muted-foreground">
              <RotateCcw className="h-4 w-4" />
              {w.startOver}
            </button>
          )}
        </li>
      </ul>
    </Sheet>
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
      <div className="flex h-[36dvh] w-full items-center justify-center">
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

"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Ruler, X } from "lucide-react";
import type { Fabric } from "@/types";
import { useI18n } from "@/lib/i18n/I18nProvider";
import { useVisualizer } from "@/components/providers/VisualizerProvider";
import { fabricById } from "@/lib/data/fabrics";
import { fabricLayers } from "@/lib/fabrics/artwork";
import { isReal } from "@/lib/fabrics/filters";
import { useArabicFirst } from "./ownPage";
import { useWords } from "./words";

/*
  A fabric's page (/fabrics/<id>), laid out for a phone: the fabric big — a
  tap shows it at its real size, with a 5 cm bar to check it by — what it
  is, and one button: «شوفه على تصميم», the visualizer opened in it.
*/
export function MobileFabric({ id }: { id: string }) {
  useArabicFirst();
  const w = useWords();
  const { pick, t, dir } = useI18n();
  const { open } = useVisualizer();
  const [real, setReal] = useState(false);
  const Back = dir === "rtl" ? ChevronRight : ChevronLeft;
  const f = fabricById(id);
  if (!f) return <p className="p-6 text-center text-[17px] font-semibold">{w.notFound}</p>;
  /* an offset repeat on a layer sheared as the dress's pattern is — see `fabricLayers` */
  const cloth = fabricLayers(f, { viewCm: 24, elementPx: 358 });

  return (
    <div className="mx-auto flex min-h-[100dvh] max-w-md flex-col">
      <header className="flex h-14 items-center px-2">
        <Link href="/" className="btn-focus inline-flex h-11 items-center gap-1 rounded-full pe-4 ps-2 text-[16px] font-semibold text-foreground">
          <Back className="h-6 w-6" />
          {w.fabrics}
        </Link>
      </header>

      {/* the fabric, big; a tap, at its real size */}
      <button
        onClick={() => setReal(true)}
        aria-label={w.realSize}
        className="btn-focus relative mx-4 block aspect-[5/4] overflow-hidden rounded-3xl ring-1 ring-black/10"
        style={cloth.box}
      >
        {cloth.layer && <span aria-hidden data-cloth-layer style={cloth.layer} />}
        <span className="absolute bottom-3 end-3 inline-flex h-11 items-center gap-1.5 rounded-full bg-card/95 px-4 text-[15px] font-semibold text-foreground shadow-soft">
          <Ruler className="h-5 w-5 text-apricot-500" />
          {w.realSize}
        </span>
      </button>

      <div className="px-5 pt-5">
        <h1 className="text-[28px] font-bold leading-tight">{pick(f.name)}</h1>
        <dl className="mt-4 divide-y divide-border overflow-hidden rounded-2xl border border-border">
          <Row label={w.type} value={t(`material.${f.material}`)} />
          {f.source === "image" && f.widthCm ? <Row label={w.width} value={`${f.widthCm} ${w.cm}`} /> : null}
          <Row label={w.source} value={isReal(f) ? w.real : w.sample} />
        </dl>
      </div>

      {/* the one thing to do here */}
      <div className="sticky bottom-0 mt-auto bg-background px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-4">
        <button onClick={() => open(f)} className="btn-focus h-14 w-full rounded-full bg-apricot-500 text-[18px] font-bold text-white shadow-lift">
          {w.seeIt}
        </button>
      </div>

      {real && <RealSize fabric={f} onClose={() => setReal(false)} />}
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex h-14 items-center justify-between px-4">
      <dt className="text-[15px] text-muted-foreground">{label}</dt>
      <dd className="text-[16px] font-semibold text-foreground">{value}</dd>
    </div>
  );
}

/*
  Its real size on the screen. A browser is not told how big its screen is,
  so this is the iPhones' own: 460 dots an inch at 3× (about 60 CSS pixels a
  centimetre), 326 at 2× (64); a 5 cm bar to check it against a ruler.
*/
function pxPerCm(): number {
  const dpr = window.devicePixelRatio || 1;
  const touch = window.matchMedia("(pointer: coarse)").matches;
  if (!touch) return 96 / 2.54;
  return dpr >= 3 ? 460 / 3 / 2.54 : 326 / 2 / 2.54;
}

function RealSize({ fabric, onClose }: { fabric: Fabric; onClose: () => void }) {
  const w = useWords();
  const [size, setSize] = useState<{ width: number; perCm: number } | null>(null);
  useEffect(() => setSize({ width: window.innerWidth, perCm: pxPerCm() }), []);
  const cloth = size ? fabricLayers(fabric, { viewCm: size.width / size.perCm, elementPx: size.width }) : null;
  return (
    <div className="fixed inset-0 z-[96] overflow-hidden bg-background" style={cloth?.box}>
      {cloth?.layer && <div aria-hidden data-cloth-layer style={cloth.layer} />}
      <button onClick={onClose} aria-label={w.close} className="btn-focus absolute end-3 top-3 inline-flex h-11 w-11 items-center justify-center rounded-full bg-card/95 text-foreground shadow-soft">
        <X className="h-6 w-6" />
      </button>
      {size && (
        <div className="absolute bottom-[calc(1.5rem+env(safe-area-inset-bottom))] start-4 rounded-xl bg-card/95 px-3 py-2 shadow-soft">
          <div className="h-2 rounded-full bg-foreground" style={{ width: `${5 * size.perCm}px` }} />
          <div className="mt-1 text-[13px] font-semibold text-foreground">5 {w.cm}</div>
        </div>
      )}
    </div>
  );
}

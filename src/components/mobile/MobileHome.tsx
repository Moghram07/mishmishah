"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Menu, X } from "lucide-react";
import type { ColorFamily, Fabric } from "@/types";
import { useI18n } from "@/lib/i18n/I18nProvider";
import { cn } from "@/lib/utils/cn";
import { offeredFabrics } from "@/lib/data/fabrics";
import { fabricBackground } from "@/lib/fabrics/artwork";
import { COLOR_FAMILIES, isReal, swatchOrder } from "@/lib/fabrics/filters";
import { FeedbackLink } from "@/components/feedback/Feedback";
import { useWords } from "./words";

/*
  The new phone journey's home (a prototype at /m, branch mobile-new): the
  fabrics, big, the real ones first and widest; one colour filter. A fabric
  opens its page.
*/
export function MobileHome() {
  const w = useWords();
  const { pick, t, toggleLocale } = useI18n();
  const [colour, setColour] = useState<ColorFamily | null>(null);
  const [menu, setMenu] = useState(false);
  const all = useMemo(() => swatchOrder(offeredFabrics), []);
  const shown = useMemo(() => (colour ? all.filter((f) => f.colorFamily === colour) : all), [all, colour]);
  const colours = COLOR_FAMILIES.filter((c) => all.some((f) => f.colorFamily === c.id));
  const real = shown.filter(isReal);
  const rest = shown.filter((f) => !isReal(f));

  return (
    <div className="mx-auto max-w-md pb-[calc(2rem+env(safe-area-inset-bottom))]">
      <header className="sticky top-0 z-10 flex h-14 items-center justify-between bg-background px-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo-apricot.png" alt="مشمشة" className="h-8 w-auto" />
        <button onClick={() => setMenu(true)} aria-label={w.menu} className="btn-focus inline-flex h-11 w-11 items-center justify-center rounded-full text-foreground">
          <Menu className="h-6 w-6" />
        </button>
      </header>

      <h1 className="px-4 pb-3 pt-1 text-[30px] font-bold leading-tight">{w.fabrics}</h1>

      {/* one filter: the colour */}
      <div role="group" className="no-scrollbar flex gap-2 overflow-x-auto px-4 pb-4">
        <button
          onClick={() => setColour(null)}
          aria-pressed={colour === null}
          className={cn("btn-focus h-11 shrink-0 rounded-full border px-4 text-[14px] font-semibold", colour === null ? "border-foreground bg-foreground text-background" : "border-border")}
        >
          {w.all}
        </button>
        {colours.map((c) => (
          <button
            key={c.id}
            onClick={() => setColour(colour === c.id ? null : c.id)}
            aria-pressed={colour === c.id}
            aria-label={pick(c.name)}
            title={pick(c.name)}
            className={cn("btn-focus inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2", colour === c.id ? "border-foreground" : "border-transparent")}
          >
            <span className="h-8 w-8 rounded-full ring-1 ring-black/15" style={{ backgroundColor: c.hex }} />
          </button>
        ))}
      </div>

      {/* the real fabrics: one to a row, the widest pictures */}
      <div className="grid gap-4 px-4">
        {real.map((f) => (
          <Tile key={f.id} fabric={f} wide label={`${t(`material.${f.material}`)} · ${w.real}`} name={pick(f.name)} />
        ))}
      </div>
      <div className={cn("grid grid-cols-2 gap-x-3 gap-y-4 px-4", real.length > 0 && "pt-4")}>
        {rest.map((f) => (
          <Tile key={f.id} fabric={f} label={t(`material.${f.material}`)} name={pick(f.name)} />
        ))}
      </div>

      {/* the site's menu: the language, and the beta with the way to send feedback */}
      {menu && (
        <div className="fixed inset-0 z-[95] flex flex-col justify-end bg-charcoal/40" onClick={() => setMenu(false)}>
          <div className="rounded-t-[28px] bg-card px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-2" onClick={(e) => e.stopPropagation()}>
            <div className="mx-auto mb-1 h-1.5 w-10 rounded-full bg-border" />
            <div className="flex justify-end">
              <button onClick={() => setMenu(false)} aria-label={w.close} className="btn-focus inline-flex h-11 w-11 items-center justify-center rounded-full text-muted-foreground">
                <X className="h-6 w-6" />
              </button>
            </div>
            <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border">
              <li>
                <button onClick={toggleLocale} className="btn-focus flex h-14 w-full items-center px-4 text-start text-[16px] font-semibold">
                  {w.language}
                </button>
              </li>
              <li>
                <FeedbackLink className="btn-focus flex h-14 w-full items-center px-4 text-start text-[16px] font-semibold">{w.feedback}</FeedbackLink>
              </li>
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}

function Tile({ fabric, name, label, wide }: { fabric: Fabric; name: string; label: string; wide?: boolean }) {
  return (
    <Link href={`/m/f/${fabric.id}`} className="btn-focus block rounded-2xl">
      <span
        className={cn("block w-full rounded-2xl ring-1 ring-black/10", wide ? "aspect-[4/3]" : "aspect-square")}
        style={fabricBackground(fabric, { viewCm: wide ? 26 : 16, elementPx: wide ? 358 : 171 })}
      />
      <span className="mt-2 block text-[16px] font-semibold leading-tight text-foreground">{name}</span>
      <span className="block text-[13px] text-muted-foreground">{label}</span>
    </Link>
  );
}

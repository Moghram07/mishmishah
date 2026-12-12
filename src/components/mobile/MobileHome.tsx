"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Menu, X } from "lucide-react";
import type { ColorFamily, Fabric } from "@/types";
import { useI18n } from "@/lib/i18n/I18nProvider";
import { useTheme } from "@/lib/theme/ThemeProvider";
import { useVisualizer } from "@/components/providers/VisualizerProvider";
import { cn } from "@/lib/utils/cn";
import { offeredFabrics } from "@/lib/data/fabrics";
import { fabricBackground } from "@/lib/fabrics/artwork";
import { COLOR_FAMILIES } from "@/lib/fabrics/filters";
import { shopJoinMailto } from "@/lib/contact";
import { Logo } from "@/components/ui/Logo";
import { FeedbackEmail, FeedbackLink } from "@/components/feedback/Feedback";
import { DrawnPicture } from "@/components/visualizer/DrawnPicture";
import { homeTiles } from "./homeTiles";
import { PHONE_QUERY, useArabicFirst } from "./ownPage";
import { useWords } from "./words";

/*
  The phone's home (under 1024 px; desktop's home is the site's own): the
  fabrics, big — the first real one on a dress, then the other real ones,
  the printed samples, the plain ones; one colour filter. A fabric opens
  its page. The site's bar and footer step aside for it, so its menu
  carries what they would: the pages, the language, the theme, selling,
  and the beta with the way to send feedback.
*/
export function MobileHome() {
  useArabicFirst();
  const w = useWords();
  const { pick, t } = useI18n();
  const [colour, setColour] = useState<ColorFamily | null>(null);
  const [menu, setMenu] = useState(false);
  const tiles = useMemo(() => homeTiles(offeredFabrics, colour), [colour]);
  const colours = useMemo(() => COLOR_FAMILIES.filter((c) => offeredFabrics.some((f) => f.colorFamily === c.id)), []);
  const kind = (f: Fabric) => (f.source === "image" ? `${t(`material.${f.material}`)} · ${w.real}` : t(`material.${f.material}`));

  return (
    <div className="mx-auto max-w-md pb-[calc(2rem+env(safe-area-inset-bottom))]">
      <header className="sticky top-0 z-10 flex h-14 items-center justify-between bg-background pe-2 ps-4">
        <Logo href={null} size={30} />
        <button onClick={() => setMenu(true)} aria-label={w.menu} aria-expanded={menu} className="btn-focus inline-flex h-11 w-11 items-center justify-center rounded-full text-foreground">
          <Menu className="h-6 w-6" />
        </button>
      </header>

      <h1 className="px-4 pb-3 pt-1 text-[30px] font-bold leading-tight">{w.fabrics}</h1>

      {/* one filter: the colour */}
      <div role="group" aria-label={w.colour} className="no-scrollbar flex gap-2 overflow-x-auto px-4 pb-4">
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

      {/* the first real fabric on a dress, then the other real ones: one to a row, the widest pictures */}
      <div className="grid gap-4 px-4">
        {tiles.dress && <DressTile fabric={tiles.dress} name={pick(tiles.dress.name)} label={kind(tiles.dress)} />}
        {tiles.real.map((f) => (
          <Tile key={f.id} fabric={f} wide name={pick(f.name)} label={kind(f)} />
        ))}
      </div>
      {/* the printed samples, then the plain ones: two to a row */}
      <div className={cn("grid grid-cols-2 gap-x-3 gap-y-4 px-4", (tiles.dress || tiles.real.length > 0) && "pt-4")}>
        {[...tiles.printed, ...tiles.plain].map((f) => (
          <Tile key={f.id} fabric={f} name={pick(f.name)} label={kind(f)} />
        ))}
      </div>

      {menu && <HomeMenu onClose={() => setMenu(false)} />}
    </div>
  );
}

/** The site's menu, as a sheet: the pages, the language, the theme, selling, the beta and its feedback. */
function HomeMenu({ onClose }: { onClose: () => void }) {
  const w = useWords();
  const { t, toggleLocale } = useI18n();
  const { theme, toggleTheme } = useTheme();
  const { open } = useVisualizer();
  const row = "btn-focus flex h-14 w-full items-center px-4 text-start text-[16px] font-semibold text-foreground";
  return (
    <div className="fixed inset-0 z-[95] flex flex-col justify-end bg-charcoal/40" onClick={onClose}>
      <div role="dialog" aria-label={w.menu} className="rounded-t-[28px] bg-card px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-2" onClick={(e) => e.stopPropagation()}>
        <div className="mx-auto mb-1 h-1.5 w-10 rounded-full bg-border" />
        <div className="flex justify-end">
          <button onClick={onClose} aria-label={w.close} className="btn-focus inline-flex h-11 w-11 items-center justify-center rounded-full text-muted-foreground">
            <X className="h-6 w-6" />
          </button>
        </div>
        <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border">
          <li>
            <Link href="/discover" className={row}>
              {t("nav.discover")}
            </Link>
          </li>
          <li>
            <button
              onClick={() => {
                onClose();
                open();
              }}
              className={row}
            >
              {t("nav.visualizer")}
            </button>
          </li>
          <li>
            <button onClick={toggleLocale} className={row}>
              {w.language}
            </button>
          </li>
          <li>
            <button onClick={toggleTheme} className={row}>
              {theme === "dark" ? w.lightMode : w.darkMode}
            </button>
          </li>
          <li>
            <a href={shopJoinMailto()} className={row}>
              {t("nav.sell")}
            </a>
          </li>
          <li>
            <FeedbackLink className={cn(row, "text-apricot-600 dark:text-apricot-400")}>{w.feedback}</FeedbackLink>
          </li>
        </ul>
        <FeedbackEmail className="mt-3 px-1" />
      </div>
    </div>
  );
}

function Tile({ fabric, name, label, wide }: { fabric: Fabric; name: string; label: string; wide?: boolean }) {
  return (
    <Link href={`/fabrics/${fabric.id}`} className="btn-focus block rounded-2xl">
      <span
        className={cn("block w-full rounded-2xl ring-1 ring-black/10", wide ? "aspect-[4/3]" : "aspect-square")}
        style={fabricBackground(fabric, { viewCm: wide ? 26 : 16, elementPx: wide ? 358 : 171 })}
      />
      <span className="mt-2 block text-[16px] font-semibold leading-tight text-foreground">{name}</span>
      <span className="block text-[13px] text-muted-foreground">{label}</span>
    </Link>
  );
}

/*
  The first tile: a real fabric on a dress — the figure drawn in it on the
  phone, as the visualizer opens on it, beside the cloth itself. What draws
  it is fetched only then, so the home stays light.
*/
function DressTile({ fabric, name, label }: { fabric: Fabric; name: string; label: string }) {
  const { theme } = useTheme();
  const dark = theme === "dark";
  const key = JSON.stringify(["home-dress", fabric.id, dark]);
  const draw = async () => {
    if (!window.matchMedia(PHONE_QUERY).matches) return null;
    const [{ clothsOf, drawPicture }, { plainWorn }, { DEFAULT_SKIN_TONE }] = await Promise.all([
      import("@/components/visualizer/lookPictures"),
      import("@/lib/visualizer/lookInFabric"),
      import("@/lib/data/skinTones"),
    ]);
    const drawn = { bodyType: "female" as const, skinTone: DEFAULT_SKIN_TONE, worn: plainWorn("female", fabric), direction: 0 };
    return drawPicture(key, drawn, clothsOf(drawn, fabric), dark, undefined, true);
  };
  return (
    <Link href={`/fabrics/${fabric.id}`} data-dress-tile className="btn-focus block rounded-2xl">
      <span className="grid aspect-[4/3] grid-cols-2 overflow-hidden rounded-2xl ring-1 ring-black/10">
        <span className="block bg-muted/60 px-2 py-3">
          <DrawnPicture key={key} id={key} color={fabric.color} draw={draw} className="h-full w-full object-contain" />
        </span>
        <span className="block" style={fabricBackground(fabric, { viewCm: 13, elementPx: 179 })} />
      </span>
      <span className="mt-2 block text-[16px] font-semibold leading-tight text-foreground">{name}</span>
      <span className="block text-[13px] text-muted-foreground">{label}</span>
    </Link>
  );
}

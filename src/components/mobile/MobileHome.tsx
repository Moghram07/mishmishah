"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, Check, Menu, X } from "lucide-react";
import type { Fabric } from "@/types";
import { useI18n } from "@/lib/i18n/I18nProvider";
import { useTheme } from "@/lib/theme/ThemeProvider";
import { useVisualizer } from "@/components/providers/VisualizerProvider";
import { cn } from "@/lib/utils/cn";
import { offeredFabrics } from "@/lib/data/fabrics";
import { fabricBackground } from "@/lib/fabrics/artwork";
import { shopJoinMailto } from "@/lib/contact";
import { Logo } from "@/components/ui/Logo";
import { FeedbackEmail, FeedbackLink } from "@/components/feedback/Feedback";
import { DrawnPicture } from "@/components/visualizer/DrawnPicture";
import { homeTiles } from "./homeTiles";
import { PHONE_QUERY, useArabicFirst } from "./ownPage";
import { useWords } from "./words";

/*
  The phone's home (under 1024 px; desktop's home is the site's own). One line
  says what Mishmishah does, and the first card shows it: a real fabric, then
  the dress cut from it, with one button to see it on a design — a row of such
  cards to swipe once there is more than one. Then our samples, drawn rather
  than real, as the heading of each says once: the patterns as one row to
  swipe, the plain colours as two rows of rounds. A fabric opens its page. The
  site's bar and footer step aside for it, so its menu carries what they
  would: the pages, the language, the theme, selling, and the beta with the
  way to send feedback.
*/
export function MobileHome({ fabrics = offeredFabrics }: { fabrics?: readonly Fabric[] }) {
  useArabicFirst();
  const w = useWords();
  const { pick } = useI18n();
  const [menu, setMenu] = useState(false);
  const tiles = useMemo(() => homeTiles(fabrics), [fabrics]);
  /* the real cards drawn so far along their row: the ones in view and the next */
  const [reach, setReach] = useState(2);

  return (
    <div className="mx-auto max-w-md pb-[calc(2rem+env(safe-area-inset-bottom))]">
      <header className="sticky top-0 z-10 flex h-14 items-center justify-between bg-background pe-2 ps-4">
        <Logo href={null} size={30} />
        <button onClick={() => setMenu(true)} aria-label={w.menu} aria-expanded={menu} className="btn-focus inline-flex h-11 w-11 items-center justify-center rounded-full text-foreground">
          <Menu className="h-6 w-6" />
        </button>
      </header>

      <h1 className="text-balance px-4 pb-4 pt-0.5 text-[22px] font-extrabold leading-[1.45]">{w.promise}</h1>

      {/* the real fabrics, each beside its dress: one card, or a row of them to swipe */}
      {tiles.real.length === 1 && (
        <div className="px-4">
          <RealCard fabric={tiles.real[0]} />
        </div>
      )}
      {tiles.real.length > 1 && (
        <section aria-labelledby="home-real">
          <Heading id="home-real" first>
            {w.realFabrics}
          </Heading>
          <div
            onScroll={(e) => {
              const row = e.currentTarget;
              const card = row.firstElementChild?.firstElementChild?.getBoundingClientRect().width || row.clientWidth;
              const shown = Math.ceil((Math.abs(row.scrollLeft) + row.clientWidth) / card);
              setReach((r) => Math.max(r, shown + 1));
            }}
            className="no-scrollbar snap-x snap-mandatory scroll-px-4 overflow-x-auto pb-6 pt-1"
          >
            <div className="flex w-max gap-3 px-4">
              {tiles.real.map((f, i) => (
                <RealCard key={f.id} fabric={f} inRow drawn={i < reach} />
              ))}
            </div>
          </div>
        </section>
      )}

      {/* our samples, drawn: the patterns in one row, the plain colours in two rows of rounds */}
      {tiles.printed.length > 0 && (
        <section aria-labelledby="home-patterns">
          <Heading id="home-patterns" note={w.drawn} first={tiles.real.length === 0}>
            {w.patterns}
          </Heading>
          <Swipe>
            {tiles.printed.map((f) => (
              <Link key={f.id} href={`/fabrics/${f.id}`} className="btn-focus block w-[104px] shrink-0 rounded-2xl">
                <span className="block aspect-square rounded-2xl shadow-[inset_0_0_0_1px_rgba(0,0,0,0.08)]" style={fabricBackground(f, { viewCm: 10, elementPx: 104 })} />
                <span className="mt-1.5 line-clamp-2 text-[13px] font-bold leading-snug text-foreground">{pick(f.name)}</span>
              </Link>
            ))}
          </Swipe>
        </section>
      )}
      {tiles.plain.length > 0 && (
        <section aria-labelledby="home-plain">
          <Heading id="home-plain" note={w.drawn}>
            {w.plains}
          </Heading>
          <Swipe rounds>
            {tiles.plain.map((f) => (
              <Link key={f.id} href={`/fabrics/${f.id}`} className="btn-focus flex flex-col items-center rounded-2xl pt-0.5 text-center">
                <span className="block h-[52px] w-[52px] rounded-full shadow-[inset_0_0_0_1px_rgba(0,0,0,0.14)] dark:shadow-[inset_0_0_0_1px_rgba(255,255,255,0.16)]" style={round(f)} />
                <span className="mt-1.5 line-clamp-2 px-0.5 text-[12px] font-semibold leading-tight text-foreground">{pick(f.name)}</span>
              </Link>
            ))}
          </Swipe>
        </section>
      )}

      {menu && <HomeMenu onClose={() => setMenu(false)} />}
    </div>
  );
}

/**
 * A plain colour's round: its cloth, or — where the cloth's surface is finer
 * than the round can show — its colour alone, without the faint hatch a big
 * tile uses for it, which on a small round reads as stripes.
 */
function round(fabric: Fabric): React.CSSProperties {
  const style = fabricBackground(fabric, { viewCm: 16, elementPx: 52 });
  return String(style.backgroundImage).startsWith("url(") ? style : { backgroundColor: style.backgroundColor };
}

/** A section's heading, with what its fabrics are said once beside it. */
function Heading({ id, note, first, children }: { id: string; note?: string; first?: boolean; children: React.ReactNode }) {
  return (
    <div className={cn("mx-4 mb-3 flex items-baseline justify-between gap-2", first ? "mt-1" : "mt-7")}>
      <h2 id={id} className="text-[19px] font-extrabold leading-tight">
        {children}
      </h2>
      {note && <span className="text-[13px] font-semibold text-muted-foreground">{note}</span>}
    </div>
  );
}

/**
 * A row to swipe, fading out at its far end so more reads as more; `rounds`,
 * two rows of them. Its things sit on a strip of their own, whose end
 * padding — wider than the fade — keeps the last one clear of it once the
 * row is swiped to its end (a strip's padding is its own, where a scroller's
 * end padding is one Safari can leave out).
 */
function Swipe({ rounds, children }: { rounds?: boolean; children: React.ReactNode }) {
  return (
    <div className="relative">
      <div className="no-scrollbar overflow-x-auto pb-1">
        <div className={cn("w-max pe-9", rounds ? "grid auto-cols-[66px] grid-flow-col grid-rows-2 gap-x-0.5 gap-y-3.5 ps-2.5" : "flex gap-2.5 ps-4")}>{children}</div>
      </div>
      <span aria-hidden className="pointer-events-none absolute inset-y-0 end-0 w-7 bg-gradient-to-r from-transparent to-background rtl:bg-gradient-to-l" />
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

/**
 * The size the home's dress is drawn at: the card's frame (192 × 320) at one
 * and a half, which the canvas doubles — three device pixels to each of the
 * frame's on an iPhone, so the bigger figure stays sharp.
 */
const HOME_FIGURE = { width: 288, height: 480 };

/** What the card draws the fabric on: her dress, his thobe, or — cut for neither — a design it suits. */
function shownOn(fabric: Fabric, w: ReturnType<typeof useWords>) {
  const cutFor = (id: string) => fabric.suits.length === 0 || fabric.suits.includes(id);
  return cutFor("female-dress") ? w.onDress : cutFor("male-thobe") ? w.onThobe : w.onDesign;
}

/*
  A real fabric's card: the cloth, an arrow, the dress cut from it, bigger —
  drawn in it on the phone, as the visualizer opens on it — then its name and
  type, and one button to see it on a design. The card opens the fabric's
  page; the button, the visualizer. What draws the dress is fetched only
  then, so the home stays light; in a row, only the cards swiped near are
  drawn (`drawn`), the rest keep their cloth's colour.
*/
function RealCard({ fabric, inRow, drawn = true }: { fabric: Fabric; inRow?: boolean; drawn?: boolean }) {
  const w = useWords();
  const { pick, t } = useI18n();
  const { theme } = useTheme();
  const { open } = useVisualizer();
  const dark = theme === "dark";
  const key = JSON.stringify(["home-dress", fabric.id, dark, HOME_FIGURE.width]);
  const name = pick(fabric.name);
  const draw = async () => {
    if (!window.matchMedia(PHONE_QUERY).matches) return null;
    const [{ clothsOf, drawPicture }, { plainWorn, sidesFor }, { DEFAULT_SKIN_TONE }] = await Promise.all([
      import("@/components/visualizer/lookPictures"),
      import("@/lib/visualizer/lookInFabric"),
      import("@/lib/data/skinTones"),
    ]);
    const body = sidesFor(fabric)[0];
    const outfit = { bodyType: body, skinTone: DEFAULT_SKIN_TONE, worn: plainWorn(body, fabric), direction: 0 };
    return drawPicture(key, outfit, clothsOf(outfit, fabric), dark, HOME_FIGURE, true);
  };
  const caption = "text-[13px] font-extrabold text-muted-foreground";
  return (
    <div className={cn("overflow-hidden rounded-3xl bg-card shadow-[0_0_0_1px_hsl(var(--border)),0_14px_32px_-20px_rgba(60,30,10,0.45)]", inRow && "w-[min(86vw,385px)] shrink-0 snap-start")}>
      <Link href={`/fabrics/${fabric.id}`} data-dress-tile aria-label={`${name} · ${w.real}`} className="btn-focus block rounded-t-3xl">
        <span className={cn("flex items-center justify-center gap-1 bg-muted/70 px-2.5 pb-3", inRow ? "pt-3" : "pt-4")}>
          <span className="flex flex-col items-center gap-2">
            <span
              className={cn("relative block rounded-2xl shadow-[inset_0_0_0_1px_rgba(0,0,0,0.1)]", inRow ? "h-[120px] w-[92px]" : "h-[136px] w-[104px]")}
              style={fabricBackground(fabric, { viewCm: 8, elementPx: inRow ? 92 : 104 })}
            >
              <span className="absolute start-1.5 top-1.5 inline-flex items-center gap-0.5 whitespace-nowrap rounded-full bg-apricot-50 px-1.5 text-[11.5px] font-extrabold leading-[22px] text-apricot-700 shadow-soft">
                <Check className="h-3 w-3" strokeWidth={3} aria-hidden />
                {w.real}
              </span>
            </span>
            <span className={caption}>{w.fabric}</span>
          </span>
          <ArrowRight aria-hidden className="h-7 w-7 shrink-0 text-apricot-500 rtl:-scale-x-100" strokeWidth={2.4} />
          <span className="flex flex-col items-center gap-2">
            <span className={cn("block", inRow ? "h-[280px] w-[168px]" : "h-[320px] w-[192px]")}>
              {drawn ? (
                <DrawnPicture key={key} id={key} color={fabric.color} draw={draw} className="h-full w-full object-contain" />
              ) : (
                <span aria-hidden className="block h-full w-full" style={{ backgroundColor: fabric.color }} />
              )}
            </span>
            <span className={caption}>{shownOn(fabric, w)}</span>
          </span>
        </span>
        <span className="block px-4 pt-3.5">
          <span className="block text-[18px] font-extrabold leading-snug text-foreground">{name}</span>
          <span className="mt-0.5 block text-[14px] text-muted-foreground">{t(`material.${fabric.material}`)}</span>
        </span>
      </Link>
      <div className="px-4 pb-4 pt-3.5">
        <button onClick={() => open(fabric)} className="btn-focus h-14 w-full rounded-full bg-apricot-500 text-[18px] font-bold text-white shadow-lift">
          {w.seeIt}
        </button>
      </div>
    </div>
  );
}

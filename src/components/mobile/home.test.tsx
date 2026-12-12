import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { I18nProvider } from "@/lib/i18n/I18nProvider";
import { ThemeProvider } from "@/lib/theme/ThemeProvider";
import { VisualizerProvider } from "@/components/providers/VisualizerProvider";
import { fabricById, offeredFabrics } from "@/lib/data/fabrics";
import { hasPrint, isReal } from "@/lib/fabrics/filters";
import { homeTiles } from "./homeTiles";
import { MobileHome } from "./MobileHome";
import { MobileFabric } from "./MobileFabric";

/**
 * The phone's home and a fabric's page (round 2 of the phone rethink,
 * 2026-12-12): the first tile the real fabric on a dress, then the real
 * fabrics, the printed samples, the plain ones; one colour filter. A
 * fabric's page: the fabric big, its real size, what it is, one button.
 * English renders first, as the site's server does.
 */
const wrap = (node: React.ReactNode) =>
  renderToStaticMarkup(
    <I18nProvider>
      <ThemeProvider>
        <VisualizerProvider>{node}</VisualizerProvider>
      </ThemeProvider>
    </I18nProvider>
  );
const hrefs = (html: string) => [...html.matchAll(/href="\/fabrics\/([^"]+)"/g)].map((m) => m[1]);

describe("the phone's home", () => {
  it("puts the first real fabric on a dress first, then the real ones, the printed samples, the plain ones", () => {
    const t = homeTiles(offeredFabrics, null);
    expect(t.dress && isReal(t.dress)).toBe(true);
    expect(t.real.every(isReal)).toBe(true);
    expect(t.printed.length).toBeGreaterThan(0);
    expect(t.printed.every((f) => !isReal(f) && hasPrint(f))).toBe(true);
    expect(t.plain.length).toBeGreaterThan(0);
    expect(t.plain.every((f) => !isReal(f) && !hasPrint(f))).toBe(true);
    // every fabric once
    const all = [t.dress!, ...t.real, ...t.printed, ...t.plain].map((f) => f.id);
    expect(new Set(all).size).toBe(offeredFabrics.length);
  });

  it("shows only the colour chosen — the dress too, when its fabric is not that colour", () => {
    const t = homeTiles(offeredFabrics, "green");
    const shown = [...(t.dress ? [t.dress] : []), ...t.real, ...t.printed, ...t.plain];
    expect(shown.length).toBeGreaterThan(0);
    expect(shown.every((f) => f.colorFamily === "green")).toBe(true);
    const real = offeredFabrics.find(isReal)!;
    expect(homeTiles(offeredFabrics, real.colorFamily).dress?.id).toBe(real.id);
    const other = offeredFabrics.find((f) => !offeredFabrics.some((r) => isReal(r) && r.colorFamily === f.colorFamily))!;
    expect(homeTiles(offeredFabrics, other.colorFamily).dress).toBeNull();
  });

  it("lays them out in that order, each opening its page, the dress in its fabric's colour while it is drawn", () => {
    const html = wrap(<MobileHome />);
    const t = homeTiles(offeredFabrics, null);
    expect(hrefs(html)).toEqual([t.dress!, ...t.real, ...t.printed, ...t.plain].map((f) => f.id));
    const dress = html.slice(html.indexOf("data-dress-tile"));
    expect(dress).toMatch(new RegExp(`background-color:${t.dress!.color}`, "i"));
    // one filter: all, and a swatch for each colour there is
    expect(html).toMatch(/aria-pressed="true"[^>]*>All</);
    expect((html.match(/aria-label="[^"]+" title=/g) ?? []).length).toBeGreaterThan(3);
    // the site's menu is a button away, closed until asked
    expect(html).toContain('aria-label="Menu" aria-expanded="false"');
  });
});

describe("a fabric's page", () => {
  it("says what a real fabric is — its type, its width, where it is from — with one button", () => {
    const real = offeredFabrics.find(isReal)!;
    const html = wrap(<MobileFabric id={real.id} />);
    expect(html).toContain(`<h1 class="text-[28px] font-bold leading-tight">${real.name.en}</h1>`);
    expect(html).toMatch(/<dt[^>]*>Type<\/dt><dd[^>]*>[^<]+<\/dd>/);
    const width = (real as { widthCm?: number }).widthCm;
    expect(width).toBeGreaterThan(0);
    expect(html).toMatch(new RegExp(`<dt[^>]*>Width</dt><dd[^>]*>${width} cm</dd>`));
    expect(html).toMatch(/<dt[^>]*>Source<\/dt><dd[^>]*>Real fabric<\/dd>/);
    expect(html).toContain("Real size");
    expect((html.match(/See it on a design/g) ?? []).length).toBe(1);
    expect(html).toContain('href="/"');
  });

  it("gives a sample no width, as it has none", () => {
    const sample = fabricById("fb-apricot-linen")!;
    const html = wrap(<MobileFabric id={sample.id} />);
    expect(html).not.toContain(">Width<");
    expect(html).toMatch(/<dt[^>]*>Source<\/dt><dd[^>]*>Sample<\/dd>/);
  });
});

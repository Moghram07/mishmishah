import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { I18nProvider } from "@/lib/i18n/I18nProvider";
import { ThemeProvider } from "@/lib/theme/ThemeProvider";
import { VisualizerProvider } from "@/components/providers/VisualizerProvider";
import { fabricById, offeredFabrics } from "@/lib/data/fabrics";
import { COLOR_FAMILIES, hasPrint, isReal, patternOf } from "@/lib/fabrics/filters";
import { fabricRepeat, repeatShear } from "@/lib/fabrics/patterns";
import { HOME_FIRST, PICTURE_LIKE, homeTiles } from "./homeTiles";
import { MobileHome } from "./MobileHome";
import { MobileFabric } from "./MobileFabric";

/**
 * The phone's home and a fabric's page. The home (2026-12-13): one line on
 * what Mishmishah does; the real fabric beside the dress cut from it, with one
 * button — a row of them to swipe once there are two; then our samples, said
 * once in each heading to be drawn: the patterns in a row (the six that read
 * as cloth first, the ones that read as pictures last), the plain colours in
 * rounds (one of each colour first); no colour filter. A fabric's page
 * (2026-12-12): the fabric big, its real size, what it is, one button.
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
  it("puts the real fabrics first, then the printed samples, then the plain ones — every fabric once", () => {
    const t = homeTiles(offeredFabrics);
    expect(t.real.length).toBeGreaterThan(0);
    expect(t.real.every(isReal)).toBe(true);
    expect(t.printed.length).toBeGreaterThan(0);
    expect(t.printed.every((f) => !isReal(f) && hasPrint(f))).toBe(true);
    expect(t.plain.length).toBeGreaterThan(0);
    expect(t.plain.every((f) => !isReal(f) && !hasPrint(f))).toBe(true);
    const all = [...t.real, ...t.printed, ...t.plain].map((f) => f.id);
    expect(new Set(all).size).toBe(offeredFabrics.length);
  });

  it("shows the six patterns that read as cloth first, and the ones that read as pictures last", () => {
    const { printed } = homeTiles(offeredFabrics);
    expect(printed.slice(0, 6).map((f) => f.id)).toEqual(HOME_FIRST);
    const pictureLike = printed.map((f) => PICTURE_LIKE.has(patternOf(f)!));
    const from = pictureLike.indexOf(true);
    expect(from).toBeGreaterThan(5);
    expect(pictureLike.slice(from).every(Boolean)).toBe(true);
  });

  it("gives the plain colours one of each colour first, in the library's colour order, then the near twins", () => {
    const { plain } = homeTiles(offeredFabrics);
    const families = [...new Set(plain.map((f) => f.colorFamily))];
    expect(plain.slice(0, families.length).map((f) => f.colorFamily)).toEqual(families);
    expect(families).toEqual(COLOR_FAMILIES.map((c) => c.id).filter((c) => families.includes(c)));
  });

  it("says what Mishmishah does, shows the real fabric beside its dress with one button, and says once in each heading the samples are drawn", () => {
    const html = wrap(<MobileHome />);
    const t = homeTiles(offeredFabrics);
    expect(html).toContain(">See the fabric as a dress or a thobe before you buy it</h1>");
    expect(hrefs(html)).toEqual([...t.real, ...t.printed, ...t.plain].map((f) => f.id));
    // the real one: its cloth marked real, its dress in the cloth's colour while it is drawn, one button
    const card = html.slice(html.indexOf("data-dress-tile"), html.indexOf('id="home-patterns"'));
    expect(card).toContain("Real fabric");
    expect(card).toMatch(new RegExp(`class="block h-full w-full" style="background-color:${t.real[0].color}"`, "i"));
    expect(card).toContain("On a dress");
    expect(html.match(/<button[^>]*>See it on a design<\/button>/g)?.length).toBe(1);
    // with one real fabric, no heading over it
    expect(html).not.toContain(">Real fabrics</h2>");
    // the samples said to be drawn once in each heading, under no colour filter
    expect(html).toContain(">Patterns to try</h2>");
    expect(html).toContain(">Plain colours</h2>");
    expect(html.match(/Drawn samples/g)?.length).toBe(2);
    expect(html).not.toContain("aria-pressed");
    // the site's menu is a button away, closed until asked
    expect(html).toContain('aria-label="Menu" aria-expanded="false"');
  });

  it("shows the real fabrics newest first: by the day each was imported, then the one added later", () => {
    const real = offeredFabrics.find(isReal)!;
    if (real.source !== "image") throw new Error("not real");
    expect(real.imported).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const copy = (id: string, imported: string) => ({ ...real, id, imported });
    const older = copy("fb-older", "2026-12-01");
    const newer = copy("fb-newer", "2026-12-20");
    const sameDay = copy("fb-same-day-later", "2026-12-20");
    expect(homeTiles([newer, older]).real.map((f) => f.id)).toEqual(["fb-newer", "fb-older"]);
    expect(homeTiles([older, newer]).real.map((f) => f.id)).toEqual(["fb-newer", "fb-older"]);
    expect(homeTiles([older, newer, sameDay]).real.map((f) => f.id)).toEqual(["fb-same-day-later", "fb-newer", "fb-older"]);
  });

  it("makes the real fabrics a row to swipe once there are two, each on its dress with its button", () => {
    const real = offeredFabrics.find(isReal)!;
    const second = { ...real, id: "fb-second-real", name: { ar: "قماش ثاني", en: "Second Real" }, imported: "2099-01-01" };
    const html = wrap(<MobileHome fabrics={[real, second, ...offeredFabrics.filter((f) => !isReal(f))]} />);
    expect(html).toContain(">Real fabrics</h2>");
    expect(html.match(/data-dress-tile/g)?.length).toBe(2);
    expect(html.match(/snap-start/g)?.length).toBe(2);
    expect(html.match(/<button[^>]*>See it on a design<\/button>/g)?.length).toBe(2);
    // the newer one first
    expect(hrefs(html).slice(0, 2)).toEqual([second.id, real.id]);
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

  it("lays an offset repeat's picture on a layer sheared as the dress's pattern is, and any other fabric's without one", () => {
    const offset = offeredFabrics.find((f) => fabricRepeat(f).shift)!;
    expect(offset, "a fabric with an offset repeat").toBeDefined();
    const sheared = wrap(<MobileFabric id={offset.id} />);
    expect(sheared.match(/data-cloth-layer/g)?.length).toBe(1);
    expect(sheared).toContain(`transform:skewY(${repeatShear(fabricRepeat(offset)).trim().slice(6, -1)}deg)`);
    expect(sheared).toContain(`background-image:url(&quot;${(offset as { imageUrl: string }).imageUrl}&quot;)`);
    const plain = wrap(<MobileFabric id="fb-apricot-linen" />);
    expect(plain).not.toContain("data-cloth-layer");
    expect(plain).not.toContain("skewY");
  });
});

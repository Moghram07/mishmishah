import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { I18nProvider } from "@/lib/i18n/I18nProvider";
import { fabricById, offeredFabrics } from "@/lib/data/fabrics";
import { fabricAverageColor } from "@/lib/fabrics/artwork";
import { useWords, type MobileWords } from "@/components/mobile/words";
import { DesignSheet, FabricGrid, Filters, MobileLayout, type MobileLevel, type MobileProps } from "./MobileLayout";
import type { WornGarment } from "@/types";
import { pictureKey } from "./lookPictures";

/**
 * The phone's visualizer, rebuilt from the journey (2026-12-11): on the
 * figure only «Back», under it one bar — Fabric · Design · Share; the sheets
 * hold the rest, one choice at a time. English renders first.
 */
const real = fabricById("fb-yellow-floral-cotton")!;
const noop = () => {};
const BODIES = [{ id: "female", label: "Female" }, { id: "male", label: "Male" }];
const base: MobileProps = {
  stage: <svg />,
  setStageEl: noop,
  moverRef: null,
  pictureHost: null,
  gestures: { onPointerDown: noop, onPointerMove: noop, onPointerUp: noop, onPointerCancel: noop },
  onWhole: noop,
  close: noop,
  steps: { undo: noop, redo: noop, canUndo: false, canRedo: false, group: noop, inGroup: undefined },
  fabric: real,
  fabrics: offeredFabrics,
  onFabric: noop,
  filter: {},
  onFilter: noop,
  body: { active: "female", onPick: noop, bodies: BODIES, label: "Mannequin" },
  skin: { tones: [{ id: "t3", label: "Tone 3", color: "#b98a73" }], active: "t3", onPick: noop },
  looks: {
    id: "looks",
    label: "Looks",
    cards: [
      { id: "plain", label: "Dress", active: true, onPick: noop },
      { id: "sailor", label: "Sailor dress", active: false, onPick: noop, picture: { src: "blob:sailor" } },
    ],
  },
  onLooks: noop,
  parts: [
    { id: "neckline", label: "Neckline", cards: [{ id: "round", label: "Round", active: true, onPick: noop }] },
    { id: "sleeve", label: "Sleeve", main: { label: "Sleeve", choices: [{ id: "short", label: "Short" }, { id: "long", label: "Long" }], active: "long", onPick: noop } },
  ],
  editing: null,
  fabricParts: null,
  direction: null,
  onPart: noop,
  onStartOver: noop,
  makeCard: async () => null,
  notice: null,
  onNotice: noop,
  drawn: true,
  designOn: true,
  designOnNow: () => true,
  onPicture: () => () => {},
};
const wrap = (node: React.ReactNode) => renderToStaticMarkup(<I18nProvider>{node}</I18nProvider>);
const figure = (over: Partial<MobileProps> = {}) => wrap(<MobileLayout {...base} {...over} />);
function WithWords({ children }: { children: (w: MobileWords) => React.ReactNode }) {
  return <>{children(useWords())}</>;
}
const design = (level: MobileLevel, over: Partial<MobileProps> = {}) =>
  wrap(<WithWords>{(w) => <DesignSheet p={{ ...base, ...over }} w={w} level={level} setLevel={noop} onClose={noop} chose={noop} />}</WithWords>);
const buttons = (h: string) => (h.match(/<button/g) ?? []).length;

describe("the phone's visualizer", () => {
  it("carries «Back» and which figure on the figure, and three words in the bar — five controls, nothing else", () => {
    const h = figure();
    expect(buttons(h)).toBe(5);
    for (const on of [">Back<", ">Fabric<", ">Design<", ">Share<", 'aria-label="Mannequin: Female"']) expect(h).toContain(on);
    for (const off of ["Undo", "Redo", "Full screen", 'aria-label="More"', "Beta", "Close-up"]) expect(h).not.toContain(off);
  });

  it("says a sent design was opened, with the way back to the design that was there", () => {
    const text = "We opened the design you were sent. Tap Undo to restore yours.";
    const h = figure({ notice: { text, undo: true }, steps: { ...base.steps, canUndo: true } });
    expect(h).toContain('role="status"');
    expect(h).toContain(text);
    expect(h).toContain(">Undo<");
    expect(figure({ notice: { text: "We couldn't open the design you were sent.", undo: false } })).not.toContain(">Undo<");
  });

  it("opens «Design» on the looks, «Customise», the skin tone, undo, redo and starting again", () => {
    const h = design({ kind: "top" });
    for (const on of [">Dress<", ">Sailor dress<", 'src="blob:sailor"', ">Customise<", ">Skin tone<", ">Undo<", ">Redo<", ">Start over<"]) expect(h).toContain(on);
    // nothing to undo or redo yet: both there, neither can be pressed
    expect(h.match(/<button[^>]*disabled=""[^>]*>(?:(?!<\/button>).)*(Undo|Redo)</g)).toHaveLength(2);
    // the look on is pressed; the plain one comes first
    expect(h.indexOf(">Dress<")).toBeLessThan(h.indexOf(">Sailor dress<"));
    expect(h).toMatch(/aria-pressed="true"[^>]*>(?:(?!<\/button>).)*>Dress</);
    const after = design({ kind: "top" }, { steps: { ...base.steps, canUndo: true, canRedo: true } });
    expect(after).not.toContain('disabled=""');
  });

  it("names the figure on the stage in its pill, and leaves the figure out of «Design»", () => {
    for (const [active, label] of [["female", "Female"], ["male", "Male"]] as const) {
      const body = { active, onPick: noop, bodies: BODIES, label: "Mannequin" };
      expect(figure({ body })).toContain(`aria-label="Mannequin: ${label}"`);
      // the pill is the one way to switch: «Design» offers neither «For her» nor «For him», nor the figures
      const h = design({ kind: "top" }, { body });
      for (const off of ["For her", "For him", ">Female<", ">Male<", "Mannequin"]) expect(h).not.toContain(off);
    }
  });

  it("lists in «Customise» each part's cloth first, then the parts with what they are now, then the print's direction", () => {
    const h = design(
      { kind: "custom" },
      {
        fabricParts: { parts: [{ id: "whole", label: "Whole dress", active: true }], onPart: noop, fabric: real, onPick: noop, title: "Whole dress fabric" },
        direction: { label: "Pattern direction", choices: [{ id: "0", label: "Vertical" }, { id: "45", label: "Diagonal" }], active: "45", onPick: noop },
      }
    );
    const at = ["Fabric per part", "Neckline", ">Round<", "Sleeve", ">Long<", "Pattern direction", ">Diagonal<"].map((s) => h.indexOf(s));
    for (const i of at) expect(i).toBeGreaterThan(-1);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    // without a cloth to turn, no direction
    expect(design({ kind: "custom" })).not.toContain("Pattern direction");
  });

  it("puts a part's cloth beside its parts: the whole garment first, then the fabrics as pictures", () => {
    const h = design(
      { kind: "cloth" },
      {
        fabricParts: {
          parts: [
            { id: "whole", label: "Whole dress", active: false },
            { id: "collar", label: "Collar", active: true },
          ],
          onPart: noop,
          fabric: real,
          onPick: noop,
          title: "Collar fabric",
        },
      }
    );
    expect(h.indexOf(">Whole dress<")).toBeLessThan(h.indexOf(">Collar<"));
    expect(h).toMatch(/aria-pressed="true"[^>]*>Collar</);
    expect(h).toContain(">Yellow Floral Cotton<");
  });

  it("shows the fabrics real ones first, the one on pressed, the colours in a row with the way to the other filters before them", () => {
    const h = wrap(<WithWords>{(w) => <FabricGrid fabric={real} fabrics={offeredFabrics} filter={{}} onFilter={noop} onFilters={noop} onPick={noop} w={w} />}</WithWords>);
    expect(h.indexOf(">Filter<")).toBeLessThan(h.indexOf(">All<"));
    const names = [...h.matchAll(/<span class="mt-1.5[^"]*">([^<]+)</g)].map((m) => m[1]);
    expect(names).toHaveLength(offeredFabrics.length);
    expect(names[0]).toBe("Yellow Floral Cotton");
    expect(h).toMatch(/aria-pressed="true"[^>]*><span[^>]*ring-apricot-500/);
  });

  it("gives a fabric's tile its picture only as it nears sight, its own average colour till then", () => {
    // drawn as on the sheet's first frame, before any tile is seen
    const h = wrap(<WithWords>{(w) => <FabricGrid fabric={real} fabrics={offeredFabrics} filter={{}} onFilter={noop} onFilters={noop} onPick={noop} w={w} />}</WithWords>);
    expect(h).not.toContain("background-image");
    for (const f of offeredFabrics) expect(h).toContain(`background-color:${fabricAverageColor(f)}`);
  });

  it("filters by type, pattern and real fabrics behind «Filter», each with its count, one that would show none dimmed", () => {
    const h = wrap(<WithWords>{(w) => <Filters fabrics={offeredFabrics} filter={{ real: true }} onFilter={noop} onDone={noop} w={w} />}</WithWords>);
    for (const on of ["Type", "Pattern", "Real fabrics", "Clear filters", "Show fabrics · 1"]) expect(h).toContain(on);
    // with only the real fabric left, every type but cotton would show none
    expect((h.match(/disabled=""/g) ?? []).length).toBeGreaterThan(3);
    expect(h).toMatch(/aria-pressed="true"[^>]*>(?:(?!<\/button>).)*Real fabrics/);
  });

  it("keeps a look's picture apart for each fabric, skin and theme", () => {
    const worn: WornGarment[] = [{ garmentId: "female-dress", fabrics: { body: real.id }, stitch: {} }];
    const a = pictureKey({ bodyType: "female", skinTone: "tone-03", worn, direction: 0 }, false);
    expect(pictureKey({ bodyType: "female", skinTone: "tone-03", worn, direction: 0 }, false)).toBe(a);
    expect(pictureKey({ bodyType: "female", skinTone: "tone-04", worn, direction: 0 }, false)).not.toBe(a);
    expect(pictureKey({ bodyType: "female", skinTone: "tone-03", worn, direction: 0 }, true)).not.toBe(a);
    expect(pictureKey({ bodyType: "female", skinTone: "tone-03", worn: [{ ...worn[0], fabrics: { body: "fb-snow-white" } }], direction: 0 }, false)).not.toBe(a);
  });
});

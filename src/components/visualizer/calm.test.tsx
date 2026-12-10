import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ComponentProps } from "react";
import { I18nProvider } from "@/lib/i18n/I18nProvider";
import { dictionaries } from "@/lib/i18n/dictionaries";
import { MoreItems, PhoneLayout, type PhoneCategory } from "./PhoneLayout";
import { PhoneFabrics } from "./PhoneFabrics";

/**
 * The calmer phone editor (2026-12-10): on the figure only the mannequin,
 * «المزيد», closing, the skin tone and the close-up — undo, and sharing,
 * once something has changed; everything else in «المزيد»; the size note,
 * the beta, the skin tone's name and the line under the cards on a first
 * visit only; the categories as words. Nothing is gone: each is in its old
 * place, in «المزيد», or comes when it can be used. English renders first.
 */
type Props = ComponentProps<typeof PhoneLayout>;
const base: Props = {
  title: "Visualizer",
  stage: <svg />,
  setStageEl: () => {},
  moverRef: null,
  moverSize: null,
  moverScale: 1,
  gestures: { onPointerDown: () => {}, onPointerMove: () => {}, onPointerUp: () => {}, onPointerCancel: () => {} },
  zoom: 1,
  narrow: false,
  onZoom: () => {},
  onWhole: () => {},
  note: "trueScale",
  body: { label: "Body", bodies: [{ id: "female", label: "Female" }], active: "female", onPick: () => {} },
  skin: { label: "Skin tone", tones: [{ id: "t3", label: "Tone 3", color: "#b98a73" }], active: "t3", onPick: () => {} },
  undo: () => {},
  redo: () => {},
  canUndo: false,
  canRedo: false,
  share: () => {},
  shareRoom: true,
  shareAgain: false,
  exporting: false,
  notice: null,
  close: () => {},
  full: false,
  onFull: () => {},
  onBack: () => {},
  reset: { label: "Reset", confirm: "Confirm", cancel: "Cancel", onConfirm: () => {} },
  firstVisit: false,
  tabs: [{ id: "cut", label: "Cut" }],
  tab: "cut",
  onTab: () => {},
  categories: [],
  category: undefined,
  onCategory: () => {},
  editing: null,
  next: null,
  fabrics: null,
};
const html = (over: Partial<Props> = {}) =>
  renderToStaticMarkup(
    <I18nProvider>
      <PhoneLayout {...base} {...over} />
    </I18nProvider>
  );

describe("the calmer phone editor", () => {
  it("on a later visit, before any change, carries only the mannequin, «المزيد», closing, the skin tone and the close-up", () => {
    const h = html();
    for (const on of ['aria-label="More"', 'aria-label="Close"', 'aria-label="Skin tone: Tone 3"', 'aria-label="Close-up: 1×"', "Female"]) expect(h).toContain(on);
    for (const off of ['aria-label="Share"', ">Share<", 'aria-label="Undo"', 'aria-label="Redo"', "Full screen", ">Beta<", "Shown at true size", ">Skin tone<"]) expect(h).not.toContain(off);
  });

  it("after a change shows sharing — its sign, beside «المزيد» — and undo; redo once something is undone", () => {
    const h = html({ canUndo: true });
    const [share, more, close] = ['aria-label="Share"', 'aria-label="More"', 'aria-label="Close"'].map((s) => h.indexOf(s));
    expect(share).toBeGreaterThan(-1);
    // one row: sharing, «المزيد», then closing in the corner
    expect(share).toBeLessThan(more);
    expect(more).toBeLessThan(close);
    expect(h).toContain('aria-label="Undo"');
    expect(h).not.toContain('aria-label="Redo"');
    expect(html({ canUndo: true, canRedo: true })).toContain('aria-label="Redo"');
  });

  it("puts sharing on the figure once a share begins from «المزيد», so the note asking for a second tap finds it; undo still waits for a change", () => {
    const h = html({ exporting: true });
    expect(h).toContain('aria-label="Share"');
    expect(h).not.toContain('aria-label="Undo"');
  });

  it("on a phone with no room beside «المزيد» (an SE, 360 px, sideways) keeps sharing in «المزيد», its sign out under the row for the second tap only", () => {
    // a change, a share begun: nothing comes onto the figure, so the figure does not move
    for (const over of [{ canUndo: true }, { exporting: true }, { canUndo: true, exporting: true }]) {
      const h = html({ ...over, shareRoom: false });
      expect(h).not.toContain('aria-label="Share"');
    }
    expect(html({ canUndo: true, shareRoom: false })).toContain('aria-label="Undo"');
    // the note asks for the second tap: the sign comes out, under the row — after closing, in the markup
    const again = html({ shareRoom: false, shareAgain: true });
    expect(again.split('aria-label="Share"').length - 1).toBe(1);
    expect(again.indexOf('aria-label="Share"')).toBeGreaterThan(again.indexOf('aria-label="Close"'));
    // with room, the second tap's sign is the one beside «المزيد», before it
    const roomy = html({ canUndo: true, shareAgain: true });
    expect(roomy.split('aria-label="Share"').length - 1).toBe(1);
    expect(roomy.indexOf('aria-label="Share"')).toBeLessThan(roomy.indexOf('aria-label="More"'));
  });

  it("on a first visit says what the picture is, shows the beta and names the skin tone; a close-up's hint shows on any visit", () => {
    const first = html({ firstVisit: true });
    expect(first).toContain("Shown at true size");
    expect(first).toContain(">Beta<");
    expect(first).toContain(">Skin tone<");
    // the skin tones no longer open over the dress by themselves
    expect(first).not.toContain('aria-label="Tone 3"');
    expect(html({ note: "drag", zoom: 2 })).toContain("Drag to look around");
  });

  it("keeps everything that left the figure in «المزيد»: sharing, the whole screen, starting again, the true size, the beta and its feedback", () => {
    const menu = renderToStaticMarkup(
      <I18nProvider>
        <MoreItems exporting={false} onShare={() => {}} onFull={() => {}} reset={base.reset} />
      </I18nProvider>
    );
    expect(menu).toContain('role="menu"');
    for (const item of ["Share</button>", "Full screen</button>", "Reset</button>", "Shown at true size", "At the fabric&#x27;s real size", "Beta · Send feedback</button>"]) {
      expect(menu).toContain(item);
    }
    expect(dictionaries.ar["viz.trueScaleLine"]).toBe("بالمقاس الحقيقي للقماش");
    expect(dictionaries.ar["viz.more"]).toBe("المزيد");
  });

  it("shows the categories as words, the chosen one underlined; the looks start with a look; the line under them on a first visit only", () => {
    const categories: PhoneCategory[] = [
      { id: "looks", label: "Looks", cards: [{ id: "sailor", label: "Sailor dress", active: false, onPick: () => {} }], hint: "A whole design in one tap" },
      { id: "pieces", label: "Garments", cards: [] },
    ];
    const later = html({ categories, category: "looks" });
    expect(later).toMatch(/<button data-on="true" aria-pressed="true" class="[^"]*\bborder-b-\[3px\][^"]*\bborder-apricot-500\b[^"]*">Looks<\/button>/);
    expect(later).toMatch(/<button data-on="false" aria-pressed="false" class="[^"]*\bborder-transparent\b[^"]*">Garments<\/button>/);
    // no pill: the word has no fill of its own
    expect(later).not.toContain('bg-apricot-500 text-white shadow-soft">Looks');
    // starting again is in «المزيد», not the looks' first card
    const strip = /<div role="group" aria-label="Looks"[^>]*>(.*?)<\/div><\/div>/.exec(later)?.[1] ?? "";
    expect(strip.indexOf("Sailor dress")).toBeGreaterThan(-1);
    expect(strip).not.toContain("Reset");
    expect(later).not.toContain("A whole design in one tap");
    expect(html({ categories, category: "looks", firstVisit: true })).toContain("A whole design in one tap");
  });

  it("uses the phone's shorter words — «التنورة», «النوع» — while desktop keeps its own; a fabric's name wraps, its details and direction one tap away", () => {
    expect(dictionaries.ar["viz.skirtShort"]).toBe("التنورة");
    expect(dictionaries.ar["search.filter.typeShort"]).toBe("النوع");
    expect(dictionaries.ar["viz.skirt"]).toBe("شكل التنورة");
    expect(dictionaries.ar["search.filter.type"]).toBe("نوع القماش");
    const fabrics = renderToStaticMarkup(
      <I18nProvider>
        <PhoneFabrics
          editing={null}
          parts={[{ id: "whole", label: "Whole dress", active: true, onPick: () => {} }]}
          fabrics={[]}
          onPick={() => {}}
          filter={{}}
          onFilter={() => {}}
          about={{ name: "Apricot Orchard Linen", detail: "Linen · Repeat 5.0 cm", suits: "Suits: Dress, Skirt" }}
          direction={{ label: "Pattern direction", choices: [{ id: "0", label: "Lengthwise" }, { id: "90", label: "Crosswise" }], active: "0", onPick: () => {} }}
        />
      </I18nProvider>
    );
    expect(fabrics).toContain('aria-label="Type"');
    expect(fabrics).not.toContain("Fabric type");
    // the name wraps to a second line rather than being cut
    expect(fabrics).toMatch(/<p class="line-clamp-2 [^"]*"><span class="font-semibold text-foreground">Apricot Orchard Linen<\/span>/);
    // what it suits behind ⓘ, the way its pattern runs as one button: neither open yet
    expect(fabrics).toContain('aria-label="Suits"');
    expect(fabrics).not.toContain("Suits: Dress, Skirt");
    expect(fabrics).toContain('aria-label="Pattern direction: Lengthwise"');
    expect(fabrics).not.toContain(">Crosswise<");
  });
});

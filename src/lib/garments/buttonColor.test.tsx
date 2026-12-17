import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MannequinStage } from "@/components/visualizer/MannequinStage";
import { garmentById } from "@/lib/data/garments";
import { fabricById } from "@/lib/data/fabrics";
import { buttonColorsFor } from "@/lib/data/closures";
import { DEFAULT_SKIN_TONE } from "@/lib/data/skinTones";
import { designPayload, readDesign } from "@/lib/share/designLink";
import { buttonColorOf, choiceOf, clothOf, cutFrom, regionsOf, setBelt, setButtonColor, setButtons, setNeckline, setSleeve, wear } from "./outfit";
import type { Fabric, FabricRegionId, Outfit, WornGarment } from "@/types";

/*
  The dress's buttons in one colour, all of them together — down its front,
  on its cuffs, on a half belt: dark, as every button has been, or pearl, as
  photo 4's — see `litButtons`.
*/
const D = "female-dress";
const dress = garmentById(D)!;
const linen = fabricById("fb-apricot-linen")!;
/* each button's face, as `litButtons` fills it */
const DARK_FACE = 'fill="#2b211b"';
const PEARL_FACE = 'fill="#efe9de"';

const one = (worn: WornGarment[]) => worn.find((w) => w.garmentId === D)!;
/** The dress with a round neck and short sleeves: no button anywhere. */
const plain = () => setSleeve(setNeckline(wear([], cutFrom(dress, linen.id)), D, "female-round-neckline"), D, { type: "set-in", length: "short" });
const outfitOf = (worn: WornGarment[]): Outfit => ({ bodyType: "female", skinTone: DEFAULT_SKIN_TONE, direction: 0, worn });
/** The whole stage, as the app draws it. */
const draw = (worn: WornGarment[]) => {
  const fabrics: Record<string, Partial<Record<FabricRegionId, Fabric>>> = {};
  for (const w of worn) {
    const regions: Partial<Record<FabricRegionId, Fabric>> = {};
    for (const r of regionsOf(garmentById(w.garmentId)!, w)) regions[r] = fabricById(clothOf(w, r) ?? w.fabrics[r] ?? linen.id) ?? linen;
    fabrics[w.garmentId] = regions;
  }
  return renderToStaticMarkup(<MannequinStage outfit={outfitOf(worn)} fabrics={fabrics} zoom={1} focus={[300, 500]} />);
};
const count = (html: string, face: string) => html.split(face).length - 1;

describe("the dress's button colour", () => {
  it("is offered, dark as it arrives or pearl, wherever the dress shows a button, and nowhere else", () => {
    expect(buttonColorsFor(dress).map((c) => [c.id, c.name.ar, c.name.en])).toEqual([
      ["dark", "غامقة", "Dark"],
      ["pearl", "لؤلؤية", "Pearl"],
    ]);
    expect(buttonColorOf(one(plain()))).toBeUndefined();
    expect(buttonColorOf(one(setButtons(plain(), D, "waist")))).toBe("dark");
    expect(buttonColorOf(one(setSleeve(plain(), D, { type: "bishop", length: "long" })))).toBe("dark");
    expect(buttonColorOf(one(setBelt(plain(), D, "half")))).toBe("dark");
    expect(buttonColorOf(one(setNeckline(plain(), D, "female-keyhole-neckline")))).toBe("dark");
    /* chosen pearl, it waits out a dress with no button, and comes back with one */
    const pearl = setButtonColor(plain(), D, "pearl");
    expect(buttonColorOf(one(pearl))).toBeUndefined();
    expect(choiceOf(one(pearl)).buttonColor).toBeUndefined();
    expect(buttonColorOf(one(setButtons(pearl, D, "hem")))).toBe("pearl");
    expect(choiceOf(one(setButtons(pearl, D, "hem"))).buttonColor).toBe("pearl");
    /* the dress's alone, for now */
    for (const id of ["female-blouse", "female-jacket", "female-abaya"]) expect(garmentById(id)?.buttonColors, id).toBeUndefined();
  });

  it("draws every button pearl together — down the front, on the cuffs, on a half belt — and dark exactly as before", () => {
    let w = setButtons(plain(), D, "hem");
    w = setSleeve(w, D, { type: "bishop", length: "long" });
    w = setBelt(w, D, "half");
    const dark = draw(w);
    /* dark is how every button was drawn: chosen, it draws the very same stage */
    expect(draw(setButtonColor(w, D, "dark"))).toBe(dark);
    const pearl = draw(setButtonColor(w, D, "pearl"));
    const buttons = count(dark, DARK_FACE);
    /* the front's, down to the hem, the two cuffs' and the half belt's two */
    expect(buttons).toBeGreaterThan(4 + 2 + 2);
    expect(count(dark, PEARL_FACE)).toBe(0);
    expect(count(pearl, PEARL_FACE)).toBe(buttons);
    expect(count(pearl, DARK_FACE)).toBe(0);
  });

  it("carries pearl in a link and opens it so; dark, as it arrives, is not written, and pearl on a dress with no button is left out", () => {
    const hem = setButtons(plain(), D, "hem");
    expect(designPayload(outfitOf(hem), linen.id)).not.toContain("h.dark");
    const payload = designPayload(outfitOf(setButtonColor(hem, D, "pearl")), linen.id);
    expect(payload).toContain("h.pearl");
    const opened = readDesign(payload, linen.id);
    expect(opened.skipped).toBe(0);
    expect(buttonColorOf(one(opened.design!.worn))).toBe("pearl");
    /* unbuttoned, the same link has no button to colour: that part is skipped */
    expect(payload).toContain("u.hem");
    const bare = readDesign(payload.replace("u.hem", "u.none"), linen.id);
    expect(bare.skipped).toBe(1);
    expect(buttonColorOf(one(bare.design!.worn))).toBeUndefined();
  });
});

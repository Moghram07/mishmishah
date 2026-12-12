import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { fabricById } from "@/lib/data/fabrics";
import { hexToLab } from "@/lib/color/cielab";
import { PICTURE_CLOTH, PICTURE_CONTRAST, pictureRecipes } from "@/lib/visualizer/pictureRecipes";
import { contrastFor, tintedCloth } from "./lookPictures";
import { isWanted, made, wantPicture } from "./pictureCache";
import { DrawnPicture } from "./DrawnPicture";

/**
 * A part's option pictures on the phone (2026-12-12): drawn as the site's
 * stills are framed, in the main fabric's colour — a neckline's card green
 * on a green dress, not the stills' apricot — and the colour alone until
 * each is drawn.
 */
describe("the option pictures in the fabric's colour", () => {
  it("cuts them from the stills' linen in that colour, its light and shade kept", () => {
    const green = "#2F7D4F";
    const cloth = tintedCloth(green);
    expect(cloth.color).toBe(green);
    expect(cloth.id).toBe(`${PICTURE_CLOTH}-in-2f7d4f`);
    expect(cloth.source === "procedural" && cloth.motif).toBe("slub");
    if (cloth.source !== "procedural") throw new Error("not drawn");
    const L = (hex: string) => hexToLab(hex)[0];
    expect(L(cloth.palette.base)).toBeGreaterThan(L(green));
    expect(L(cloth.palette.accent)).toBeLessThan(L(green));
    expect(L(cloth.palette.highlight!)).toBeGreaterThan(L(cloth.palette.base));
  });

  it("keeps a tie in the navy, but in the linen on a dress near navy, so it still shows", () => {
    expect(contrastFor("#2F7D4F").id).toBe(PICTURE_CONTRAST);
    expect(contrastFor(fabricById(PICTURE_CONTRAST)!.color).id).toBe(PICTURE_CLOTH);
  });

  it("reads one garment's recipes, the same as the stills' own", () => {
    const all = pictureRecipes().filter((r) => r.garmentId === "female-dress");
    const one = pictureRecipes("female-dress");
    expect(one.length).toBeGreaterThan(10);
    expect(one).toEqual(all);
  });

  it("shows the colour until a picture is drawn, then the picture", () => {
    const draw = () => Promise.resolve(null);
    expect(renderToStaticMarkup(<DrawnPicture id="test-a" color="#2F7D4F" draw={draw} />)).toBe(
      '<span aria-hidden="true" class="block h-full w-full" style="background-color:#2F7D4F"></span>'
    );
    made.set("test-b", "blob:drawn");
    expect(renderToStaticMarkup(<DrawnPicture id="test-b" color="#2F7D4F" draw={draw} />)).toContain('<img src="blob:drawn"');
    made.delete("test-b");
  });

  it("draws a picture only while something shows it — a sheet closed mid-way leaves nothing drawing", () => {
    const first = wantPicture("test-c");
    const second = wantPicture("test-c");
    expect(isWanted("test-c")).toBe(true);
    first();
    expect(isWanted("test-c")).toBe(true);
    second();
    expect(isWanted("test-c")).toBe(false);
  });
});

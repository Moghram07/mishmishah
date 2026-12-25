import { describe, expect, it } from "vitest";
import { chooseTarget, tapTarget, TOUCH_PX, type TapHit, type TapTarget } from "./tapPart";

const dress = { id: "female-dress", category: "dress" };
const trousers = { id: "female-trousers", category: "bottom" };
const jacket = { id: "female-jacket", category: "outerwear" };
const hit = (over: Partial<TapHit>): TapHit => ({
  kind: "garment",
  garmentId: "female-dress",
  zones: [],
  glow: { garment: [{ mask: "g" }], layer: [{ use: "l" }], region: [{ mask: "r" }] },
  ...over,
});
const opens = (t: TapTarget | null) => (t ? (t.open.kind === "part" ? t.open.ids[0] : t.open.kind) : null);

describe("a tap on the phone's figure", () => {
  it("opens the skin tone for the skin, and lights all of it", () => {
    const t = tapTarget({ kind: "skin", zones: ["head"], glow: { skin: [{ mask: "body", clip: "figure" }] } }, undefined);
    expect(opens(t)).toBe("skin");
    expect(t!.glow.pieces).toEqual([{ mask: "body", clip: "figure" }]);
  });

  it("tells a sleeve from the top it is cut in one with by the arms' zones, and lights each apart", () => {
    const sleeve = tapTarget(hit({ region: "top", layer: "cloth", zones: ["upperArm", "torso"] }), dress);
    expect(opens(sleeve)).toBe("sleeve");
    expect(sleeve!.glow.clip).toEqual(["upperArm", "forearm", "hand"]);
    expect(sleeve!.small).toBe(true);
    const top = tapTarget(hit({ region: "top", layer: "cloth", zones: ["torso"] }), dress);
    expect(top!.open).toEqual({ kind: "part", ids: ["neckline", "collar"] });
    expect(top!.glow.cut).toEqual(["upperArm", "forearm", "hand"]);
  });

  it("keeps what lies over a part out of its glow — a jacket over the dress, the arms in front — and puts the arms back on the skin", () => {
    const inside = tapTarget(hit({ region: "top", layer: "cloth", zones: ["torso"], glow: { garment: [{ mask: "g" }], region: [{ mask: "r" }], over: [{ mask: "jacket-body" }, { mask: "front", clip: "figure" }] } }), dress);
    expect(inside!.glow.pieces).toEqual([{ mask: "r" }]);
    expect(inside!.glow.over).toEqual([{ mask: "jacket-body" }, { mask: "front", clip: "figure" }]);
    const skin = tapTarget({ kind: "skin", zones: ["forearm"], glow: { skin: [{ mask: "body", clip: "figure" }], over: [{ mask: "dress-top" }], plus: [{ mask: "front", clip: "figure" }] } }, undefined);
    expect(skin!.glow.over).toEqual([{ mask: "dress-top" }]);
    expect(skin!.glow.plus).toEqual([{ mask: "front", clip: "figure" }]);
    /* nothing over it: nothing cut */
    expect(tapTarget(hit({ region: "bottom", layer: "cloth" }), dress)!.glow.over).toBeUndefined();
  });

  it("opens a skirt's or trousers' shape and length, whatever zones it lies over", () => {
    expect(opens(tapTarget(hit({ region: "bottom", layer: "cloth", zones: ["thigh", "forearm"] }), dress))).toBe("skirt");
    expect(tapTarget(hit({ garmentId: trousers.id, region: "body", layer: "cloth", zones: ["calf"] }), trousers)!.open).toEqual({ kind: "part", ids: ["skirt", "leg", "waist"] });
  });

  it("opens a jacket's own sheet, wherever it is tapped, and lights the whole of it", () => {
    const t = tapTarget(hit({ garmentId: jacket.id, region: "body", layer: "cloth", zones: ["upperArm"] }), jacket);
    expect(t!.open).toEqual({ kind: "custom" });
    expect(t!.glow.pieces).toEqual([{ mask: "g" }]);
  });

  it("opens a collar, a tie, a belt or a cuff on its own, where the garment has one", () => {
    expect(tapTarget(hit({ layer: "collar", region: "collar" }), dress)!.open).toEqual({ kind: "part", ids: ["collar", "neckline"] });
    expect(opens(tapTarget(hit({ layer: "tie", region: "tie" }), dress))).toBe("tie");
    expect(opens(tapTarget(hit({ layer: "belt", region: "top" }), dress))).toBe("belt");
    expect(tapTarget(hit({ layer: "cuffs" }), dress)!.open).toEqual({ kind: "part", ids: ["cuff", "sleeve"] });
  });

  it("finds nothing on the empty background", () => {
    expect(tapTarget(null, undefined)).toBeNull();
  });
});

describe("the touch area", () => {
  const sleeve = tapTarget(hit({ region: "top", layer: "cloth", zones: ["upperArm"] }), dress)!;
  const top = tapTarget(hit({ region: "top", layer: "cloth", zones: ["torso"] }), dress)!;
  const skirt = tapTarget(hit({ region: "bottom", layer: "cloth", zones: ["thigh"] }), dress)!;

  it("takes the part under the finger", () => {
    expect(chooseTarget([{ target: top, px: 0, size: Infinity }])).toBe(top);
  });

  it("takes a small part a little past its drawing — grown to 44 px across — over a big one under the finger", () => {
    const narrow = 20;
    const reach = (TOUCH_PX - narrow) / 2;
    expect(chooseTarget([{ target: top, px: 0, size: Infinity }, { target: sleeve, px: reach - 2, size: narrow }])).toBe(sleeve);
    expect(chooseTarget([{ target: top, px: 0, size: Infinity }, { target: sleeve, px: reach + 2, size: narrow }])).toBe(top);
    /* a sleeve 44 px wide, zoomed in, takes no more than its drawing */
    expect(chooseTarget([{ target: top, px: 0, size: Infinity }, { target: sleeve, px: 6, size: 44 }])).toBe(top);
  });

  it("keeps the background empty round the figure's big parts, but not round a small one", () => {
    expect(chooseTarget([{ target: skirt, px: 6, size: Infinity }])).toBeNull();
    expect(chooseTarget([{ target: sleeve, px: 6, size: 20 }])).toBe(sleeve);
    expect(chooseTarget([])).toBeNull();
  });
});

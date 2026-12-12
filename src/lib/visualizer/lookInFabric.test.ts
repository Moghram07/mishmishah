import { describe, expect, it } from "vitest";
import { fabricById } from "@/lib/data/fabrics";
import { looksFor } from "@/lib/data/looks";
import { lookIn, looksIn, mainCloth, plainWorn, sidesFor } from "./lookInFabric";

/**
 * The phone's journey starts from a fabric (2026-12-11): it opens on the
 * plain look cut whole from it — her dress, his thobe — offers only the
 * sides and the looks the fabric is cut for, and puts each look on in it.
 */
const real = fabricById("fb-yellow-floral-cotton")!;
const white = fabricById("fb-snow-white")!;

describe("the phone's looks in the visitor's fabric", () => {
  it("opens on the plain look: her dress, his thobe, every part cut from the fabric and nothing else worn", () => {
    expect(real.suits).toContain("female-dress");
    const her = plainWorn("female", real);
    expect(her.map((w) => w.garmentId)).toEqual(["female-dress"]);
    expect(new Set(Object.values(her[0].fabrics))).toEqual(new Set([real.id]));
    const him = plainWorn("male", white);
    expect(him.map((w) => w.garmentId)).toEqual(["male-thobe"]);
    expect(new Set(Object.values(him[0].fabrics))).toEqual(new Set([white.id]));
  });

  it("offers only the sides a fabric is cut for — both when it names none", () => {
    expect(sidesFor(real)).toEqual(["female"]);
    expect(sidesFor(white)).toEqual(["female", "male"]);
    expect(sidesFor({ ...white, suits: ["male-thobe"] })).toEqual(["male"]);
    expect(sidesFor({ ...white, suits: [] })).toEqual(["female", "male"]);
  });

  it("shows only the looks a fabric is cut for, each in it — all of them where it suits none", () => {
    const looks = looksIn("female", real);
    expect(looks.length).toBeGreaterThan(1);
    expect(looks.map((l) => l.id)).not.toContain("abaya");
    for (const l of looks) expect(mainCloth(lookIn(l, real.id))).toBe(real.id);
    expect(looksIn("male", real).map((l) => l.id)).toEqual(looksFor("male").map((l) => l.id));
  });
});

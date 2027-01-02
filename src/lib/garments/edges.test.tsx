import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MannequinStage } from "@/components/visualizer/MannequinStage";
import { garmentById } from "@/lib/data/garments";
import { fabricById } from "@/lib/data/fabrics";
import { DEFAULT_SKIN_TONE } from "@/lib/data/skinTones";
import { DRESS_POINT_SPEC, NECK_CENTRE, bodiceFor, dressEdges, dressPoints } from "./art/female/dressCut";
import { TIE_AT, panelStripes, sailor, sailorEdges } from "./art/female/collarCuts";
import { tieAt } from "./art/female/ties";
import { NECKLINE_TIED, neckLandmarks } from "./necklines";
import { NECKLINE_EDGED, NECKLINE_IDS } from "./necklines";
import { BAND_STRIPE_ROOM, STRIPES, fittedBands, insideRings, ringsOf, stripesAlong } from "./stripes";
import type { Edge } from "./edges";
import {
  cutFrom,
  regionsOf,
  setButtons,
  setCollar,
  setNeckline,
  setTie,
  wear,
} from "./outfit";
import type { Fabric, FabricRegionId, Outfit } from "@/types";
import type { Pt } from "./fit";

const dress = garmentById("female-dress")!;
const kinds = (edges: Edge[]) => edges.map((e) => `${e.kind}${e.side === undefined ? "" : e.side}`);

/** A seeded random number in [0, 1): the same outfits every run. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe("a point on a piece of cloth", () => {
  /* the even-odd rule, every side of every ring: what `insideRings` answers by its rows */
  const everySide = (rings: Pt[][], [x, y]: Pt) => {
    let hit = false;
    for (const ring of rings) {
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi, yi] = ring[i];
        const [xj, yj] = ring[j];
        if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
      }
    }
    return hit;
  };

  it("is answered by its row exactly as by every side — on a bodice, a skirt, a band and a collar panel", () => {
    const b = bodiceFor("boat", { type: "puff", length: "short" });
    const pieces = [...b.pieces, ...dressEdges({ neckline: "v", skirt: { shape: "tiered", length: "maxi", waist: "natural" } }).flatMap((e) => e.pieces.map((p) => p.d)), sailor().left.path];
    const next = rng(7);
    let tried = 0;
    for (const d of pieces) {
      const rings = ringsOf(d);
      const pts = rings.flat();
      const xs = pts.map(([x]) => x);
      const ys = pts.map(([, y]) => y);
      const [x0, x1, y0, y1] = [Math.min(...xs) - 5, Math.max(...xs) + 5, Math.min(...ys) - 5, Math.max(...ys) + 5];
      for (let k = 0; k < 400; k++) {
        const p: Pt = [x0 + next() * (x1 - x0), y0 + next() * (y1 - y0)];
        expect(insideRings(rings, p), `${p}`).toBe(everySide(rings, p));
        tried++;
      }
      /* and on its own corners and sides, where a row's edge falls */
      for (const p of pts.slice(0, 200)) expect(insideRings(rings, p)).toBe(everySide(rings, p));
    }
    expect(tried).toBeGreaterThan(3000);
  });

  it("reads each outline once, and the same each time", () => {
    const d = sailor().right.path;
    expect(ringsOf(d)).toBe(ringsOf(d));
    expect(ringsOf(d)[0].length).toBeGreaterThan(50);
  });
});

describe("the dress's edges", () => {
  it("are its neckline's, with no collar over it, its sleeves' hems and its skirt's", () => {
    expect(kinds(dressEdges({ neckline: "v" }))).toEqual(["neckline", "sleeve0", "sleeve1", "hem"]);
    expect(kinds(dressEdges({ neckline: "boat" }))).toEqual(["neckline", "sleeve0", "sleeve1", "hem"]);
    expect(kinds(dressEdges({ neckline: "boat", opening: "round" }))).toEqual(["sleeve0", "sleeve1", "hem"]);
    // no sleeve, no sleeve edge; a halter's neckline is its two armholes up to the band
    expect(kinds(dressEdges({ neckline: "boat", sleeve: { type: "set-in", length: "sleeveless" } }))).toEqual(["neckline", "hem"]);
    expect(kinds(dressEdges({ neckline: "halter" }))).toEqual(["neckline0", "neckline1", "hem"]);
    // every cut has its neckline drafted but the cowl, whose drape is its own trimming
    expect(NECKLINE_EDGED).toEqual(NECKLINE_IDS.filter((c) => c !== "cowl"));
    for (const cut of NECKLINE_IDS) expect(kinds(dressEdges({ neckline: cut })).some((k) => k.startsWith("neckline")), cut).toBe(cut !== "cowl");
  });

  it("fit stripes to a band narrower than they are deep, and leave them alone elsewhere", () => {
    const edge = (room?: number): Edge => ({ kind: "sleeve", line: [[0, 0], [10, 0]], pieces: [], lay: { by: "level", into: [0, -1], inset: 0 }, ...(room === undefined ? {} : { room }) });
    expect(fittedBands(edge(), STRIPES.three)).toBe(STRIPES.three);
    expect(fittedBands(edge(40), STRIPES.three)).toBe(STRIPES.three);
    const fitted = fittedBands(edge(10), STRIPES.three);
    // the last stripe ends the band's clear room short of its top
    expect(fitted[2][1]).toBeCloseTo(10 - BAND_STRIPE_ROOM, 6);
    expect(fitted[0][0]).toBeLessThan(STRIPES.three[0][0]);
  });
});

describe("the sailor collar's edges and the dress's points", () => {
  it("are the panels' free edges, laying the same stripes the panels did", () => {
    const edges = sailorEdges();
    expect(edges.map((e) => [e.kind, e.side, e.lay.by])).toEqual([
      ["collar", 0, "own"],
      ["collar", 1, "own"],
    ]);
    const { left, right } = sailor();
    for (const count of ["one", "two", "three"] as const) {
      expect(stripesAlong(edges[0], STRIPES[count]).map((s) => s.d)).toEqual(panelStripes(left, STRIPES[count]).paths);
      expect(stripesAlong(edges[1], STRIPES[count]).map((s) => s.d)).toEqual(panelStripes(right, STRIPES[count]).paths);
      expect(stripesAlong(edges[1], STRIPES[count]).every((s) => s.piece === 1)).toBe(true);
    }
  });

  it("set the tie at the V's neck point, and every neck point on its opening's own centre line", () => {
    expect(dressPoints({ neckline: "v" })).toEqual([{ kind: "neck", at: TIE_AT, down: [0, 1] }]);
    for (const { cut, waist } of DRESS_POINT_SPEC.every({ sleeves: { types: [] }, skirt: { shapes: [], lengths: [], waists: ["empire", "natural", "dropped"] }, buttons: [] })) {
      const choice = DRESS_POINT_SPEC.choiceFor({ cut, waist });
      const outline = ringsOf(bodiceFor(cut, undefined, choice.skirt?.waist).pieces[0]);
      for (const p of dressPoints(choice)) {
        /* the opening's own middle, a little above the point: halfway between its two edges there — a wrap's mirrored about a line that leans */
        const top = bodiceFor(cut).cut.parts?.neck[1] ?? p.at[1] - 12;
        const y = p.at[1] - Math.max(1, Math.min(6, (p.at[1] - top) / 2));
        const xs = outline.flatMap((ring) => ring.flatMap((a, i) => {
          const b = ring[(i + 1) % ring.length];
          return (a[1] - y) * (b[1] - y) < 0 ? [a[0] + ((y - a[1]) * (b[0] - a[0])) / (b[1] - a[1])] : [];
        })).sort((a, b) => a - b);
        const right = xs.findIndex((x) => x > p.at[0]);
        expect(right, cut).toBeGreaterThan(0);
        expect(Math.abs(p.at[0] - (xs[right - 1] + xs[right]) / 2), `${cut} ${waist ?? ""}`).toBeLessThan(0.5);
      }
    }
    // every cut a tie can be knotted at the neck of has the point, and no other
    for (const { cut } of DRESS_POINT_SPEC.every()) expect(dressPoints({ neckline: cut }).length, cut).toBe(NECKLINE_TIED.includes(cut) ? 1 : 0);
    // a round neck's at its lowest, on her throat's centre — the axis of her neck's landmarks, the crew is cut about
    expect(dressPoints({ neckline: "round" })[0].at[0]).toBeCloseTo(neckLandmarks("female").axis, 6);
  });
});

describe("where parts touch", () => {
  it("draws a necktie over the buttons down the front", () => {
    const linen = fabricById("fb-apricot-linen")!;
    let worn = setNeckline(wear([], cutFrom(dress, linen.id)), dress.id, "female-v-neckline");
    worn = setButtons(worn, dress.id, "waist");
    worn = setCollar(worn, dress.id, "female-sailor-collar");
    worn = setTie(worn, dress.id, "necktie");
    const w = worn.find((x) => x.garmentId === dress.id)!;
    const regions: Partial<Record<FabricRegionId, Fabric>> = {};
    for (const r of regionsOf(dress, w)) regions[r] = linen;
    const outfit: Outfit = { bodyType: "female", skinTone: DEFAULT_SKIN_TONE, direction: 0, worn };
    const markup = renderToStaticMarkup(<MannequinStage outfit={outfit} fabrics={{ [dress.id]: regions }} zoom={1} focus={[300, 500]} />);
    const lastButton = markup.lastIndexOf('fill="#2b211b"');
    const tie = markup.indexOf(`d="${tieAt("necktie", TIE_AT).pieces[0]}"`);
    expect(lastButton).toBeGreaterThan(0);
    expect(tie).toBeGreaterThan(lastButton);
  });
});

describe("a wrap's stripes", () => {
  it("run the top panel's whole edge, past the crossing to its waist, and the under panel's only to the crossing — at every waist", () => {
    for (const waist of ["empire", "natural", "dropped"] as const) {
      const choice = { neckline: "wrap", skirt: { shape: "flared", length: "midi", waist }, stripes: { count: "two", on: ["neckline"] } } as Parameters<typeof dressEdges>[0];
      const wrap = bodiceFor("wrap", undefined, waist).cut.wrap!;
      const necks = dressEdges(choice).filter((e) => e.kind === "neckline");
      expect(necks, waist).toHaveLength(2);
      const ends = necks.map((e) => e.line[e.line.length - 1]);
      const near = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1;
      // the under panel's first, so the top one's lies over it; it stops where the two cross
      expect(near(ends[0], wrap.apex), `${waist}: under panel's to the crossing`).toBe(true);
      expect(near(ends[1], wrap.tie), `${waist}: top panel's to its waist`).toBe(true);
    }
  });
});

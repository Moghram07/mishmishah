import { standBehind, standGapped, standGappedEdges, standOpenEdges } from "../yoke";
import { behindBandArt } from "../../behindBand";
import { collarTone, edgeLight, edgeLightDefs } from "../../collarLight";
import { line, run } from "@/lib/garments/fit";
import type { GarmentArt, RegionArt } from "../../index";

/**
 * Mandarin collar: a short band standing round the neck, its two ends meeting
 * at the throat.
 *
 * Built as his is (`male/collars/mandarin.tsx`): a smooth band hugging the
 * neck, its top corners softly rounded, the ends meeting at centre front with
 * only a tiny V between them — about half a centimetre across at the top,
 * closing to nothing at the seam. It used to be open in a deep rounded U cut
 * most of the way down the band, and the band read as a ring round the neck
 * with a bite out of it.
 *
 * **Shorter than the turtleneck**: a mandarin is a few centimetres of cloth at
 * the base of the neck, a turtleneck as tall as the neck — fourteen units of
 * stand against twenty-four. And open, where the turtleneck is unbroken.
 *
 * Two pieces. `BAND_PATH` is the front; `STAND_BEHIND_PATH` is the same band
 * drawn under the photograph, and what shows of it is the arc round the back
 * of the neck. Without that second piece a band stops dead at the silhouette
 * and reads as a stripe painted on a throat.
 */

/** Fourteen units of stand, about 2.7 cm; the V a unit and a half either side of the centre at the top. */
const RISE = 14;
const V_HALF = 1.5;
const BAND_PATH = standGapped(RISE, V_HALF);
const STAND_BEHIND_PATH = standBehind(RISE);

/** The band's top edge — the fold it is turned on — and the ends' edges down the V: where it catches the light. */
const TOP_EDGE = line(standGappedEdges(RISE, V_HALF).top);

/**
 * On her dress, split — see `Collar.splitOn` and `GarmentChoice.split` — the
 * band opens with the bodice under it, as photo 3's does: it keeps its shape,
 * and its two ends stand apart, each cut straight up, square to its top edge,
 * from the corner where the V the bodice is split down starts. Two pieces,
 * their corners left sharp, each lit along its top and down its end. Anywhere
 * else, the band as it always was.
 */
const OPEN_ENDS = standOpenEdges(RISE);
const OPEN_BAND = OPEN_ENDS.map((e) => `${line(e.side, e.top)} ${run(e.end)} ${run(e.foot)} Z`).join(" ");
const OPEN_EDGES = OPEN_ENDS.map((e) => `${line(e.top)} ${run(e.end)}`);

const BAND: RegionArt = {
  focus: [300, 180],
  outline: "soft",
  /**
   * Cut across the grain, which is how a band is cut — it has to bend round
   * a throat without dragging, and a crossgrain strip does that where a
   * straight-grain one fights it. It is also the cut that breaks a stripe
   * at the neckline, so the band stops reading as painted on.
   */
  grain: { turn: 90 },
  shape: (fill) => <path d={BAND_PATH} fill={fill} />,
  defs: edgeLightDefs,
  shading: collarTone,
  light: (uid) => edgeLight(uid, TOP_EDGE),
};

const OPEN: RegionArt = {
  ...BAND,
  shape: (fill) => <path d={OPEN_BAND} fill={fill} />,
  light: (uid) => edgeLight(uid, ...OPEN_EDGES),
};

export const mandarinCollarFront: GarmentArt = {
  regions: { collar: BAND },
  cut: (choice) => (choice.split ? { collar: OPEN } : {}),
};

export const mandarinCollarBehind = behindBandArt(STAND_BEHIND_PATH);

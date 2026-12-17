/**
 * Checks every garment against every body, and draws the result.
 *
 *     node --experimental-strip-types scripts/preview-garments.mjs
 *
 * Two jobs, both about the one rule that can silently break the visualizer:
 * **a garment must cover every zone it claims to cover.** Coverage erases part
 * of the mannequin photograph, so a garment that claims the thigh but stops
 * above the knee leaves a hole where a leg used to be — and nothing in the type
 * system can catch that, because it is a fact about geometry.
 *
 *   1. It reports, per garment and per body, how many body pixels are erased by
 *      coverage and left unpainted. Anything above a rounding error is a hole.
 *   2. It writes `.preview/garment-<body>.png` so the fit can be looked at.
 *
 * It reads the real records and the real drawings — there is no second copy of
 * the geometry to drift.
 */

import { writeFileSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";
import { decodePngAlpha, encodePng } from "./mannequin/png.mjs";
import { measureBody } from "./measure-body.mjs";
import { duration, planQuick } from "./quick-check.mjs";
import { checkEdges } from "./check-edges.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = join(ROOT, ".preview");
const ART_DIR = join(ROOT, "src", "lib", "garments", "art");

const src = (p) => pathToFileURL(join(ROOT, p)).href;
const { bodies, BODY_CANVAS } = await import(src("src/lib/mannequin/bodies.ts"));
const { garments, garmentsFor, LAYER_ORDER } = await import(src("src/lib/data/garments.ts"));
const { collars, collarsFor, collarsForGarment } = await import(
  src("src/lib/data/collars.ts")
);
/*
  The collar geometry, imported for real rather than evaluated out of its
  source. It can be: `collar.ts` is plain TypeScript with no imports at all, so
  node strips its types and runs it. The yoke files cannot be — they import
  through the "@/" alias, which nothing resolves here — which is why those are
  still read with `constTable` below, and why every helper in them has to stay
  a single expression.

  Seeding these means a path written as `blade(LEAF, BOWS)` resolves to the
  same string the browser draws. Without it such a path silently fails to
  evaluate, `artPaths` never sees it, and every check in this file then passes
  against whatever pieces of the collar happened to be written out longhand.
*/
const COLLAR_KIT = await import(src("src/lib/garments/collar.ts"));

/*
  And the same for the drafting kit, for exactly the same reason and with more
  riding on it. Every garment outline in the wardrobe is now built by `setIn`,
  `trousers` or `column` rather than typed out, so without these in the seed not
  one `*_PATH` resolves — and `artPaths` would then measure a wardrobe of empty
  strings and report it green. The failure mode of a silent evaluator is always
  a pass.
*/
const FIT_KIT = await import(src("src/lib/garments/fit.ts"));

/*
  And the sleeves: every top with a choice of sleeve draws its cloth through
  `top` and `clothOf`, so a drawing's `CLOTH` resolves only if they are seeded.
*/
const SLEEVE_KIT = await import(src("src/lib/garments/sleeves.ts"));
const { SLEEVE_KINDS, sleeveCoverage } = SLEEVE_KIT;
const { HEM_AT, ONE_PIECE_CUTS, ONE_PIECE_SHAPES, WAIST_DROP, YOKE_CUTS, YOKE_OVER, besideArms, fallOf, fallReach, fallRun, fromUnderarm, hangs, onePieceFits, shapeFitsWaist, shapeLengths, skirtCoverage, underarmFits, yokeFits } = await import(src("src/lib/garments/skirts.ts"));
/* sewn above the bust, and in one piece from her shoulders, where the cut and sleeve take it — see `yokeFits`, `onePieceFits` */
const UNDERARM_WAISTS = ["yoke", "none"];
/* the shapes a waist is cut to: in one piece, only those that hang from her shoulders — see `ONE_PIECE_SHAPES` */
const shapesAt = (waist, shapes) => (waist === "none" ? shapes.filter((s) => ONE_PIECE_SHAPES.includes(s)) : shapes);
/* the necks a waist at her underarm is cut with: in one piece a keyhole too — see `ONE_PIECE_CUTS` */
const cutsAtWaist = (waist) => (waist === "none" ? ONE_PIECE_CUTS : YOKE_CUTS);
const { legWiden } = await import(src("src/lib/garments/legs.ts"));
const { BELT_ABOVE_SEAM, BELT_WIDTH, BOW_REACH, BUTTONED_CUTS, BUTTON_LAST, DOUBLE_CUTS, SASHED_CUTS, SASHES, beltsOn, buttonsOn, isSash } = await import(src("src/lib/garments/closures.ts"));
/* the order the stage draws a garment's own parts in, and the ties it knots — see `checkBeltOnTop` */
const { GARMENT_LAYERS } = await import(src("src/lib/garments/drawOrder.ts"));
const { tieAt } = await import(src("src/lib/garments/art/female/ties.ts"));
/* where a tie can be knotted, by the rule the app offers by; and a shirt collar's own ties, as it draws them — see `checkShirtTies` */
const { BELT_TIE_STYLES, tiePlaces } = await import(src("src/lib/garments/tieRules.ts"));
const { shirtTie, KNOT_DROP, NECKTIE, BUTTERFLY, RIBBON_BOW, butterflyAt, necktieTo, ribbonAt, ribbonUnder } = await import(src("src/lib/garments/art/shirtTies.ts"));
const { ringsOf } = await import(src("src/lib/garments/stripes.ts"));

/* The fifteen cuts, and what each of them bares — see `garments/necklines.ts`. */
const { LOPSIDED, NECKLINE_BARES, NECKLINE_BARE_SHOULDERS, NECKLINE_OPENING, NECKLINE_SLEEVES, NECKLINE_TIED } = await import(
  src("src/lib/garments/necklines.ts")
);

/* The measured body itself, for the checks that compare cloth against it. */
const { edgeAt, edgeEnd, profileFor } = await import(
  src("src/lib/mannequin/profile.ts")
);

const W = BODY_CANVAS.width;
const H = BODY_CANVAS.height;
/** Samples per axis. Coverage is a yes/no question, so 2 is plenty. */
const SS = 2;

/* ------------------------------------------------------------ path parsing */

/** Flatten an SVG path into polygons. Supports the subset the art uses. */
function flatten(d) {
  const tokens = d.match(/[MLHVCQZmlhvcqz]|-?\d*\.?\d+/g) ?? [];
  const polys = [];
  let poly = null;
  let x = 0;
  let y = 0;
  let startX = 0;
  let startY = 0;
  let i = 0;
  let cmd = "M";

  const num = () => Number(tokens[i++]);
  const push = (px, py) => {
    poly.push([px, py]);
    x = px;
    y = py;
  };
  const curve = (pts, steps = 18) => {
    for (let s = 1; s <= steps; s++) push(...pts(s / steps));
  };

  while (i < tokens.length) {
    if (/[A-Za-z]/.test(tokens[i])) cmd = tokens[i++];
    switch (cmd) {
      case "M": {
        if (poly && poly.length > 1) polys.push(poly);
        poly = [];
        const nx = num();
        const ny = num();
        push(nx, ny);
        startX = nx;
        startY = ny;
        cmd = "L"; // repeated pairs after an M are implicit line-tos
        break;
      }
      case "L":
        push(num(), num());
        break;
      case "H":
        push(num(), y);
        break;
      case "V":
        push(x, num());
        break;
      case "C": {
        const [x0, y0] = [x, y];
        const c1x = num();
        const c1y = num();
        const c2x = num();
        const c2y = num();
        const ex = num();
        const ey = num();
        curve((t) => {
          const u = 1 - t;
          return [
            u ** 3 * x0 + 3 * u * u * t * c1x + 3 * u * t * t * c2x + t ** 3 * ex,
            u ** 3 * y0 + 3 * u * u * t * c1y + 3 * u * t * t * c2y + t ** 3 * ey,
          ];
        });
        break;
      }
      case "Q": {
        const [x0, y0] = [x, y];
        const cx = num();
        const cy = num();
        const ex = num();
        const ey = num();
        curve((t) => {
          const u = 1 - t;
          return [
            u * u * x0 + 2 * u * t * cx + t * t * ex,
            u * u * y0 + 2 * u * t * cy + t * t * ey,
          ];
        });
        break;
      }
      case "Z":
      case "z":
        if (poly) {
          push(startX, startY);
          if (poly.length > 2) polys.push(poly);
          poly = [];
          poly.push([startX, startY]);
        }
        break;
      default:
        i++; // an unsupported command: skip its number rather than loop forever
    }
  }
  if (poly && poly.length > 2) polys.push(poly);
  return polys;
}

/**
 * Rasterize polygons into a coverage buffer with the non-zero winding rule —
 * the same rule the browser uses, so what this sees is what the page draws.
 */
function fillPolys(polys, buf, w, h, ss) {
  const edges = [];
  for (const poly of polys) {
    for (let k = 0; k < poly.length - 1; k++) {
      const [x0, y0] = poly[k];
      const [x1, y1] = poly[k + 1];
      if (y0 !== y1) edges.push([x0, y0, x1, y1]);
    }
    // Close any polygon the path left open.
    const [fx, fy] = poly[0];
    const [lx, ly] = poly[poly.length - 1];
    if (fy !== ly) edges.push([lx, ly, fx, fy]);
  }

  // An edge only matters on the rows its span crosses, so it waits for the
  // first row it could reach and leaves after its last. The bounds are a row
  // generous each way; the exact test below still decides, in the edges' own
  // order, so every row gets the same hits — and the same pixels — as testing
  // every edge on every row, which made this the checker's slowest step.
  const rows = h * ss;
  const startsAt = Array.from({ length: rows }, () => []);
  const lastRow = new Array(edges.length);
  let active = [];
  edges.forEach(([, y0, , y1], e) => {
    if (!Number.isFinite(y0) || !Number.isFinite(y1)) {
      active.push(e); // can't be placed, so it's tested on every row, as before
      return;
    }
    const first = Math.max(0, Math.floor(Math.min(y0, y1) * ss - 0.5) - 1);
    const last = Math.min(rows - 1, Math.ceil(Math.max(y0, y1) * ss - 0.5) + 1);
    if (first > last) return;
    startsAt[first].push(e);
    lastRow[e] = last;
  });

  const hits = [];
  for (let sy = 0; sy < rows; sy++) {
    const y = (sy + 0.5) / ss;
    if (startsAt[sy].length > 0) {
      active.push(...startsAt[sy]);
      active.sort((a, b) => a - b);
    }
    hits.length = 0;
    for (const e of active) {
      const [x0, y0, x1, y1] = edges[e];
      if (y < Math.min(y0, y1) || y >= Math.max(y0, y1)) continue;
      const t = (y - y0) / (y1 - y0);
      hits.push([x0 + t * (x1 - x0), y1 > y0 ? 1 : -1]);
    }
    active = active.filter((e) => !(lastRow[e] <= sy));
    if (hits.length === 0) continue;
    hits.sort((a, b) => a[0] - b[0]);

    let winding = 0;
    for (let k = 0; k < hits.length - 1; k++) {
      winding += hits[k][1];
      if (winding === 0) continue;
      const from = hits[k][0];
      const to = hits[k + 1][0];
      for (let sx = Math.max(0, Math.ceil(from * ss - 0.5)); sx < w * ss; sx++) {
        const x = (sx + 0.5) / ss;
        if (x >= to) break;
        buf[Math.floor(sy / ss) * w + Math.floor(x)] += 1;
      }
    }
  }
}

/* --------------------------------------------------------- the body itself */

/**
 * Where the body actually is, 0–1 per canvas pixel, read from the shipped
 * photograph's alpha rather than from whatever produced it.
 */
function bodyCoverage(body) {
  const file = join(ROOT, "public", body.view.front);
  const { width, height, alpha } = decodePngAlpha(readFileSync(file));

  // The photograph is drawn to fill the canvas box, so the mapping is a
  // straight scale; average the source pixels landing on each canvas pixel.
  const cover = new Float32Array(W * H);
  const sx = width / W;
  const sy = height / H;

  for (let y = 0; y < H; y++) {
    const y0 = Math.floor(y * sy);
    const y1 = Math.max(y0 + 1, Math.floor((y + 1) * sy));
    for (let x = 0; x < W; x++) {
      const x0 = Math.floor(x * sx);
      const x1 = Math.max(x0 + 1, Math.floor((x + 1) * sx));
      let sum = 0;
      let n = 0;
      for (let py = y0; py < y1 && py < height; py++) {
        for (let px = x0; px < x1 && px < width; px++) {
          sum += alpha[py * width + px];
          n++;
        }
      }
      cover[y * W + x] = n > 0 ? sum / n / 255 : 0;
    }
  }
  return cover;
}

/* ------------------------------------------------------------- the drawings */

/**
 * `"male-thobe-front"` → `male/thobe.tsx`, the file the asset id names.
 *
 * The body prefix is anchored rather than inferred, so a drawing filed under
 * the wrong body is an error here instead of a garment quietly cut against the
 * wrong anchors.
 */
const camel = (piece) => piece.replace(/-(\w)/g, (_, c) => c.toUpperCase());

function artFile(assetId) {
  // Collars first: `female-peter-pan-collar-front` is a valid garment asset id
  // by shape, and would otherwise be looked for as `female/peterPanCollar.tsx`.
  // `behind` is a layer within the front view, not a camera angle — but it
  // resolves to the same file, because both halves of a band are one drawing.
  const collar = /^(female|male)-(.+)-collar-(front|behind)$/.exec(assetId);
  // `front` only: the visualizer draws one view and the type now says so.
  const named = /^(female|male)-(.+)-(front)$/.exec(assetId);
  if (!collar && !named) {
    throw new Error(`Asset id "${assetId}" is not <body>-<piece>-<view>`);
  }
  const [, body, piece] = collar ?? named;
  const dir = collar ? join(body, "collars") : body;
  const stem = camel(piece);
  const file = readdirSync(join(ART_DIR, dir)).find((f) => f === `${stem}.tsx`);
  if (!file) {
    throw new Error(`No drawing for "${assetId}" (${dir}/${stem}.tsx)`);
  }
  return join(dir, file);
}

/**
 * Resolve the plain-value `const`s in some sources.
 *
 * A garment outline is assembled from pieces — the shared yoke, its own sides,
 * its own neckline — so reading the literals out is not enough; the references
 * have to be followed. Anything that is not a plain value (a drawing, a call
 * into the shading helpers) simply fails to evaluate and is skipped.
 */
/**
 * Two seed modules may not offer the same name.
 *
 * `collar.ts` exports `mirror`, which reflects a path string; `fit.ts` had one
 * that reflects a list of points. Spread into one object the second silently
 * replaced the first, every collar drawing then called it with a string, the
 * `TypeError` was swallowed by the `catch` below, and three male collars went
 * on to be measured from whatever constants had still resolved — reporting as
 * *drawn too small* rather than as broken. An evaluator that fails quietly
 * always fails toward a pass, so the one thing it must not do is let a name be
 * quietly redefined.
 */
function seedOf(...kits) {
  const seed = {};
  const from = new Map();
  for (const [name, kit] of kits) {
    for (const key of Object.keys(kit)) {
      if (from.has(key)) {
        throw new Error(
          `${name} and ${from.get(key)} both export "${key}" — ` +
            `rename one, or a drawing gets whichever was spread last`
        );
      }
      from.set(key, name);
      seed[key] = kit[key];
    }
  }
  return seed;
}

function constTable(sources, seed = {}) {
  const decls = [];
  for (const source of sources) {
    for (const m of source.matchAll(
      /(?:export\s+)?const\s+(\w+)\s*(?::[^=]+)?=\s*([\s\S]*?);\n/g
    )) {
      decls.push([m[1], m[2]]);
    }
  }

  // Values the drawings import rather than declare — the anchor table.
  const values = new Map(Object.entries(seed));
  for (let pass = 0; pass < 4; pass++) {
    for (const [name, expr] of decls) {
      if (values.has(name)) continue;
      const known = [...values.keys()];
      try {
        const js = expr
          // `as const` is one piece of TypeScript that reaches these values…
          .replace(/\s+as\s+const\s*$/, "")
          // …and a typed parameter is the other. The yoke builds its bands
          // from small helpers — `standFront(rise)` and the rest — and those
          // take annotated arguments, which this evaluator runs as plain JS —
          // optional ones too, whose `?` has to go with the annotation.
          // Without stripping them the helper silently fails to resolve, every
          // path built from it goes missing, and the collars are then checked
          // against art that consists of whatever was left.
          .replace(
            /\(([^()]*)\)\s*=>/g,
            (_, params) => `(${params.replace(/\??\s*:\s*[^,]+/g, "")}) =>`
          );
        values.set(
          name,
          new Function(...known, `return (${js});`)(
            ...known.map((k) => values.get(k))
          )
        );
      } catch {
        // Not a plain value, or its references are not resolved yet.
      }
    }
  }
  return values;
}

/** Every resolvable constant in a drawing, its yoke included. */
function artTable(assetId, body) {
  return constTable(
    [
      readFileSync(join(ART_DIR, body.id, "yoke.ts"), "utf8"),
      readFileSync(join(ART_DIR, artFile(assetId)), "utf8"),
    ],
    {
      // Both yoke files alias their own table to `ANCHORS`, so one seed name
      // serves either body — and a drawing may reference the anchors directly.
      ANCHORS: body.anchors,
      // `blade`, `mirror`, `shrink`, `setIn`, `trousers`, `column` and the
      // rest of both kits, as the real functions — and no name from one
      // quietly standing in for a name from the other.
      ...seedOf(["collar.ts", COLLAR_KIT], ["fit.ts", FIT_KIT], ["sleeves.ts", SLEEVE_KIT]),
    }
  );
}

/**
 * Every `*_PATH` constant in a drawing — the cloth it actually paints.
 *
 * Two conventions live in the names, and both exist so that one file can hold
 * more than one version of a piece without this having to union them:
 *
 *   • `X_BEHIND_PATH` belongs to the `behindBody` layer, drawn under the
 *     photograph. It is *excluded* from the front layer, because a band round
 *     the back of the neck is not cloth on the chest and every front-layer rule
 *     would rightly reject it.
 *   • A shading mark — a rib, a crease, the shadow under a fold — is **not**
 *     named `*_PATH` at all, and so never reaches here. `RIB_PATH`,
 *     `CLOSURE_PATH` and their like were, and they were measured as part of the
 *     collar's own outline: a rib drawn as five straight strokes inside a knit
 *     tube counted against the straight-edge budget as if the tube itself had
 *     been drawn with a ruler. Cloth is `*_PATH`; marks on it are not.
 *   • `X_CAST_PATH` is a **shadow**, not cloth: the shape a piece throws onto
 *     whatever lies beneath it, drawn through `RegionDrawing.cast`. It is
 *     excluded everywhere. Counted as cloth it inflates the collar's measured
 *     footprint past what its record declares, and — because a shadow lands
 *     outside the piece by definition — it reports as cloth hanging over
 *     nothing. Neither is true of a shadow.
 *   • `X_HIGH_PATH` is the `high`-neckline cut of `X_PATH`. Asking for `high`
 *     takes it and drops its plain counterpart; asking for anything else drops
 *     it. Unioning the two would produce a garment with the *shallowest* of the
 *     openings — a shape nothing renders — and every coverage check would then
 *     pass against art no one can see.
 */
/**
 * Art whose outlines are **generated**, imported rather than evaluated.
 *
 * `constTable` reads a drawing by evaluating its `const` declarations out of
 * the source, which works beautifully for a typed-out path and not at all for a
 * cut that is drafted per neckline: it cannot call a `function`, and it stops at
 * the first semicolon inside an arrow body. Fifteen generated bodices are
 * exactly the shape of thing it cannot see — and a drawing this file cannot see
 * is a drawing none of its rules apply to, which is how the male collars once
 * drifted into a trapezoid on a collarbone with every check passing.
 *
 * So a garment whose cuts are generated keeps them in a plain `.ts` module with
 * no JSX, and that module is imported here for real. One geometry, two readers.
 * Each answers `cloth(choice)` for the same choice the stage draws: a cut, a
 * sleeve, a skirt's style, a jacket's hem.
 */
const CUT_MODULE_FILES = {
  "female-dress-front": "src/lib/garments/art/female/dressCut.ts",
  /* the skirt is cut to a style from the parts it shares with the dress's skirt */
  "female-skirt-front": "src/lib/garments/art/female/skirtCut.ts",
  /* her abaya: a robe drafted from the shared top, and what it holds inside it */
  "female-abaya-front": "src/lib/garments/art/female/abayaCut.ts",
  /* the trousers, each body's, cut to a leg — see `garments/legs.ts` */
  "female-trousers-front": "src/lib/garments/art/female/trousersCut.ts",
  "male-trousers-front": "src/lib/garments/art/male/trousersCut.ts",
};
const CUT_MODULES = Object.fromEntries(
  await Promise.all(Object.entries(CUT_MODULE_FILES).map(async ([id, file]) => [id, await import(src(file))]))
);

/**
 * Collars whose drawing follows the cut they are sewn to — a Peter Pan along a
 * scoop's own line rather than a crew neck's, a sailor collar down a V — are
 * drafted in a plain module for the same reason, and read from it here, on
 * every cut they are sewn to.
 */
const COLLAR_CUTS = await import(src("src/lib/garments/art/female/collarCuts.ts"));
const { COLLAR_CLOTH } = COLLAR_CUTS;

/** Every neckline cut a drawing offers, or `[]` for one with none to choose. */
const cutsOf = (assetId) => Object.keys(CUT_MODULES[assetId]?.NECKLINE_PATHS ?? {});

/**
 * A garment's own zones in a skirt style: its record's, and those its skirt's
 * length hides — `skirtCoverage`, the rule `effectiveCoverage` applies.
 */
const ownCoverage = (garment, skirt = garment.skirt?.default) =>
  skirt ? [...new Set([...garment.coverage, ...skirtCoverage(skirt)])] : garment.coverage;

/** The sleeve a drawing arrives in, from its garment's record. */
const defaultSleeveOf = (assetId) =>
  garments.find((g) => g.asset.front === assetId)?.sleeves?.default;

function artPaths(assetId, body, { behind = false, opening = null, cut = null, sleeve = null, skirt = null, inside = null, front = null, underTop = null, leg = null, asDrafted = false } = {}) {
  if (COLLAR_CLOTH[assetId] && !behind) return COLLAR_CLOTH[assetId](cut ?? undefined, sleeve ?? undefined);
  const generated = CUT_MODULES[assetId];
  if (generated && !behind) {
    return generated.cloth({
      neckline: cut ?? undefined,
      /* a collar sewn into this opening: a keyhole gives its own loop up to it, drawn and measured alike */
      opening: opening ?? undefined,
      sleeve: sleeve ?? defaultSleeveOf(assetId),
      skirt: skirt ?? undefined,
      inside: inside ?? undefined,
      front: front ?? undefined,
      underTop: underTop ?? undefined,
      leg: leg ?? undefined,
      /*
        as the stage draws it: with no collar on it, bare — see `CutSpec.bare`.
        `asDrafted`: the cut a collar is sewn to, which every outer layer was
        drafted against — see `checkLayering`.
      */
    }, !asDrafted);
  }

  const table = artTable(assetId, body);
  /* under a jacket's hem: the drawing's own tucked cut, where it has one — see `tucked` */
  const tuckedFn = table.get("TUCKED");
  if (inside && !behind && typeof tuckedFn === "function") return tuckedFn(inside);
  /*
    A top with a choice of sleeve draws its body and sleeves through `CLOTH`,
    for one sleeve and one opening; its other pieces — a placket — are still
    named paths, and are added below as before.
  */
  const clothFn = table.get("CLOTH");
  const drafted =
    typeof clothFn === "function" && !behind
      ? clothFn(sleeve ?? defaultSleeveOf(assetId), opening === "high", inside ?? undefined)
      : [];
  const names = [...table.keys()].filter(
    (n) => n.endsWith("_PATH") && typeof table.get(n) === "string"
  );
  const wanted = names.filter((n) => {
    if (n.endsWith("_CAST_PATH")) return false;
    const isBehind = n.endsWith("_BEHIND_PATH");
    if (behind !== isBehind) return false;
    const isHigh = n.endsWith("_HIGH_PATH");
    if (opening === "high") {
      // the plain counterpart of a variant that exists is not drawn
      return isHigh || !names.includes(n.replace(/_PATH$/, "_HIGH_PATH"));
    }
    return !isHigh;
  });
  const out = [...drafted, ...wanted.map((n) => table.get(n))];
  if (out.length === 0 && !behind) {
    throw new Error(`No outline found for "${assetId}"`);
  }
  return out;
}

/**
 * The neckline a collar is sewn into, as a polyline.
 *
 * Each collar-accepting drawing exports it as `NECK_SEAM` — an open line rather
 * than an area, which is why it is deliberately not named `*_PATH` and does not
 * end up in the cloth above.
 */
function neckSeam(assetId, body, opening = null, cut = null, sleeve = null) {
  const generated = CUT_MODULES[assetId];
  if (generated) {
    // A generated drawing has one seam per cut, and the cut owns the opening — as the sleeve shapes it, where one is given.
    const d = sleeve && generated.bodiceFor ? generated.bodiceFor(cut ?? generated.DEFAULT_CUT, sleeve).cut.seam : generated.NECKLINE_SEAMS[cut ?? generated.DEFAULT_CUT];
    return typeof d === "string" && d.length > 0 ? flatten(d).flat() : null;
  }
  const table = artTable(assetId, body);
  // A collar is sewn to the opening it asked for, so that is the seam to walk.
  const key = opening === "high" ? "NECK_SEAM_HIGH" : "NECK_SEAM";
  const d = table.get(key) ?? table.get("NECK_SEAM");
  if (typeof d !== "string") return null;
  return flatten(d).flat();
}

/* -------------------------------------------------------------------- main */

mkdirSync(OUT_DIR, { recursive: true });

const zoneCache = new Map();
const zoneMask = (body, zone) => {
  const key = `${body.id}:${zone}`;
  let m = zoneCache.get(key);
  if (!m) {
    m = new Float32Array(W * H);
    fillPolys(flatten(body.zones[zone]), m, W, H, SS);
    zoneCache.set(key, m);
  }
  return m;
};

let failures = 0;

/** Fill a set of paths into one buffer. */
function rasterize(paths) {
  const buf = new Float32Array(W * H);
  for (const d of paths) fillPolys(flatten(d), buf, W, H, SS);
  return buf;
}

/**
 * Every pixel a coverage claim erases from the body — the same rule the
 * renderer uses: covered, and not also claimed by something left uncovered.
 */
function erasedZones(body, coverage) {
  const erased = new Float32Array(W * H);
  for (const zone of coverage) {
    const m = zoneMask(body, zone);
    for (let i = 0; i < erased.length; i++) erased[i] = Math.max(erased[i], m[i]);
  }
  for (const zone of Object.keys(body.zones)) {
    if (coverage.includes(zone)) continue;
    const m = zoneMask(body, zone);
    for (let i = 0; i < erased.length; i++) if (m[i] > 0) erased[i] = 0;
  }
  return erased;
}

/** Body that is erased and painted by nothing in `layers`. Holes, in a word. */
function countHoles(cover, erased, layers, holeMap) {
  let holes = 0;
  const at = { x0: W, y0: H, x1: 0, y1: 0 };
  for (let i = 0; i < cover.length; i++) {
    if (cover[i] <= 0.5 || erased[i] <= 0.5) continue;
    if (layers.some((paint) => paint[i] >= 0.5)) continue;
    holes++;
    if (holeMap) holeMap[i] = 1;
    const x = i % W;
    const y = (i / W) | 0;
    at.x0 = Math.min(at.x0, x);
    at.y0 = Math.min(at.y0, y);
    at.x1 = Math.max(at.x1, x);
    at.y1 = Math.max(at.y1, y);
  }
  return { holes, at };
}

/** The silhouette's left and right edge on every row, read from the alpha. */
function edgeRows(cover) {
  const rows = [];
  for (let y = 0; y < H; y++) {
    let lo = W;
    let hi = -1;
    for (let x = 0; x < W; x++) {
      if (cover[y * W + x] <= 0.5) continue;
      if (x < lo) lo = x;
      if (x > hi) hi = x;
    }
    rows[y] = hi < 0 ? null : { lo, hi, width: hi - lo };
  }
  return rows;
}

/**
 * How far each yoke stands off the shoulder it is drawn over.
 *
 * The shoulder is the one part of a dressed figure no coverage zone reaches —
 * `torso` starts at y=268 and `upperArm` at y=230 — so a seam that cuts inside
 * the body and shows a stripe of skin above the garment passes every other
 * check in this file. This is what watches it, and it is the only reason
 * "check:garments is still green" means anything after a yoke is re-solved.
 *
 * The stand-off is reported rather than bounded above: how much ease a shoulder
 * wants is a question about cloth, not about correctness. Cutting *into* the
 * body is a defect on any figure, and that is what fails.
 */
const SEAM_MIN = 2;

function checkSeams(bodyKey, rows, body) {
  const table = constTable(
    [readFileSync(join(ART_DIR, body.id, "yoke.ts"), "utf8")],
    {
      ANCHORS: body.anchors,
      // The yoke builds its two shoulder seams with `seamPair` now, so
      // without the kit here `YOKE_START` does not resolve and this check
      // reports the one thing it exists to catch as simply missing.
      ...seedOf(["collar.ts", COLLAR_KIT], ["fit.ts", FIT_KIT]),
    }
  );

  const problems = [];
  for (const name of ["YOKE_START", "OUTER_YOKE_START"]) {
    const d = table.get(name);
    if (typeof d !== "string") {
      problems.push(`${name} did not resolve to a path`);
      continue;
    }

    const [seam] = flatten(d);
    let min = Infinity;
    let max = 0;
    let widest = 0;
    /*
      Measured from where the seam leaves the throat, not from a fixed share of
      its length.

      A shoulder seam starts *on* the body at the neck point and runs outward,
      so its first stretch is inboard of the silhouette by construction — and
      what is above it there is neck, which is drawn. It was skipping the first
      tenth of the points instead, which worked while the seam was one cubic
      flattened into eighteen steps and stopped working the moment it became a
      walked edge with ten times as many. The honest bound is the throat itself:
      past its edge, anything above the seam is sky.
    */
    const profile = profileFor(bodyKey);
    for (let i = 0; i < seam.length; i++) {
      const [x, y] = seam[i];
      const throat = edgeAt(profile.neckLeft, y);
      if (throat !== null && x >= throat - 1) continue;
      const row = rows[Math.round(y)];
      if (!row) continue;
      const clear = row.lo - x;
      if (clear < min) min = clear;
      if (clear > max) {
        max = clear;
        widest = Math.round(y);
      }
    }

    console.log(
      `     ${bodyKey.padEnd(6)} ${name.padEnd(16)} ` +
        `stands ${min.toFixed(1)}–${max.toFixed(1)} off the shoulder` +
        `, widest at y ${widest}`
    );
    if (min <= SEAM_MIN) {
      problems.push(
        `${name} comes within ${min.toFixed(1)} of the body — the seam has cut` +
          ` into the shoulder and skin will show above the garment`
      );
    }
  }

  for (const problem of problems) {
    console.log(`HOLE ${bodyKey.padEnd(6)} seam      ${problem}`);
  }
  return problems.length;
}

/**
 * Does this body meet the skeleton the garments are cut to?
 *
 * `BODY_ANCHORS` is the contract every drawing is built against, and a new
 * figure is valid exactly when it hits these numbers — so they are checked
 * rather than merely written down. Everything between them is free to differ.
 */
function checkAnchors(bodyKey, cover, rows, anchors) {
  const at = (y) => rows[Math.round(y)];
  const { centerX, crownY, chinY, shoulderY, shoulderX, crotchY, kneeY, floorY } =
    anchors;
  const first = rows.findIndex(Boolean);
  const last = rows.length - 1 - [...rows].reverse().findIndex(Boolean);

  const problems = [];
  const near = (what, actual, want, slack) => {
    if (Math.abs(actual - want) > slack) {
      problems.push(`${what} is at y ${actual}, expected ~${want}`);
    }
  };

  near("crown", first, crownY, 6);
  near("floor", last, floorY, 6);

  // The shoulder seam is drawn at shoulderX; the body may not reach past it.
  const shoulder = at(shoulderY);
  if (shoulder.lo < shoulderX.left || shoulder.hi > shoulderX.right) {
    problems.push(
      `shoulders span ${shoulder.lo}–${shoulder.hi}, past ${shoulderX.left}–${shoulderX.right}`
    );
  }

  // A neck the shoulders do not flare out from is not a neck.
  const neck = at((chinY + shoulderY) / 2);
  if (neck.width >= shoulder.width * 0.75) {
    problems.push(`neck is ${neck.width} wide against shoulders of ${shoulder.width}`);
  }

  // The legs have to have parted by mid-thigh, or trousers make no sense.
  const thigh = Math.round((crotchY + kneeY) / 2);
  if (cover[thigh * W + centerX] > 0.5) {
    problems.push("legs have not parted by mid-thigh");
  }

  // A figure off the centre line puts every garment off it too.
  for (const y of [shoulderY, crotchY, kneeY]) {
    const row = at(y);
    const drift = Math.abs(centerX - row.lo - (row.hi - centerX));
    if (drift > 8) problems.push(`row ${y} is ${drift} off centre`);
  }

  for (const problem of problems) {
    console.log(`HOLE ${bodyKey.padEnd(6)} anchors   ${problem}`);
  }
  return problems.length;
}

/**
 * Is this body's wardrobe a wardrobe?
 *
 * Coverage was never the thing that let a dress onto the male mannequin —
 * eligibility was, and nothing expressed it. A garment is cut for exactly one
 * figure, so every garment must name a body that exists, must be offered on
 * that body and no other, and every body must have something to wear.
 */
function checkWardrobe(bodyKey) {
  const problems = [];

  for (const g of garmentsFor(bodyKey)) {
    if (g.gender !== bodyKey) {
      problems.push(`${g.id} is cut for ${g.gender} but offered on ${bodyKey}`);
    }
  }
  if (garmentsFor(bodyKey).length === 0) {
    problems.push(`no garment is cut for ${bodyKey}`);
  }

  for (const problem of problems) {
    console.log(`WRONG ${bodyKey.padEnd(6)} wardrobe  ${problem}`);
  }
  return problems.length;
}

/* ------------------------------------------------------------- how it fits */

/**
 * Four checks, one per complaint the wardrobe was rebuilt to answer.
 *
 * Coverage was the only thing measured here before, and coverage is blind to
 * every one of them: a garment can be a perfectly sealed slab with a crooked
 * shoulder, a wedge under each arm and no daylight anywhere, and report zero
 * pixels uncovered. It did, for a long time. These measure the *shape* of what
 * is drawn against the shape of the body underneath it.
 */

/**
 * How far apart the two sides of a garment may sit, in canvas units.
 *
 * Two, which is under half a centimetre. The rasteriser's own edge is worth
 * about one, so this is as tight as the measurement allows.
 */
/* ------------------------------------------------------------- stand-off */

/**
 * Does the cloth hang **on** the body, or around it?
 *
 * Read at the body's own landmarks — its waist, its hip, and a thigh row below
 * the hands — and **each side separately**, against the photograph rather than
 * the folded profile. Separately, because the fault this exists for was
 * invisible folded: both photographs sat 2.5 units right of the axis every
 * garment is mirrored about, so the cloth stood ten units off one hip and five
 * off the other, and a profile that folds the two sides together reads that as
 * a comfortable seven and a half.
 *
 * Two limits. How far off the body a close-cut garment may stand at all; and
 * how different the two sides may be, which is the one that catches a garment
 * cut about a different line from the body wearing it.
 */

/** The most a close-cut garment may stand off the body, on either side. */
const MAX_STANDOFF = 9;
/** A coat is cut to go over a top, so it is allowed that top's thickness. */
const MAX_STANDOFF_OUTER = 12;
/** How much further off one side may be than the other. */
const MAX_SIDE_SKEW = 2;

/**
 * The line a skirt hung from a seam above her waist falls on, down one side
 * of her: straight down from her edge at the seam, past her ribs and her
 * waist, until her hip is further out — then on her, to the hip. Close to
 * her, never standing off her chest: soft cloth gathered in under the bust.
 * `edge(y)` is her edge on that side, `out` the way out from it: -1 on the
 * left. Re-derived here from the photograph; `hang` in `garments/fit.ts`
 * drafts the skirt to the same line.
 *
 * It was the string pulled taut from the seam to the hip, 18 units off her
 * waist, and the skirt cut to it stood out from her chest like a cone.
 */
function hungLine(edge, from, to, out) {
  const at = edge(Math.ceil(from));
  return (y) => {
    const x = edge(Math.min(Math.max(y, Math.ceil(from)), to));
    if (x === null || at === null) return x ?? at;
    return out < 0 ? Math.min(at, x) : Math.max(at, x);
  };
}

/**
 * The line a straight skirt falls on, down one side of her — an A-line's, or
 * a circle's, which bows: `run(a, b)` is how far out it comes from row a to
 * row b (see `sideRun` in `garments/fit.ts`). Touching her from outside at
 * or below `from`, so it clears every row below. `edge(y)` is her edge on
 * that side, `out` the way out from it: -1 on the left. The row it touches
 * at, and the line; above that row the skirt is close to her. Re-derived here
 * from the photograph; `straight` in `garments/fit.ts` cuts the skirt to
 * the same line.
 */
function straightLine(edge, from, to, run, out) {
  let best = null;
  for (let y = Math.ceil(from); y <= to; y++) {
    const x = edge(y);
    if (x === null) continue;
    const c = -out * x + run(0, y);
    if (!best || c < best.c) best = { c, y };
  }
  return best && { at: best.y, line: (y) => -out * (best.c - run(0, y)) };
}

/**
 * A circle's line, hanging as cloth, as a run: straight to its hem's corner
 * at the floor, `reach.half` out from her centre at row `reach.y`, as steep
 * as clears every row of her from `from` down — re-derived here from the
 * photograph, as `straight.reach` in `garments/fit.ts` cuts it from her
 * draft. `edge(y)` is her edge on that side, `out` the way out: -1 on the
 * left.
 */
function reachRun(edge, from, reach, out) {
  const tx = W / 2 + out * reach.half;
  let slope = Infinity;
  for (let y = Math.ceil(from); y < reach.y; y++) {
    const x = edge(y);
    if (x !== null) slope = Math.min(slope, (out * (tx - x)) / (reach.y - y));
  }
  return (a, b) => slope * (b - a);
}

/**
 * The line a skirt falls on rather than lying on her, down one side, at a
 * row — or `null` where it is close to her: hung from a seam above her waist,
 * the string from the seam to the hip (see `hungLine`); cut straight, an
 * A-line's line from where it leaves her (see `straightLine`); both,
 * whichever is further out. A tiered skirt's tiers then stand out from that
 * line below each of its seams, as `tiers` in `column` cuts them — see
 * `tierOut` in `garments/fit.ts`.
 */
function fallLine(edge, falls, profile, out) {
  const hung = falls.hung ? hungLine(edge, falls.from, profile.hipY, out) : null;
  /* a skirt's own run, an A-line's or «نص كلوش»'s — or a circle's, straight to its hem (see `reachRun`), or a robe's slope, straight */
  const run =
    falls.run ??
    (falls.reach ? reachRun(edge, falls.from, falls.reach, out) : falls.slope !== undefined ? (a, b) => falls.slope * (b - a) : undefined);
  const straight = run ? straightLine(edge, falls.from, profile.hipY + 60, run, out) : null;
  const step = falls.tiers ? FIT_KIT.tierOut(falls.tiers) : () => 0;
  return (y) => {
    const xs = [];
    if (hung && y >= falls.from) xs.push(hung(y));
    if (straight && y >= straight.at) xs.push(straight.line(y));
    if (xs.length === 0) return null;
    return (out < 0 ? Math.min(...xs) : Math.max(...xs)) + out * step(y);
  };
}

/**
 * The line a wide trouser leg falls on, each side: as wide all the way down as
 * the same trousers cut straight are at the crotch, out from that straight
 * leg's inseam — and `widen` of that wider at the hem, growing evenly — as
 * `wideLeg` in `garments/fit.ts` cuts it. Re-derived here from the straight
 * cut, which every rule above holds to her; above the crotch, `null`: the
 * trousers are the straight ones there.
 */
function wideLines(straight, crotchY, hemY, widen) {
  const polys = flatten(straight);
  const inseam = (y) => Math.max(...crossingsAt(polys, y).flat());
  const outside = (y) => Math.min(...crossingsAt(polys, y).flat());
  const top = inseam(crotchY + 0.5) - outside(crotchY + 0.5);
  const left = (y) => (y < crotchY ? null : inseam(y) - top * (1 + (widen * (y - crotchY)) / (hemY - crotchY)));
  return { left, right: (y) => ((x) => (x === null ? null : W - x))(left(y)) };
}

/** A run along one row, grown out from `x`. */
function runAt(grid, y, x, on) {
  if (!on(grid[y * W + x])) return null;
  let lo = x;
  let hi = x;
  while (lo > 0 && on(grid[y * W + lo - 1])) lo--;
  while (hi < W - 1 && on(grid[y * W + hi + 1])) hi++;
  return [lo, hi];
}

function checkStandOff(bodyKey, label, garment, cloth, cover, profile, hung = null) {
  const solid = (v) => v >= 0.5;
  const reads = [];

  /*
    A skirt hung from a seam above her waist — an empire's, under the bust —
    falls past her waist from the seam to the hip; an A-line falls straight
    from where it leaves her. Below its seam it is all the cloth on her
    trunk, so it is read alone: a sleeve hanging over it is not the skirt
    standing off. And where it falls clear of her it is read from the line
    it falls on rather than from her — see `fallLine`: on that line is
    hanging, further off is not.
  */
  const trunkEdge = (k) => (y) => runAt(cover, y, W / 2, solid)?.[k] ?? null;
  /*
    A robe whose wings hang from her arms — a butterfly — falls on a line
    past the arms, not past her side: read from the outside of her, arm and
    hand and all. Cut the same both sides, as every garment is, it has to
    clear the wider of her two arms on each — her right shoulder is a few
    units narrower than her left — so the two are read folded together.
  */
  const outside = (y) => {
    let l = null;
    let r = null;
    for (let x = 0; x < W / 2 && l === null; x++) if (solid(cover[y * W + x])) l = x;
    for (let x = W - 1; x >= W / 2 && r === null; x--) if (solid(cover[y * W + x])) r = W - 1 - x;
    return l === null ? r : r === null ? l : Math.min(l, r);
  };
  const armsEdge = (k) => (y) => {
    const x = outside(y);
    return x === null ? null : k === 0 ? x : W - 1 - x;
  };
  const edgeOf = hung?.arms ? armsEdge : trunkEdge;
  /* a wide trouser leg brings its own line — see `wideLines` */
  const lines = hung && (hung.lines ?? {
    left: fallLine(edgeOf(0), hung, profile, -1),
    right: fallLine(edgeOf(1), hung, profile, 1),
  });
  const worn = hung ? hung.cloth : cloth;

  /*
    The trunk: the body's run across the centre line, and on each side the
    cloth lying over that side's edge. Read from the body's edge rather than
    from the centre, because a garment may be open at the centre — a jacket
    falls away below its button — and it still has to sit on the hips.
  */
  for (const [name, y] of [["waist", profile.waistY], ["hip", profile.hipY]]) {
    const b = runAt(cover, y, W / 2, solid);
    const l = b && runAt(worn, y, b[0], solid);
    const r = b && runAt(worn, y, b[1], solid);
    /* how far the line it hangs on passes clear of her, each side */
    const [ll, lr] = lines && b ? [lines.left(y), lines.right(y)] : [null, null];
    const [al, ar] = [ll === null ? 0 : Math.round(Math.max(0, b[0] - ll)), lr === null ? 0 : Math.round(Math.max(0, lr - b[1]))];
    if (l && r) reads.push([name, y, b[0] - l[0] - al, r[1] - b[1] - ar]);
  }

  /*
    A thigh, below where the hands end: each leg's own run — or each front of
    a robe open over her legs, read from the line it falls on, as at the
    waist and hip.
  */
  const thighY = Math.max(profile.crotchY + 40, profile.armEndY + 12);
  if (!solid(worn[thighY * W + W / 2])) {
    let l = null;
    let r = null;
    for (let x = W / 2; x > 0 && !l; x--) l = runAt(worn, thighY, x, solid);
    for (let x = W / 2; x < W - 1 && !r; x++) r = runAt(worn, thighY, x, solid);
    /* the leg under each: the body's first run inside it, from its inner end — a front's middle may be off her leg */
    const legUnder = (run, from, step) => {
      for (let x = from; run && x >= run[0] && x <= run[1]; x += step) {
        if (solid(cover[thighY * W + x])) return runAt(cover, thighY, x, solid);
      }
      return null;
    };
    const bl = legUnder(l, l?.[1], -1);
    const br = legUnder(r, r?.[0], 1);
    const [ll, lr] = lines && bl && br ? [lines.left(thighY), lines.right(thighY)] : [null, null];
    const [al, ar] = [ll === null ? 0 : Math.round(Math.max(0, bl[0] - ll)), lr === null ? 0 : Math.round(Math.max(0, lr - br[1]))];
    if (bl && br) reads.push(["thigh", thighY, bl[0] - l[0] - al, r[1] - br[1] - ar]);
  }

  if (reads.length === 0) return 0;
  const limit = garment.category === "outerwear" ? MAX_STANDOFF_OUTER : MAX_STANDOFF;
  const problems = [];
  let far = 0;
  let skew = 0;
  const onto = hung ? (hung.run !== undefined || hung.slope !== undefined || hung.lines ? "the line it falls on" : "the line it hangs on") : null;
  const from = onto ? `${onto} at ` : "";
  for (const [name, y, gl, gr] of reads) {
    far = Math.max(far, gl, gr);
    skew = Math.max(skew, Math.abs(gl - gr));
    if (Math.max(gl, gr) > limit) {
      problems.push(
        `stands ${Math.max(gl, gr)} units off ${from}the ${name} at y ${y} (limit ${limit}) — ` +
          `cloth placed around the body rather than hanging on it`
      );
    }
    if (Math.abs(gl - gr) > MAX_SIDE_SKEW) {
      problems.push(
        `is ${gl} off the left of the ${name} and ${gr} off the right at y ${y} — ` +
          `cut about a different line from the body wearing it`
      );
    }
  }
  const ok = problems.length === 0;
  console.log(
    `${ok ? "ok  " : "HOLE"} ${bodyKey.padEnd(6)} ${label.padEnd(21)} ` +
      `stands ${far} off ${onto ?? "the body"} at most, sides within ${skew}`
  );
  for (const problem of problems) {
    console.log(`     ${bodyKey.padEnd(6)} fit       ${label} ${problem}`);
  }
  return ok ? 0 : 1;
}

const MAX_LOPSIDED = 2.5;

/**
 * Is the garment the same on both sides?
 *
 * Clothes are cut symmetrically, and the reason this needs saying is that the
 * shoulder seams were written out twice — once for the left and once for the
 * right, under a comment claiming the second was a reflection of the first. It
 * was not, by 5.2 units at the steepest part of the slope, and that is what a
 * crooked shoulder is.
 *
 * Measured as the **edge's** displacement, row by row, and not as the share of
 * area that differs. Area is the obvious measure and it is far too blunt: the
 * old crooked yoke differed over so small a patch that it scored 0.5% against
 * a corrected 0.3%, which no threshold can separate from noise. The eye is not
 * reading area. It is reading where one outline sits against the other, and
 * five units at the shoulder is five units whatever the garment's acreage.
 */
/**
 * How many rows below a garment's top edge the rule starts.
 *
 * The neckline is the one part of a garment that is deliberately **not**
 * symmetric about the canvas: it is cut to the throat, and the throat is not on
 * the trunk's axis — hers sits three units left of it. For the few rows where the collar points
 * are the widest thing the garment has, that offset is the whole measurement —
 * it reported his t-shirt as five units lopsided, which is true and is not the
 * defect this is looking for. A row or two lower the shoulder seams take over
 * and those must mirror exactly.
 */
const SYMMETRY_FROM = 8;

/**
 * How far the neck column's centre sits off the canvas axis, measured at the
 * column — its narrowest row, the one every opening is cut about — and not at
 * the flare below it, which is trapezius.
 */
function throatOffset(profile) {
  let narrowest = Infinity;
  let off = 0;
  for (let y = 0; y < H; y++) {
    const l = edgeAt(profile.neckLeft, y);
    const r = edgeAt(profile.neckRight, y);
    if (l === null || r === null || r - l >= narrowest) continue;
    narrowest = r - l;
    off = Math.abs((l + r) / 2 - W / 2);
  }
  return off;
}

function checkSymmetry(bodyKey, id, paint) {
  /*
    Above the armpit a garment may be cut to the throat, and the throat is not
    on the axis: the photographs are registered on the trunk, and her head sits
    three units left of it. Up there the halves may differ by that offset,
    doubled — and no more. From the armpit down there is nothing but the trunk
    to cut to, and they must mirror.
  */
  const profile = profileFor(bodyKey);
  const throat = throatOffset(profile);
  let top = -1;
  for (let y = 0; y < H && top < 0; y++) {
    for (let x = 0; x < W; x++) {
      if (paint[y * W + x] >= 0.5) {
        top = y;
        break;
      }
    }
  }

  let worst = 0;
  let worstY = 0;
  for (let y = top + SYMMETRY_FROM; y < H; y++) {
    let lo = -1;
    let hi = -1;
    for (let x = 0; x < W; x++) {
      if (paint[y * W + x] < 0.5) continue;
      if (lo < 0) lo = x;
      hi = x;
    }
    if (lo < 0) continue;
    // the left edge against the right edge reflected, less what the throat owns
    const allowed = y < profile.armpitY ? 2 * throat : 0;
    const off = Math.max(0, Math.round(Math.abs(lo - (W - 1 - hi)) - allowed));
    if (off > worst) {
      worst = off;
      worstY = y;
    }
  }

  const ok = worst <= MAX_LOPSIDED;
  console.log(
    `${ok ? "ok  " : "HOLE"} ${bodyKey.padEnd(6)} ${id.padEnd(21)} ` +
      `sides differ by ${worst} px at most`
  );
  if (ok) return 0;
  console.log(
    `     ${bodyKey.padEnd(6)} fit       ${id} sits ${worst} units further out on ` +
      `one side than the other at y ${worstY} — the two halves are not one ` +
      `shape mirrored`
  );
  return 1;
}


/**
 * How much of the body's own daylight a garment has to leave open.
 *
 * A fixed minimum is the wrong shape for this rule. Her arm hangs 10 units
 * clear of her ribs at the armpit and 23 by the elbow; his legs are 36 apart
 * at the knee and 96 at the ankle. Any single number is either unreachable
 * where the body is close or trivially passed where it is open — and the old
 * trousers, which met along a 4-unit slit, would have cleared a floor of 3.
 * A share of what is actually there is the honest test.
 */
const MIN_SHARE = 0.2;

/**
 * Legs are held to more, because there is more there to keep.
 *
 * The daylight between two legs runs from 20 units at the thigh to 96 at his
 * ankle, against 6–23 between an arm and the ribs — so a share that is honest
 * for an armhole lets a 4-unit slit through between the legs, which is exactly
 * what the old trousers had.
 */
const MIN_LEG_SHARE = 0.3;

/** Below this the body's own gap is too narrow to ask anything about. */
const MIN_DAYLIGHT = 6;

/**
 * How many of the sampled rows have to be open.
 *
 * Not all of them, because a row or two on each figure genuinely cannot be:
 * right under the armpit the body's own gap is 6 units wide, and where her
 * forearm crosses her flaring hip it closes again. Cloth has to be *somewhere*
 * on those rows. What the rule is really asking is whether the sleeve and the
 * body are two pieces with air between them or one fused slab, and a slab
 * scores zero everywhere rather than on two rows out of sixteen.
 */
const MIN_OPEN_ROWS = 0.6;

/**
 * Does the arm hang clear of the ribs?
 *
 * Both mannequins hold their arms away from the body — hers by up to 27 units
 * and his by up to 32 — and no file anywhere recorded it, so every top was
 * drawn with its sleeve welded to its side seam and the figure came out a slab.
 * This walks the rows where the body's own gap is worth having and asks for an
 * unpainted column somewhere inside it.
 */
const GAP_FROM = 60;

/** ...and how far down. Below the hip a skirt is in the way, legitimately. */
const GAP_TO = 150;

function checkArmGap(bodyKey, id, paint, profile, coverage, hung = null) {
  // Only garments that actually sleeve the arm can be asked about this.
  if (!coverage.includes("upperArm")) return 0;

  const bad = [];
  let rows = 0;
  let tightest = Infinity;
  const to = Math.min(profile.armpitY + GAP_TO, edgeEnd(profile.armInner));
  /*
    Below a seam its skirt hangs from — an empire's, under the bust — the arm
    hangs beside the skirt, not the ribs, and the daylight asked for is a share
    of what the skirt leaves: between the arm and the line the skirt falls on
    (see `hungLine`). A sleeve cut to swing free — a puff, a bishop, a bell —
    hangs over the skirt there, drawn in front of it as a bare forearm is, and
    is asked nothing.
  */
  const line = hung && fallLine((y) => edgeAt(profile.torso, y), hung, profile, -1);

  for (let y = profile.armpitY + GAP_FROM; y <= to; y += 6) {
    const inner = edgeAt(profile.armInner, y);
    const trunk = edgeAt(profile.torso, y);
    const outer = edgeAt(profile.armOuter, y);
    if (inner === null || trunk === null || outer === null) continue;

    /*
      Only rows the garment actually sleeves. Below a short sleeve the arm is
      bare and there is nothing to judge, and below a dress's waist the thing
      filling this space is its skirt — which is where a skirt belongs, with
      the forearm hanging in front of it. Asking either to leave daylight is
      asking the wrong question of the wrong piece of cloth.
    */
    if (paint[y * W + Math.round(outer)] < 0.5) continue;
    const lx = line ? line(y) : null;
    if (lx !== null && hung.swings) continue;

    // The body's own daylight on this row. Too narrow to matter, skip it.
    const daylight = (lx !== null ? Math.min(trunk, lx) : trunk) - inner;
    if (daylight < MIN_DAYLIGHT) continue;
    const want = Math.max(2, daylight * MIN_SHARE);
    rows++;

    let open = 0;
    let best = 0;
    for (let x = Math.floor(inner) - 2; x <= Math.ceil(trunk) + 2; x++) {
      if (paint[y * W + x] >= 0.5) open = 0;
      else best = Math.max(best, ++open);
    }
    tightest = Math.min(tightest, best / daylight);
    if (best < want) bad.push(y);
  }

  if (rows === 0) return 0;
  const ok = bad.length <= rows * (1 - MIN_OPEN_ROWS);
  console.log(
    `${ok ? "ok  " : "HOLE"} ${bodyKey.padEnd(6)} ${id.padEnd(21)} ` +
      `arm gap open on ${rows - bad.length}/${rows} rows, ` +
      `${tightest === Infinity ? "--" : (tightest * 100).toFixed(0)}% of the body's own at worst`
  );
  if (ok) return 0;
  console.log(
    `     ${bodyKey.padEnd(6)} fit       ${id} fills the gap between arm and ` +
      `ribs on ${bad.length} of ${rows} rows (y ${bad[0]}–${bad[bad.length - 1]}) ` +
      `— the sleeve and the side seam have run together`
  );
  return 1;
}

/**
 * Is there daylight between the legs?
 *
 * The same failure one storey down, and worse, because the two bodies differ
 * most here and the two drawings used to share the numbers exactly: her ankles
 * are 42 units apart and his are 96, and both trouser outlines carried the run
 * `L295 760 L298 640 L300 512` character for character. A single point at the
 * crotch is not a gap.
 */
function checkLegGap(bodyKey, id, paint, profile, coverage, meets = null) {
  if (!coverage.includes("knee") && !coverage.includes("calf")) return 0;

  /*
    A skirt and a thobe cover the legs without having any, and asking a column
    of cloth to have daylight up the middle is asking it to be trousers. Which
    a garment is, is a fact about what is drawn rather than one worth adding to
    the records: count the painted runs across the rows below the crotch. Two
    runs anywhere is a pair of legs and gets checked; one everywhere is a column
    and does not. It used to count one row near the hem — and her trousers,
    whose legs met from the calf down, read there as one run and so as a
    column, and were never checked at all.

    The two runs have to be either side of the middle, with daylight at the
    middle itself. A hem that waves or steps — a circle's, a pleated
    skirt's — crosses a row in several runs, its lobes beside the cloth
    hanging lowest at the centre front; but the middle is cloth there, and a
    column it stays.
  */
  const legRuns = (() => {
    let most = 0;
    for (let y = profile.crotchY + 20; y <= H - 60; y += 4) {
      if (paint[y * W + W / 2] >= 0.5) continue;
      let runs = 0;
      let on = false;
      for (let x = 0; x < W; x++) {
        const lit = paint[y * W + x] >= 0.5;
        if (lit && !on) runs++;
        on = lit;
      }
      most = Math.max(most, runs);
    }
    return most;
  })();
  if (legRuns < 2) return 0;

  const bad = [];
  let rows = 0;
  let tightest = Infinity;
  const to = Math.min(edgeEnd(profile.legInner), H - 60);

  /*
    A palazzo's legs meet below the knee by design, and hang side by side —
    see `palazzoInseam` in `garments/fit.ts`. From the row they start to come
    together, `meets.from`, they may close the gap, at a seam on the centre
    line: but never cross it, each leg's own cloth staying on its own side.
    Above that row they keep their daylight, as any pair of trousers does.
  */
  let crossed = 0;
  let met = 0;
  if (meets) {
    for (let y = Math.ceil(meets.from); y <= to; y++) {
      met++;
      if (meets.left[y * W + W / 2 + 1] >= 0.5 || meets.right[y * W + W / 2 - 2] >= 0.5) crossed++;
    }
  }

  // From well below the crotch: the legs are still touching where they part.
  for (let y = profile.crotchY + 60; y <= to; y += 8) {
    if (meets && y >= meets.from) break;
    const inner = edgeAt(profile.legInner, y);
    if (inner === null) continue;
    const daylight = W - 2 * inner;
    if (daylight < MIN_DAYLIGHT) continue;
    const want = Math.max(2, daylight * MIN_LEG_SHARE);
    rows++;

    let open = 0;
    let best = 0;
    for (let x = Math.floor(inner) - 2; x <= Math.ceil(W - inner) + 2; x++) {
      if (paint[y * W + x] >= 0.5) open = 0;
      else best = Math.max(best, ++open);
    }
    tightest = Math.min(tightest, best / daylight);
    if (best < want) bad.push(y);
  }

  if (rows === 0) return 0;
  /*
    Every row, down to the hem — not most of them, as between an arm and the
    ribs. Legs that meet partway down read as one column, a long skirt with a
    line down it, whatever is above.
  */
  const ok = bad.length === 0 && crossed === 0;
  console.log(
    `${ok ? "ok  " : "HOLE"} ${bodyKey.padEnd(6)} ${id.padEnd(21)} ` +
      `leg gap open on ${rows - bad.length}/${rows} rows, ` +
      `${tightest === Infinity ? "--" : (tightest * 100).toFixed(0)}% of the body's own at worst` +
      (meets ? `, above y ${Math.ceil(meets.from)}; met at a centre seam below it, crossing on ${crossed}/${met} rows` : "")
  );
  if (ok) return 0;
  if (crossed > 0) console.log(`     ${bodyKey.padEnd(6)} fit       ${id} crosses its legs over the centre line on ${crossed} rows`);
  if (bad.length === 0) return 1;
  console.log(
    `     ${bodyKey.padEnd(6)} fit       ${id} closes the gap between the legs ` +
      `on ${bad.length} of ${rows} rows (y ${bad[0]}–${bad[bad.length - 1]})`
  );
  return 1;
}

/* ------------------------------------------------------- the arms in front */

/**
 * The narrowest gap that is daylight between an arm and the body: never under
 * 12 units on either figure. A gap in the hand itself, between her thumb and
 * her fingers, is 6 at most.
 */
const DAYLIGHT_MIN = 8;
/** The narrowest run of figure past the arm that is the body: her trunk or thigh, never under 50. A piece of hand is 6 at most. */
const BODY_RUN = 12;
/** How far an arm's outer edge may step in from one row to the next before it is the thigh, past the fingertips. */
const ARM_STEP = 10;

/**
 * Do the zones drawn back over the clothes hold all of the arm, and only arm?
 *
 * A forearm and a hand hang in front of whatever is worn, so the stage paints
 * the photograph back over the clothes inside `overlay` — and only there. A row
 * of arm those zones leave out is drawn over by whatever hangs behind it: they
 * used to stop at the wrist and start again at the hand, eight rows apart, and
 * a robe or a wide skirt behind her wrist cut a step into it. And a zone that
 * reaches past the daylight beside the arm paints her body over the clothes.
 *
 * Read from the photograph, each side on its own, from where the overlay
 * begins down to the fingertips: the arm is the first run of figure in from
 * the edge of the row, up to the daylight between it and the body.
 */
function checkArmsInFront(bodyKey, body, cover) {
  const solid = (v) => v >= 0.5;
  const overlay = new Float32Array(W * H);
  for (const zone of body.overlay) {
    const m = zoneMask(body, zone);
    for (let i = 0; i < overlay.length; i++) overlay[i] = Math.max(overlay[i], m[i]);
  }
  let top = 0;
  while (top < H && !overlay.slice(top * W, (top + 1) * W).some((v) => v > 0)) top++;
  let out = 0;
  let over = 0;
  const outRows = [];
  const overRows = [];
  let last = 0;
  for (const side of [-1, 1]) {
    const at = (k) => (side < 0 ? k : W - 1 - k);
    let edge = null;
    for (let y = top; y < H; y++) {
      const row = (k) => cover[y * W + at(k)];
      let k = 0;
      while (k < W / 2 && !solid(row(k))) k++;
      if (k >= W / 2) break;
      /* past the fingertips the first figure in from the edge is the thigh */
      if (edge !== null && k - edge > ARM_STEP) break;
      edge = k;
      last = Math.max(last, y);
      /* the row's runs of figure, in from the edge */
      const runs = [];
      for (let j = k; j < W / 2; j++) {
        if (!solid(row(j))) continue;
        let e = j;
        while (e + 1 < W / 2 && solid(row(e + 1))) e++;
        runs.push([j, e]);
        j = e;
      }
      /* the arm: the first, and every one after it closer than daylight or too narrow to be the body — her thumb */
      let n = 1;
      while (n < runs.length && (runs[n][0] - runs[n - 1][1] <= DAYLIGHT_MIN || runs[n][1] - runs[n][0] + 1 < BODY_RUN)) n++;
      const count = (from, to, inside) => {
        let c = 0;
        for (const [a, e] of runs.slice(from, to)) for (let j = a; j <= e; j++) if ((overlay[y * W + at(j)] >= 0.5) === inside) c++;
        return c;
      };
      const o = count(0, n, false);
      /* and nothing of the body past the daylight */
      const b = count(n, runs.length, true);
      out += o;
      over += b;
      if (o) outRows.push(y);
      if (b) overRows.push(y);
    }
  }
  const ok = out === 0 && over === 0;
  const span = (ys) => (ys.length ? ` (y ${Math.min(...ys)}–${Math.max(...ys)})` : "");
  console.log(
    `${ok ? "ok  " : "HOLE"} ${bodyKey.padEnd(6)} arms in front, y ${top}–${last}: ` +
      `${out} px of arm left out of the zones drawn over the clothes${span(outRows)}, ` +
      `${over} px of the body taken into them${span(overRows)}`
  );
  return ok ? 0 : 1;
}

/* ------------------------------------------------------------- the arms */

/** How far an edge of an arm's cloth may move between rows two units apart before it is a step. */
const EDGE_STEP = 1.6;
/**
 * Below the underarm, where the band's own lower edge across the chest is
 * still in the rows being read: past this, the band is round the arm alone.
 */
const BAND_CLEAR = 10;

/** Across where a sleeve leaves the band: the most its outside may move between rows two apart, and change its move by. */
const JOIN_JUMP = 2.5;
const JOIN_KINK = 1.2;
/** How far above a cuff's seam a sleeve is gathered into it. */
const CUFF_GATHER_ROWS = 8;
/**
 * How far a fitted sleeve's outside may stand off the arm, past what the band
 * it hangs from does: the photograph's outline steps by about a unit, and a
 * sleeve following it smoothly sits that much either side of it.
 */
const STANDOFF_SLACK = 0.75;
/** How many rows above where a sleeve leaves an off-shoulder's band the band's own stand-off is read over. */
const STANDOFF_BAND = 8;
/** How far above and below where a sleeve leaves an off-shoulder's band its outside is read for a step. */
const JOIN_ABOVE = 12;
const JOIN_BELOW = 16;

/**
 * Does a sleeve carry on from an off-shoulder's band, as one piece?
 *
 * The band is the top of every sleeve on that cut: the outside of the arm runs
 * in one line from the band to the hem. A sleeve drafted as a tube of its own
 * and set under the band left a ledge where the two met, and every other check
 * passed it: each piece was a fine shape on its own. So this reads them
 * together, as the eye does:
 *
 * - **for every sleeve**, the outside of the arm, row by row from above the
 *   band's lower edge to below it — it may not jump;
 * - **for the fitted one**, the width across band and sleeve, from below the
 *   underarm to the hem — it may never grow, and neither edge may jump.
 */
function checkBandArm(bodyKey, label, arm, profile) {
  if (!arm) return 0;
  const pieces = arm.pieces.map((d) => flatten(d).flat());
  /* the merged run of cloth on the arm's row: band, sleeve and cuff together */
  const runAt = (y) => {
    const spans = [];
    for (const xs of crossingsAt(pieces, y)) {
      for (let k = 0; k + 1 < xs.length; k += 2) if (xs[k] < W / 2 - 10) spans.push([xs[k], xs[k + 1]]);
    }
    if (spans.length === 0) return null;
    spans.sort((a, b) => a[0] - b[0]);
    let [l, r] = spans[0];
    for (const [a, b] of spans.slice(1)) {
      if (a > r + 0.5) break;
      r = Math.max(r, b);
    }
    return [l, r];
  };
  const problems = [];
  /*
    The outside of the arm across the join: no jump between rows, as a ledge
    is, and no sudden change of direction, as a corner is. A puff flares out
    fast from its gathers, and that is its shape; a flare is a curve, and a
    ledge is not.
  */
  let lastOut = null;
  let lastMove = null;
  for (let y = arm.join - JOIN_ABOVE + 0.25; y <= Math.min(arm.join + JOIN_BELOW, arm.hem - 4); y += 2) {
    const run = runAt(y);
    if (!run) continue;
    if (lastOut !== null) {
      const move = run[0] - lastOut;
      if (Math.abs(move) > JOIN_JUMP && problems.length < 3) {
        problems.push(`its outside jumps ${Math.abs(move).toFixed(1)} at y ${Math.round(y)}, where it leaves the band`);
      } else if (lastMove !== null && Math.abs(move - lastMove) > JOIN_KINK && problems.length < 3) {
        problems.push(`its outside turns a corner at y ${Math.round(y)}, where it leaves the band`);
      }
      lastMove = move;
    }
    lastOut = run[0];
  }
  /*
    The fitted one's outside, from the band down the upper arm: no further off
    the arm than the band's own. Drafted as a sleeve from the shoulder, which
    needs room over the shoulder cap, it slanted out below the band to that
    sleeve's width and left a triangle of cloth beside the arm; hung from the
    band it starts lower and needs none.
  */
  let standoff = null;
  if (arm.fitted && profile) {
    const off = (y) => {
      const run = runAt(y);
      const at = edgeAt(profile.armOuter, y);
      return run && at !== null ? at - run[0] : null;
    };
    let band = -Infinity;
    for (let y = arm.join - STANDOFF_BAND + 0.25; y < arm.join; y += 1) band = Math.max(band, off(y) ?? -Infinity);
    let worst = -Infinity;
    let worstAt = 0;
    for (let y = arm.join + 0.25; y <= Math.min(profile.elbowY, arm.hem - 4); y += 1) {
      const o = off(y);
      if (o !== null && o > worst) [worst, worstAt] = [o, y];
    }
    standoff = { band, worst };
    if (worst > band + STANDOFF_SLACK && problems.length < 3) {
      problems.push(
        `its outside stands ${worst.toFixed(1)} off the arm at y ${Math.round(worstAt)}, where the band stands ${band.toFixed(1)} — cloth slanting out below the band`
      );
    }
  }
  /* the fitted one: never wider going down, and no jump in either edge */
  let narrowest = Infinity;
  if (arm.fitted) {
    let last = null;
    /* down to where a cuff is gathered in: the cuff's own gather is the shared one, on every garment */
    const to = arm.cuffTop !== undefined ? arm.cuffTop - CUFF_GATHER_ROWS : arm.hem - 4;
    for (let y = arm.underarm + BAND_CLEAR + 0.25; y <= to; y += 2) {
      const run = runAt(y);
      if (!run) continue;
      const [l, r] = run;
      const width = r - l;
      narrowest = Math.min(narrowest, width);
      if (width - narrowest > SLEEVE_GROWTH && problems.length < 3) {
        problems.push(`widens to ${width.toFixed(1)} at y ${Math.round(y)}, ${(width - narrowest).toFixed(1)} past the narrowest above`);
      }
      if (last && (Math.abs(l - last[0]) > EDGE_STEP || Math.abs(r - last[1]) > EDGE_STEP) && problems.length < 3) {
        problems.push(`its edge steps ${Math.max(Math.abs(l - last[0]), Math.abs(r - last[1])).toFixed(1)} at y ${Math.round(y)}`);
      }
      last = [l, r];
    }
  }
  const ok = problems.length === 0;
  console.log(
    `${ok ? "ok  " : "HOLE"} ${bodyKey.padEnd(6)} ${label.padEnd(26)} carries on from the band` +
      (ok
        ? arm.fitted
          ? `: no step, never wider than ${narrowest.toFixed(1)} below the underarm, ` +
            `${standoff ? `at most ${standoff.worst.toFixed(1)} off the arm to the elbow (the band ${standoff.band.toFixed(1)})` : ""}`
          : ": no step"
        : `: ${problems.join("; ")} — a tube set under the band, not one piece with it`)
  );
  return ok ? 0 : 1;
}

/**
 * How much cloth a bare shoulder may carry: the antialiased edge of a bodice
 * that stops at the underarm, and no more.
 */
const BARE_SLACK = 25;
/** How far inside the trunk's edge a bodice's side may sit and still be its side. */
const SIDE_ROOM = 7;

/**
 * Is there cloth on a shoulder the cut leaves bare?
 *
 * A one-shoulder bodice was closed through the outline every bodice uses,
 * which runs up both armholes — so on the bare side it climbed the inside of
 * the arm to the shoulder point before the neckline set off across the chest
 * from the underarm, and a strip of dress lay on the bare arm. Every other
 * check passed it: the strip covered nothing it should not erase, and lay on
 * the body rather than over the page. This one asks, of each side a cut
 * leaves bare — see `NECKLINE_BARE_SHOULDERS` — whether any cloth lies
 * outside the trunk from above the shoulder down to the waist.
 */
function checkBareShoulders(bodyKey, label, paint, profile, cutId, seamY = profile.waistY) {
  const sides = cutId ? (NECKLINE_BARE_SHOULDERS[cutId] ?? []) : [];
  if (sides.length === 0) return 0;
  const trunkAt = (y) => edgeAt(profile.torso, Math.max(y, profile.armpitY)) ?? edgeAt(profile.torso, profile.armpitY);
  let failed = 0;
  for (const side of sides) {
    let count = 0;
    let first = null;
    /* down to her waist — or to a seam above it, below which a skirt hung from it falls clear of her by design */
    for (let y = profile.shoulderPointY - 12; y <= Math.min(profile.waistY, seamY) - 4; y++) {
      const edge = trunkAt(y) - SIDE_ROOM;
      for (let x = 0; x < W / 2; x++) {
        const cx = side === "left" ? x : W - 1 - x;
        if (x >= edge) break;
        if (paint[y * W + cx] >= 0.5) {
          count++;
          if (!first) first = [cx, y];
        }
      }
    }
    const ok = count <= BARE_SLACK;
    if (!ok) failed++;
    console.log(
      `${ok ? "ok  " : "HOLE"} ${bodyKey.padEnd(6)} ${label.padEnd(26)} ` +
        `bare ${side} shoulder: ${count} px of cloth on it` +
        (ok ? "" : `, first at ${first[0]},${first[1]} — cloth on a shoulder the cut takes off`)
    );
  }
  return failed;
}

/** How much skin may show under an arm the cloth covers: an antialiased edge. */
const UNDERARM_SLACK = 8;
/** How much of the arm's width cloth must span, row after row below the armpit, to be on the arm. */
const ON_ARM = 0.6;

/**
 * Does skin show under an arm the cloth is on?
 *
 * The off-shoulder was a band across the chest at the height of the armpit,
 * its ends standing on the outer arms — so between each arm and the chest the
 * armpit showed above it. A sleeve, or a band round the arm, is sewn to the
 * bodice under the arm, and the cloth runs on from one into the other: where
 * the cloth is on the arm, the armpit is covered. This asks, on each side
 * whose arm the cloth covers below the armpit, whether any skin shows in the
 * hollow between the arm and the chest, from a little above the armpit down to
 * where the arm leaves the side.
 */
function checkUnderarm(bodyKey, label, paint, cover, profile, loud) {
  const below = profile.armpitY + 8;
  const inner = edgeAt(profile.armInner, below);
  const trunk = edgeAt(profile.torso, below);
  if (inner === null || trunk === null) return 0;
  let failed = 0;
  for (const side of ["left", "right"]) {
    const at = (x) => (side === "left" ? x : W - 1 - x);
    /* is the cloth on this arm? most of its width, on most rows just below the armpit */
    let onRows = 0;
    let rows = 0;
    for (let y = profile.armpitY + 12; y <= profile.armpitY + 30; y += 2) {
      const o = edgeAt(profile.armOuter, y);
      const i = edgeAt(profile.armInner, y);
      if (o === null || i === null) continue;
      rows++;
      let lit = 0;
      for (let x = Math.ceil(o); x <= Math.floor(i); x++) if (paint[y * W + at(x)] >= 0.5) lit++;
      if (lit >= ON_ARM * (i - o)) onRows++;
    }
    if (rows === 0 || onRows < rows * 0.7) continue;
    /* the hollow: between the arm's inside and the chest, above where the arm leaves the side */
    let skin = 0;
    let first = null;
    for (let y = profile.armpitY - 16; y <= profile.armpitY + 6; y++) {
      for (let x = Math.floor(inner) - 3; x <= Math.ceil(trunk) + 3; x++) {
        const k = y * W + at(x);
        if (cover[k] > 0.5 && paint[k] < 0.5) {
          skin++;
          if (!first) first = [at(x), y];
        }
      }
    }
    const ok = skin <= UNDERARM_SLACK;
    if (!ok) failed++;
    if (!ok || loud) {
      console.log(
        `${ok ? "ok  " : "HOLE"} ${bodyKey.padEnd(6)} ${label.padEnd(26)} ` +
          `under the ${side} arm: ${skin} px of skin` +
          (ok ? "" : `, first at ${first[0]},${first[1]} — the armpit shows above cloth that is on the arm`)
      );
    }
  }
  return failed;
}

/* ------------------------------------------------------- sleeve widths */

/**
 * How much a sleeve may widen, anywhere between its underarm and its hem.
 *
 * A sleeve hangs from the shoulder like a tube: widest at the underarm and
 * tapering to the wrist, bridging the forearm rather than following it. Drafted
 * along the arm's own outline, every long sleeve here swelled below the elbow —
 * on him 48 units across at the upper arm, 61 under the elbow, 40 at the wrist,
 * which is a puff sleeve whether or not anyone chose one. Two units is the
 * rasterising and the curve of the hem, no more.
 */
const SLEEVE_GROWTH = 2;
/** Loose on purpose, and allowed their shape: they are the sleeves that billow — and a butterfly's wing, which is no tube at all. */
const LOOSE_SLEEVES = ["puff", "bishop", "bell", "flutter", "butterfly"];

/** Where a set of outlines crosses one row, sorted, per outline. */
function crossingsAt(polys, y) {
  return polys.map((poly) => {
    const xs = [];
    for (let i = 0; i < poly.length; i++) {
      const [ax, ay] = poly[i];
      const [bx, by] = poly[(i + 1) % poly.length];
      if ((ay <= y && by > y) || (by <= y && ay > y)) xs.push(ax + ((y - ay) * (bx - ax)) / (by - ay));
    }
    return xs.sort((a, b) => a - b);
  });
}

/**
 * The left sleeve's width, row by row from its underarm to its hem, and the
 * most it ever grows past the narrowest it has been above. A sleeve cut as its
 * own piece is measured across that piece; one cut in one with the body, across
 * the outermost run of cloth on each row.
 */
function sleeveGrowth(paths, bodyKey, sleeve, own = false) {
  const top = SLEEVE_KIT.underarmRow(bodyKey, sleeve);
  const cuff = SLEEVE_KIT.hemRow(bodyKey, sleeve);
  if (top === null || cuff === null) return null;
  const pieces = paths.map((d) => flatten(d).flat());
  /* given the sleeves alone — a robe's — each is measured as a piece of its own, however it is cut */
  const cutOn = !own && SLEEVE_KINDS[sleeve.type].construction === "cut-on";
  let narrowest = Infinity;
  let worst = { grows: 0, y: null, width: null };
  /*
    Read a quarter of a unit off each whole row. A cuff's band is sewn over
    the sleeve's straight under-hem, and when that hem lands exactly on a row
    read here, the crossings along it are rounding noise — eighteen of them on
    one row, which read as the sleeve suddenly narrowing to half its width.
  */
  for (let y = Math.ceil(top) + 1.25; y <= cuff - 2; y += 2) {
    const rows = crossingsAt(pieces, y);
    let width = null;
    if (cutOn) {
      /*
        The outermost run of cloth on the row, its pieces merged: a cut-on
        sleeve's cuff overlaps the sleeve it ends, and read piece by piece the
        two looked like a sleeve narrowing to nothing and widening again.
      */
      const spans = [];
      for (const xs of rows) for (let k = 0; k + 1 < xs.length; k += 2) spans.push([xs[k], xs[k + 1]]);
      spans.sort((a, b) => a[0] - b[0]);
      if (spans.length >= 3) {
        let [l0, l1] = spans[0];
        for (const [a, b] of spans.slice(1)) {
          /* never across the centre line: cloth there is the body's — a skirt the sleeve hangs against — not the sleeve's */
          if (a > l1 + 0.5 || b > W / 2) break;
          l1 = Math.max(l1, b);
        }
        width = l1 - l0;
      }
    } else {
      const own = rows.find((xs, i) => xs.length >= 2 && Math.max(...pieces[i].map(([x]) => x)) < W / 2 - 10);
      if (own) width = own[own.length - 1] - own[0];
    }
    if (width === null) continue;
    narrowest = Math.min(narrowest, width);
    if (width - narrowest > worst.grows) worst = { grows: width - narrowest, y, width };
  }
  return worst;
}

/**
 * Does the checked-in profile still describe the shipped photograph?
 *
 * `src/lib/mannequin/profile.ts` is generated by `npm run measure:body`, and
 * every outline in the wardrobe is drafted from it. Replace a PNG without
 * regenerating and the whole wardrobe is cut to a body that is no longer there
 * — silently, because nothing else here reads both.
 */
const PROFILE_SLACK = 2;
/** Grey levels, 0–1: a little under one step of an 8-bit channel either way. */
const LIGHT_SLACK = 0.004;

function checkProfile(bodyKey, body, profile) {
  const problems = [];
  const measured = measureBody(join(ROOT, "public", body.view.front));

  for (const key of ["shoulderPointY", "elbowY", "wristY", "armpitY", "waistY", "hipY", "crotchY"]) {
    if (Math.abs(measured[key] - profile[key]) > PROFILE_SLACK) {
      problems.push(
        `${key} is ${profile[key]} in profile.ts but ${measured[key]} in the ` +
          `photograph — run "npm run measure:body"`
      );
    }
  }

  // The light a skin tone is drawn over, read off the same photograph.
  for (const key of ["median", "highlight"]) {
    if (Math.abs(measured.light[key] - (profile.light?.[key] ?? -1)) > LIGHT_SLACK) {
      problems.push(
        `light.${key} is ${profile.light?.[key]} in profile.ts but ` +
          `${measured.light[key]} in the photograph — run "npm run measure:body"`
      );
    }
  }

  for (const key of ["torso", "armOuter", "armInner", "legOuter", "legInner"]) {
    const a = profile[key];
    const b = measured[key];
    let worst = 0;
    for (let i = 0; i < Math.min(a.x.length, b.x.length); i++) {
      if (a.x[i] === null || b.x[i] === null) continue;
      worst = Math.max(worst, Math.abs(a.x[i] - b.x[i]));
    }
    if (worst > PROFILE_SLACK) {
      problems.push(
        `${key} is up to ${worst.toFixed(1)} units off the photograph — ` +
          `run "npm run measure:body"`
      );
    }
  }

  console.log(
    `${problems.length ? "HOLE" : "ok  "} ${bodyKey.padEnd(6)} ` +
      `profile               ${problems.length ? "stale" : "matches the photograph"}`
  );
  for (const problem of problems) {
    console.log(`     ${bodyKey.padEnd(6)} profile   ${problem}`);
  }
  return problems.length;
}
/** One tile of the collar contact sheet: the neck and shoulders, cropped. */
const TILE = { x0: 176, y0: 126, w: 248, h: 208, cols: 3 };

/** How far off a seam may sit before it is a gap rather than an allowance. */
/**
 * How far a flat collar may sit inside an opening before it is in the way.
 *
 * Not the seam allowance, which is SEAM_SLACK: this is the spread between the
 * several garments one collar is sewn to. The blouse cuts its crew four units
 * deeper than the t-shirt and the dress cuts its own from a different ease, so
 * a single drawing is a few units inside one of them whatever it does, and the
 * collar has to cover the shallowest seam to be sewn to it at all. Eight units
 * covers that spread and nothing more — what this is for stood at seventeen.
 */
const FLAT_SLACK = 8;

const SEAM_SLACK = 3;
/** Cloth a collar must share with the garment before it counts as sewn on. */
const MIN_ATTACHED = 150;
/** Collar over neither cloth nor body: out in space, and always a mistake. */
const MAX_FLOATING = 80;
/**
 * How far a `behindBody` band may stand clear of the neck it wraps.
 *
 * The visible part of the band is the sliver either side of the throat, so this
 * is really the band's thickness seen edge-on: about 1.5 cm of cloth.
 */
const BEHIND_MARGIN = 9;
/** Below this the neck has become shoulder, and a band has no business there. */
const NECK_FLOOR = 196;
/** Where a collar is sewn: the collar points the neckline runs between. */
const NECK_SEAM_Y = 180;

/**
 * Where the head stops and the neck begins, read from the silhouette.
 *
 * Walking up from the chest the figure narrows to the neck column and then
 * widens again into the jaw; the last row still narrowing is the jawline. On
 * both shipped figures that lands at y 150 — four units above `anchors.chinY`,
 * which is why that anchor is not used as the bound.
 *
 * It matters because **nothing is ever drawn in front of a collar.**
 * `BodyAsset.overlay` is `["forearm", "hand"]`: the arms come back over the
 * cloth and the head never does. So a collar rising past the jaw is not a
 * collar tucked under a chin — it is cloth painted across a face, which is what
 * the ruffle and the turtleneck were doing, nine and five units' worth.
 */
/** How much the neck column may wander before it counts as the jaw. */
const JAW_SLACK = 4;

function jawline(rows, anchors) {
  let narrowest = Infinity;
  let jaw = anchors.chinY;
  for (let y = anchors.shoulderY; y > anchors.crownY; y -= 1) {
    const row = rows[y];
    if (!row) continue;
    narrowest = Math.min(narrowest, row.width);
    // The column runs at a steady width for fifty units and then flares. The
    // last row before it flares is the jawline: y 138 on both shipped figures.
    if (row.width > narrowest + JAW_SLACK) break;
    jaw = y;
  }
  return jaw;
}

/**
 * How far a drawing may differ from its declared stand.
 *
 * Generous, because a collar's topmost pixel is not always its band — a ruff's
 * scallops and a bow's loops rise past it. What this catches is the failure
 * that actually happened: every collar drawn to one height while nine
 * different heights were written down.
 */
const STAND_SLACK = 8;

/* ------------------------------------------------------------ collar shape */

/** Two collars whose boxes agree this closely, in cm, are the same collar. */
const ALIKE_CM = 1.5;
/**
 * Two bands — collars with no fall — are the same collar only if they close
 * the same way at the throat and their drawn heights agree this closely, in
 * cm. A band round a throat is as wide as the throat, so every band shares a
 * box within `ALIKE_CM`; what tells one from another is its height and how
 * its ends close — a tab buttoned over the other end, or two ends meeting —
 * which each record declares as `build.front` and a box cannot see.
 */
const BAND_ALIKE_CM = 0.5;
/**
 * Two collars whose boxes agree are still told apart if their silhouettes do
 * not: alike only when what each paints overlaps this much of what either
 * paints (intersection over union). A shirt collar's V and points and a
 * turtleneck's band fill boxes of nearly one size round the same neck, and
 * the eye tells them apart at once — which the box alone could not see.
 */
const ALIKE_OVERLAP = 0.75;
/**
 * How much bigger the largest collar must be than the smallest, by area.
 *
 * A band at the throat and a collar across both shoulders are not the same
 * size in reality, and nine drawings that all fit the same hundred square
 * units are nine costumes on one shape.
 */
const SPREAD = 6;

/** The painted bounding box of a drawing, in canvas units. */
function boundingBox(paint) {
  let x0 = W;
  let x1 = -1;
  let y0 = H;
  let y1 = -1;
  for (let i = 0; i < paint.length; i++) {
    if (paint[i] < 0.5) continue;
    const x = i % W;
    const y = (i / W) | 0;
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  return x1 < 0 ? null : { x0, x1, y0, y1, w: x1 - x0, h: y1 - y0 };
}

const cm = (units) => units * BODY_CANVAS.cmPerUnit;

/**
 * Is each collar the size and shape its record says it is?
 *
 * Every other check here passes a collar that has quietly shrunk to a band at
 * the neck: it is still sewn to the seam, still covers what it claims, still
 * hangs over cloth rather than space. Nine collars can satisfy all of that and
 * be, in silhouette, the same collar drawn nine times — which is what the
 * first nine were. Three questions catch it, and none of them are about seams:
 *
 *   • **the declared size** — the drawing lands inside the `footprint` its
 *     record gives, in centimetres. A sailor collar cannot shrink to mandarin
 *     size without the record being edited to say so, which is a change
 *     somebody has to make on purpose.
 *   • **no two alike** — two boxes that agree within `ALIKE_CM` on both axes,
 *     painting nearly the same silhouette — `ALIKE_OVERLAP` — are not telling
 *     two collars apart, whatever the paths inside them say. Two bands are
 *     held to their heights instead — see `BAND_ALIKE_CM`.
 *   • **a real spread** — the largest box is at least `SPREAD`× the smallest.
 *     This is the one that fails when every collar is drawn to whatever fits
 *     most easily round a neck.
 */
function checkCollarShapes(bodyKey, paints) {
  const problems = [];
  const boxes = [];

  for (const [id, paint] of paints) {
    const collar = collars.find((c) => c.id === id);
    const box = boundingBox(paint);
    if (!box) {
      problems.push(`${id} paints nothing at all`);
      continue;
    }
    boxes.push({ id, box });

    const want = collar.footprint;
    const got = { width: cm(box.w), drop: cm(box.h) };
    for (const axis of ["width", "drop"]) {
      const [lo, hi] = want[axis];
      if (got[axis] < lo || got[axis] > hi) {
        problems.push(
          `${id} is ${got[axis].toFixed(1)} cm ${axis}, outside the ` +
            `${lo}–${hi} cm its record declares` +
            (got[axis] < lo ? " — drawn smaller than it is" : " — oversized")
        );
      }
    }
    console.log(
      `     ${bodyKey.padEnd(6)} ${id.replace(`${bodyKey}-`, "").padEnd(20)} ` +
        `${cm(box.w).toFixed(1).padStart(5)} × ${cm(box.h).toFixed(1).padStart(5)} cm` +
        `   x ${box.x0}–${box.x1}, y ${box.y0}–${box.y1}`
    );
  }

  /* how much of what either of two collars paints both paint: their silhouettes' overlap */
  const overlap = (pa, pb) => {
    let [both, either] = [0, 0];
    for (let i = 0; i < pa.length; i++) {
      const [x, y] = [pa[i] >= 0.5, pb[i] >= 0.5];
      if (x && y) both++;
      if (x || y) either++;
    }
    return either ? both / either : 1;
  };
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i];
      const b = boxes[j];
      const dw = Math.abs(cm(a.box.w) - cm(b.box.w));
      const dh = Math.abs(cm(a.box.h) - cm(b.box.h));
      const [ca, cb] = [a, b].map(({ id }) => collars.find((c) => c.id === id));
      const bands = ca?.build.fall === "none" && cb?.build.fall === "none";
      const shared = !bands && dw <= ALIKE_CM && dh <= ALIKE_CM ? overlap(paints.get(a.id), paints.get(b.id)) : 0;
      const alike = bands
        ? (ca.build.front ?? "") === (cb.build.front ?? "") && dh <= BAND_ALIKE_CM
        : dw <= ALIKE_CM && dh <= ALIKE_CM && shared >= ALIKE_OVERLAP;
      if (alike) {
        problems.push(
          `${a.id} and ${b.id} occupy the same box ` +
            `(${dw.toFixed(1)} cm and ${dh.toFixed(1)} cm apart), their silhouettes ${(100 * shared).toFixed(0)}% the same — ` +
            `nothing in the silhouette tells them apart`
        );
      }
    }
  }

  if (boxes.length > 1) {
    const areas = boxes.map((b) => ({ id: b.id, a: b.box.w * b.box.h }));
    areas.sort((p, q) => p.a - q.a);
    const smallest = areas[0];
    const largest = areas[areas.length - 1];
    const ratio = largest.a / smallest.a;
    console.log(
      `     ${bodyKey.padEnd(6)} spread            ` +
        `${largest.id.replace(`${bodyKey}-`, "")} is ${ratio.toFixed(1)}× the box of ` +
        `${smallest.id.replace(`${bodyKey}-`, "")}`
    );
    if (ratio < SPREAD) {
      problems.push(
        `the ${boxes.length} collars span only ${ratio.toFixed(1)}× in area, ` +
          `under the ${SPREAD}× a set running from a throat band to a ` +
          `shoulder-wide collar has to cover — they are all the same size`
      );
    }
  }

  for (const problem of problems) {
    console.log(`HOLE ${bodyKey.padEnd(6)} shape     ${problem}`);
  }
  return problems.length;
}

/* ------------------------------------------------------------ collar edges */

/**
 * A segment longer than this, once the path is flattened, was a straight line
 * in the source. A cubic comes out of `flatten` as eighteen short steps; an
 * `L` comes out as one long one, so the two are told apart by length alone.
 */
const LONG_SEGMENT = 8;

/**
 * How much of a collar's boundary may be straight.
 *
 * Cloth has no straight edges, and this is the check that says so. Every collar
 * here was once a hand-typed polygon — `M297 188 L271 180 L256 202 L285 233 Z`
 * and twelve more like it — and no other check in this file can see that: a
 * polygon is sewn to the neckline just as neatly as a curve, covers exactly
 * what it claims, and lands inside its declared footprint. It simply looks like
 * folded paper, which is a fact about the drawing that nothing was asserting.
 *
 * Measured, the old shirt leaf and the old male collar are 100% straight and
 * the old sailor panel 83%; rebuilt on curves they are 0%. What is left above
 * zero in a passing collar is the band, whose top edge genuinely is straight
 * because a band is a strip of cloth — so this is not zero, but it is nowhere
 * near where a polygon lands.
 */
const MAX_STRAIGHT = 0.45;

/** The share of a drawing's boundary length carried by straight runs. */
function straightness(paths) {
  let total = 0;
  let long = 0;
  for (const d of paths) {
    for (const poly of flatten(d)) {
      for (let i = 0; i < poly.length - 1; i++) {
        const len = Math.hypot(
          poly[i + 1][0] - poly[i][0],
          poly[i + 1][1] - poly[i][1]
        );
        total += len;
        if (len > LONG_SEGMENT) long += len;
      }
    }
  }
  return total > 0 ? long / total : 0;
}

/**
 * No collar may paint above the jawline.
 *
 * The rule that stands in for a chin: since the head is never redrawn over the
 * cloth, the cloth has to stop below it. A collar that tops out on the jaw is
 * not tucked under it — head-on there is nothing in front of it at all.
 */
function checkCollarHeight(bodyKey, paints, jaw) {
  const problems = [];
  for (const [id, paint] of paints) {
    const box = boundingBox(paint);
    if (!box) continue;
    console.log(
      `     ${bodyKey.padEnd(6)} ${id.replace(`${bodyKey}-`, "").padEnd(20)} ` +
        `tops out at y ${String(box.y0).padStart(3)}, jaw at y ${jaw}` +
        (box.y0 < jaw ? "" : "   clear")
    );
    if (box.y0 < jaw) {
      problems.push(
        `${id} paints ${jaw - box.y0} units above the jawline at y ${jaw} — ` +
          `nothing is drawn in front of a collar, so that is cloth across a face`
      );
    }
  }
  for (const problem of problems) {
    console.log(`HOLE ${bodyKey.padEnd(6)} height    ${problem}`);
  }
  return problems.length;
}

function checkCollarEdges(bodyKey, outlines) {
  const problems = [];
  for (const [id, paths] of outlines) {
    const straight = straightness(paths);
    console.log(
      `     ${bodyKey.padEnd(6)} ${id.replace(`${bodyKey}-`, "").padEnd(20)} ` +
        `${(straight * 100).toFixed(0).padStart(3)}% of its edge is straight`
    );
    if (straight > MAX_STRAIGHT) {
      problems.push(
        `${id} is ${(straight * 100).toFixed(0)}% straight edges, over the ` +
          `${(MAX_STRAIGHT * 100).toFixed(0)}% a piece of cloth can be — it is ` +
          `drawn as a polygon, and will read as folded paper whatever it is ` +
          `shaded with`
      );
    }
  }
  for (const problem of problems) {
    console.log(`HOLE ${bodyKey.padEnd(6)} edges     ${problem}`);
  }
  return problems.length;
}

/** Is any painted pixel within `slack` of this point? */
function paintedNear(paint, x, y, slack) {
  const x0 = Math.max(0, Math.round(x) - slack);
  const x1 = Math.min(W - 1, Math.round(x) + slack);
  const y0 = Math.max(0, Math.round(y) - slack);
  const y1 = Math.min(H - 1, Math.round(y) + slack);
  for (let py = y0; py <= y1; py++) {
    for (let px = x0; px <= x1; px++) {
      if (paint[py * W + px] >= 0.5) return true;
    }
  }
  return false;
}

/**
 * Do the collars fit the garments they say they fit?
 *
 * Everything here is checked against *every* garment a collar names, never a
 * sample, because that is where the variation is: three tops that share a yoke
 * still cut three different openings, and a collar is sewn to the opening.
 *
 * Four questions per pair, and the first is the one that matters:
 *
 *   • **no gap** — the neckline seam runs under the collar for its whole
 *     length. A collar that stops above it leaves an unfinished edge, which is
 *     what "sewn into the neckline" means when you check it rather than say it.
 *   • **attached** — the two share enough cloth to be sewn together at all,
 *     so a collar cannot hover a few units clear of the garment.
 *   • **not floating** — no collar pixel lies over neither cloth nor body. A
 *     cowl over a bare chest is on the body and fine; a collar wider than the
 *     shoulder it sits on is not.
 *   • **coverage** — the pair together leave no body erased and unpainted,
 *     which is the same rule every garment is already held to, applied to the
 *     union of what the two claim.
 */
function checkCollars(bodyKey, cover, body, painted, rows) {
  const problems = [];
  const wardrobe = garmentsFor(bodyKey);
  const mine = collarsFor(bodyKey);
  const paints = new Map();
  /** Each collar's front outline, for the straight-edge check. */
  const outlines = new Map();
  /** The behind-the-neck half of each band, for the contact sheet. */
  const backs = new Map();
  /**
   * The cut that presents a given opening, on a garment that has cuts.
   *
   * A collar names the opening it needs and a neckline presents one, so a
   * mandarin on this dress means the dress cut to something with cloth at the
   * base of the throat — `high`, `keyhole` or `collared` — and not whichever cut
   * it happens to default to. Measured against the default the band covered 53
   * of 289 points of a scooped neckline, which is true and is a question nobody
   * asked: that pair is not offered.
   */
  /** Whether a collar is sewn into the opening a cut presents — see `Collar.cuts`. */
  const sews = (collar, opening) =>
    opening !== null && opening !== undefined && (collar.cuts ?? [collar.opening]).includes(opening);
  /**
   * Every cut of a garment that offers a collar — not only the first with
   * its opening. A collar was measured on one cut per opening, so a Peter Pan
   * was only ever checked on the round neck, and sat above the scoop's
   * opening and floated inside the boat's with every check passing.
   */
  /* a collar naming the cuts it follows — the sailor's — is sewn to those, each drawn its own way; any other, to the cuts presenting its opening */
  const cutsFor = (garment, collar) =>
    cutsOf(garment.asset.front).filter((c) => (collar.necklines ? collar.necklines.includes(c) : sews(collar, NECKLINE_OPENING[c])));

  /** A garment's cloth, cut to an opening — on a garment with cuts, to one cut presenting it — in its own sleeve, or one given. */
  const clothFor = (garment, opening, cut = null, sleeve = null) => {
    const key = `${cut ? `${garment.id}:${opening}:${cut}` : `${garment.id}:${opening}`}${sleeve ? `:${sleeve.type}:${sleeve.length}` : ""}`;
    if (!painted.has(key)) {
      painted.set(
        key,
        rasterize(artPaths(garment.asset.front, body, { opening, cut, sleeve }))
      );
    }
    return painted.get(key);
  };

  /*
    The sleeves a collar is checked with on a cut. A collar cut to the bodice
    as it is drawn — the sailor's, round a boat or a square — moves with it,
    and a cap sleeve, cut in one with the bodice, or a dropped shoulder opens
    those necks wider: so it is checked with every sleeve the cut takes, and
    with none. Any other collar, with the garment's own sleeve, as before.
  */
  const sleevesFor = (garment, collar, cut) => {
    if (!collar.necklines || !cut || !garment.sleeves || !CUT_MODULES[garment.asset.front]?.bodiceFor) return [null];
    if (NECKLINE_SLEEVES[cut] !== "both") return [null];
    const types = garment.sleeves.types.filter((t) => SLEEVE_KINDS[t].bodies.includes(bodyKey) && SLEEVE_KINDS[t].construction !== "band");
    return [null, { type: "set-in", length: "sleeveless" }, ...types.map((type) => ({ type, length: SLEEVE_KINDS[type].lengths[0] }))];
  };

  for (const collar of mine) {
    const before = problems.length;
    const front = artPaths(collar.asset.front, body);
    const paint = rasterize(front);
    paints.set(collar.id, paint);
    outlines.set(collar.id, front);

    /*
      The band behind the neck, judged by its own rule.

      It is drawn under the photograph, so most of it is hidden and the rest
      sits against the background above the shoulder line — which the front
      layer's "nothing may hang over neither cloth nor body" would reject, and
      rightly, since for a front piece that is always a mistake. What is wrong
      *here* is a band that is not a band: every visible pixel has to hug the
      neck, or the piece is a cape hanging behind the figure.
    */
    if (collar.asset.behindBody) {
      const back = rasterize(
        artPaths(collar.asset.behindBody, body, { behind: true })
      );
      backs.set(collar.id, back);
      let stray = 0;
      let worst = null;
      for (let i = 0; i < back.length; i++) {
        if (back[i] < 0.5) continue;
        const x = i % W;
        const y = (i / W) | 0;
        if (cover[i] > 0.5) continue; // hidden behind the body: always fine
        const row = rows[y];
        const clear =
          !row || y > NECK_FLOOR
            ? Infinity
            : Math.max(row.lo - x, x - row.hi, 0);
        if (clear > BEHIND_MARGIN) {
          stray++;
          if (!worst) worst = [x, y];
        }
      }
      if (stray > 0) {
        problems.push(
          `${collar.id} behindBody: ${stray} px stand more than ` +
            `${BEHIND_MARGIN} units clear of the neck (first at ` +
            `${worst[0]},${worst[1]}) — that is a cape, not a collar band`
        );
      }
      if (back.length && !back.some((v) => v >= 0.5)) {
        problems.push(`${collar.id} names a behindBody drawing that paints nothing`);
      }
    } else if (collar.build.stand > 0) {
      problems.push(
        `${collar.id} stands ${collar.build.stand} units but has no behindBody ` +
          `piece — a band that never passes behind the neck reads as a decal`
      );
    }

    /*
      Does the drawing stand as high as the record says?

      This is the assertion the nine collars needed and did not have. They all
      shared one 22-unit band while their records declared 16, 0, 22, 14, 10, 0,
      12, 18 and 30 — nine numbers describing nothing, and the visible result
      was a mandarin with something stuck to the front, whichever you picked.
      `stand` only means anything if the cloth has to obey it.
    */
    const top = boundingBox(paint)?.y0;
    if (top !== undefined) {
      const drawn = NECK_SEAM_Y - top;
      if (Math.abs(drawn - collar.build.stand) > STAND_SLACK) {
        problems.push(
          `${collar.id} declares a ${collar.build.stand}-unit stand but its ` +
            `drawing rises ${drawn} above the neckline — the number and the ` +
            `cloth disagree`
        );
      }
    }

    // What it claims, on its own. A collar may not name a zone it does not
    // cover end to end, whatever the garment beneath happens to hide.
    if (collar.coverage.length > 0) {
      const { holes } = countHoles(
        cover,
        erasedZones(body, collar.coverage),
        [paint]
      );
      if (holes > 40) {
        problems.push(
          `${collar.id} claims ${collar.coverage.join(", ")} but leaves ` +
            `${holes} px of it bare`
        );
      }
    }

    /*
      And only where the garment can actually be cut to it. A garment with
      necklines offers a collar if *some* cut presents the opening it needs;
      one without them cuts whatever its drawing cuts, as before.
    */
    const fits = wardrobe.filter(
      (g) =>
        collarsForGarment(g).includes(collar) &&
        (cutsOf(g.asset.front).length === 0 || cutsFor(g, collar).length > 0)
    );
    if (fits.length === 0) {
      problems.push(`${collar.id} fits nothing in the ${bodyKey} wardrobe`);
    }

    let sewnTo = 0;
    let sleevedTo = 0;
    for (const garment of fits) {
    for (const cut of cutsOf(garment.asset.front).length > 0 ? cutsFor(garment, collar) : [null]) {
    sewnTo++;
    for (const sleeve of sleevesFor(garment, collar, cut)) {
      if (sleeve) sleevedTo++;
      /* the opening this cut presents, and the collar as it is drawn on it */
      const opening = cut ? (NECKLINE_OPENING[cut] ?? collar.opening) : collar.opening;
      const cloth = clothFor(garment, opening, cut, sleeve);
      const sewn = COLLAR_CLOTH[collar.asset.front] && cut ? rasterize(artPaths(collar.asset.front, body, { cut, sleeve })) : paint;
      const pair = `${collar.id} × ${garment.id}${cut ? ` · ${cut}` : ""}${sleeve ? ` · ${sleeve.type} ${sleeve.length}` : ""}`;

      /*
        Its size on this cut, where its record gives one: a collar cut to
        each neckline it follows — the sailor's round a boat, a round neck, a
        square, down a wrap — is held to that cut's own footprint, as
        `checkCollarShapes` holds it to its first.
      */
      const want = cut ? collar.footprintOn?.[cut] : undefined;
      if (want) {
        const box = boundingBox(sewn);
        const got = box ? { width: cm(box.w), drop: cm(box.h) } : { width: 0, drop: 0 };
        for (const axis of ["width", "drop"]) {
          const [lo, hi] = want[axis];
          if (got[axis] < lo || got[axis] > hi)
            problems.push(`${pair}: ${got[axis].toFixed(1)} cm ${axis}, outside the ${lo}–${hi} cm its record declares on this cut`);
        }
        if (!sleeve) console.log(`     ${bodyKey.padEnd(6)} ${`${collar.id.replace(`${bodyKey}-`, "")} · ${cut}`.padEnd(28)} ${got.width.toFixed(1).padStart(5)} × ${got.drop.toFixed(1).padStart(5)} cm`);
      }

      const seam = neckSeam(garment.asset.front, body, opening, cut, sleeve);
      if (!seam) {
        problems.push(`${garment.id} accepts collars but exports no NECK_SEAM`);
      } else {
        /*
          An open-fronted collar is excused the stretch of seam in its own
          opening — and only that stretch: a bare point must have the collar's
          cloth on *both* sides of it along its row, which is what "between the
          panels" means. A collar that has simply come off its seam leaves bare
          points with cloth on one side or none, and those still fail.
        */
        const between = (x, y) => {
          if (collar.build.front !== "open") return false;
          const row = Math.round(y) * W;
          let left = false;
          let right = false;
          for (let c = 0; c < W; c++) {
            if (sewn[row + c] < 0.5) continue;
            if (c < x) left = true;
            else right = true;
          }
          return left && right;
        };
        const bare = seam.filter(
          ([x, y]) => !paintedNear(sewn, x, y, SEAM_SLACK) && !between(x, y)
        );
        if (bare.length > 0) {
          const [x, y] = bare[0];
          problems.push(
            `${pair}: the neckline is not covered — ${bare.length} of ` +
              `${seam.length} points bare, first at ${Math.round(x)},${Math.round(y)}`
          );
        }
      }

      /*
        A collar with no stand may not rise above that seam at all.

        `Collar.build.stand` is documented as "how far the band rises **above
        the neckline seam**", and until now nothing held a drawing to it below
        the whole-collar height check — which measures one topmost pixel
        against a flat y 180 and so cannot see cloth sitting inside the middle
        of a curved opening.

        `stand: 0` is the case with no ambiguity in it. A flat collar lies *on*
        the garment, outside the opening; the neck comes up through the
        garment's opening in front of nothing. Let it paint above the seam and
        it fills the top of that opening and leaves a smaller round hole of its
        own, with the neck through the middle — which is exactly how the Peter
        Pan came to read as a ring rather than as cloth. Measured, its inner
        edge sat 18 units inside the blouse's opening.

        Read per column, against the seam directly above or below it, because a
        neckline is a curve: at the collar point the seam is up at the shoulder
        and at centre front it is thirty-odd units lower, and a single flat
        bound would either let the middle float or condemn the ends.
      */
      if (seam && collar.build.stand === 0) {
        const ceiling = new Float64Array(W).fill(Infinity);
        for (const [sx, sy] of seam) {
          const c = Math.round(sx);
          if (c >= 0 && c < W) ceiling[c] = Math.min(ceiling[c], sy);
        }
        /* Past the collar point the neckline has become the shoulder seam, so
           the bound out there is the nearest end of the curve. */
        let carry = Infinity;
        for (let x = 0; x < W; x++) {
          if (ceiling[x] === Infinity) ceiling[x] = carry;
          else carry = ceiling[x];
        }
        carry = Infinity;
        for (let x = W - 1; x >= 0; x--) {
          if (ceiling[x] === Infinity) ceiling[x] = carry;
          else carry = ceiling[x];
        }

        let risen = 0;
        let peak = 0;
        let peakAt = null;
        for (let x = 0; x < W; x++) {
          if (ceiling[x] === Infinity) continue;
          const limit = ceiling[x] - FLAT_SLACK;
          for (let y = 0; y < limit; y++) {
            if (sewn[y * W + x] < 0.5) continue;
            risen++;
            if (limit - y > peak) {
              peak = limit - y;
              peakAt = [x, y];
            }
            break;
          }
        }
        if (peak > 0) {
          problems.push(
            `${pair}: the collar lies ${Math.round(peak)} units inside the ` +
              `opening on ${risen} columns (worst at ${peakAt[0]},${peakAt[1]}) ` +
              `— it declares no stand, so every part of it belongs on or below ` +
              `the neckline, and cloth above it is a second, smaller neck hole`
          );
        }
      }

      /*
        "Floating" means cloth over neither the garment nor the body, which for
        a flat collar is always a mistake. A *standing* one is different: a ruff
        or a band rises beside the throat, where above the shoulder line there
        is simply no body to be over, and holding it to the flat rule would mean
        shrinking every standing collar until it lay down again. So above the
        neck the bound becomes the shoulder seam — which is what stops it
        becoming a cape, and is the thing actually worth forbidding.
      */
      const stands = collar.build.stand > 0;
      let attached = 0;
      let floating = 0;
      for (let i = 0; i < sewn.length; i++) {
        if (sewn[i] < 0.5) continue;
        if (cloth[i] >= 0.5) {
          attached++;
          continue;
        }
        if (cover[i] > 0.5) continue;
        const x = i % W;
        const y = (i / W) | 0;
        const besideTheNeck =
          stands &&
          y <= NECK_FLOOR &&
          x >= body.anchors.shoulderX.left &&
          x <= body.anchors.shoulderX.right;
        if (!besideTheNeck) floating++;
      }
      if (attached < MIN_ATTACHED) {
        problems.push(`${pair}: only ${attached} px of cloth in common — not sewn on`);
      }
      if (floating > MAX_FLOATING) {
        problems.push(
          `${pair}: ${floating} px hang over neither cloth nor body`
        );
      }

      const sleeved =
        garment.sleeves && (!cut || NECKLINE_SLEEVES[cut] === "both");
      /* less what the cut bares — a scoop opens the upper chest, a boat the shoulders — as every other check has it */
      const bares = cut ? (NECKLINE_BARES[cut] ?? []) : [];
      const bared = ownCoverage(garment).filter((z) => !bares.includes(z));
      const own = sleeved
        ? sleeveCoverage(bodyKey, bared, sleeve ?? garment.sleeves.default)
        : bared;
      const coverage = [...new Set([...own, ...collar.coverage])];
      const { holes, at } = countHoles(cover, erasedZones(body, coverage), [
        cloth,
        sewn,
      ]);
      if (holes > 40) {
        problems.push(
          `${pair}: ${holes} px erased and unpainted at x ${at.x0}–${at.x1}, ` +
            `y ${at.y0}–${at.y1}`
        );
      }
    }
    }
    }

    const bad = problems.length - before;
    console.log(
      `${bad > 0 ? "HOLE" : "ok  "} ${bodyKey.padEnd(6)} ` +
        `${collar.id.padEnd(26)} sewn to ${String(fits.length).padStart(2)} garment${fits.length === 1 ? "" : "s"}, ` +
        `checked on ${sewnTo === 1 ? "the one cut" : `each of the ${sewnTo} cuts`} that offer${sewnTo === 1 ? "s" : ""} it` +
        (sleevedTo ? `, and on them with ${sleevedTo} sleeves` : "") +
        (bad > 0 ? `, ${bad} problem(s)` : "")
    );
  }

  for (const problem of problems) {
    console.log(`     ${bodyKey.padEnd(6)} collar    ${problem}`);
  }
  return { problems: problems.length, paints, backs, outlines };
}

/** Every garment belongs to exactly one wardrobe, under a unique id. */
function checkWardrobes() {
  const problems = [];
  const seen = new Set();
  const known = Object.keys(bodies);

  for (const g of garments) {
    if (seen.has(g.id)) problems.push(`${g.id} is declared twice`);
    seen.add(g.id);

    const offered = known.filter((body) => garmentsFor(body).includes(g));
    if (offered.length !== 1) {
      problems.push(
        `${g.id} is "${g.gender}" and is offered on ${offered.length} bodies` +
          ` — a garment names exactly one`
      );
    }
  }

  for (const problem of problems) {
    console.log(`WRONG        wardrobe  ${problem}`);
  }
  return problems.length;
}

/**
 * Every collar belongs to one wardrobe, and is never offered outside it.
 *
 * The mirror of `checkWardrobes`, and for the same reason: a collar is drawn
 * against one figure's neck points, so one offered on the other body would sit
 * over a neckline it was never cut to — and if it claimed a zone, erase a
 * throat nothing paints back.
 */
function checkCollarWardrobes() {
  const problems = [];
  const seen = new Set();
  const known = Object.keys(bodies);

  for (const c of collars) {
    if (seen.has(c.id)) problems.push(`${c.id} is declared twice`);
    seen.add(c.id);

    if (!known.includes(c.gender)) {
      problems.push(`${c.id} is cut for "${c.gender}", which is not a body`);
    }
    if (!c.id.startsWith(`${c.gender}-`) || !c.id.endsWith("-collar")) {
      problems.push(`${c.id} is not named <body>-<name>-collar`);
    }
    if (c.compatibleWith.length === 0) {
      problems.push(`${c.id} fits no garment category — it can never be worn`);
    }
    const offered = known.filter((body) => collarsFor(body).includes(c));
    if (offered.length !== 1) {
      problems.push(
        `${c.id} is offered on ${offered.length} bodies — a collar names one`
      );
    }
  }

  // The assertion in one line: no collar reaches a garment from another body.
  for (const g of garments) {
    for (const c of collarsForGarment(g)) {
      if (c.gender !== g.gender) {
        problems.push(`${c.id} is selectable on ${g.id}, cut for ${g.gender}`);
      }
    }
    // A garment finishes its own neck or leaves it to a collar, never both.
    if (g.acceptsCollar && g.fabricRegions.includes("collar")) {
      problems.push(
        `${g.id} draws its own collar region and accepts a swappable one`
      );
    }
  }

  for (const problem of problems) {
    console.log(`WRONG        collars   ${problem}`);
  }
  return problems.length;
}


/* ----------------------------------------------------- drawn at all */

/**
 * Every garment draws, in everything it is drawn in.
 *
 * This file reads a drawing by evaluating its constants out of the source,
 * and a constant it cannot evaluate is not an error: it is simply missing,
 * and every rule then runs against whatever is left. That is how the t-shirt,
 * whose outline function took an optional argument this evaluator could not
 * yet read, was checked against nothing at all and passed. So two guards,
 * and both fail loudly:
 *
 * - **Read.** Every outline a drawing declares — a `*_PATH`, its `CLOTH` or
 *   `TUCKED` function, its jacket construction — has to have evaluated.
 * - **Drawn.** Every cut, sleeve and cuff it is drawn in has to put a real
 *   area of cloth down: `MIN_DRAWN` pixels, where the smallest garment here
 *   covers well over ten times that.
 */
const MIN_DRAWN = 2000;

/** How much cloth a raster holds. */
const areaOf = (cloth) => {
  let n = 0;
  for (let i = 0; i < cloth.length; i++) if (cloth[i] >= 0.5) n++;
  return n;
};

/** Fails for a raster with next to nothing in it, naming what was drawn. */
function drawn(bodyKey, label, cloth) {
  const area = areaOf(cloth);
  if (area >= MIN_DRAWN) return 0;
  console.log(
    `EMPTY ${bodyKey.padEnd(6)} ${label.padEnd(26)} draws ${area} px of cloth — a drawing that did not ` +
      `evaluate, or drew nothing, is never a pass`
  );
  return 1;
}

/** Fails for any outline a garment's drawing declares that this file could not evaluate. */
function checkDrawingsRead(bodyKey, body, wardrobe) {
  let failed = 0;
  for (const garment of wardrobe) {
    const assetId = garment.asset.front;
    if (CUT_MODULES[assetId]) continue;
    const source = readFileSync(join(ART_DIR, artFile(assetId)), "utf8");
    const table = artTable(assetId, body);
    const declared = [...source.matchAll(/(?:export\s+)?const\s+(\w+_PATH|CLOTH|TUCKED|J)\s*(?::[^=]+)?=/g)]
      .map((m) => m[1])
      /* a cast is a shadow, not cloth — see `artPaths` — and is never checked as cloth */
      .filter((name) => !name.endsWith("_CAST_PATH"));
    const unread = declared.filter((name) => !table.has(name));
    if (unread.length > 0) {
      failed++;
      console.log(
        `UNREAD ${bodyKey.padEnd(6)} ${garment.id.padEnd(26)} ${unread.join(", ")} did not evaluate — ` +
          `the checks would run against a drawing missing them`
      );
    }
  }
  return failed;
}

/* ------------------------------------------------------- a robe's cloth whole */

/** How finely a robe is read for holes: three samples a unit, so a sliver a third of a unit wide is seen. */
const HOLE_GRID = 3;

/**
 * Is a robe's cloth whole — no hole in it but the openings it is cut with?
 *
 * Its body and its sleeves are pieces of their own, laid over each other, and
 * where two only met, or a piece stopped short of the other, the page showed
 * through between them: a sliver down a wide sleeve's armhole, a gap under a
 * kimono's arm, invisible in a light cloth and white on black crepe. Its front
 * opening and its neckline reach the page; a hole does not.
 *
 * Read finer than the rest of this file: every sample its pieces leave
 * uncovered, flooded from the edge of the canvas — what the flood cannot
 * reach is a hole.
 */
function checkRobeWhole(bodyKey, label, paths) {
  const k = HOLE_GRID;
  const [w, h] = [W * k, H * k];
  const grid = new Float32Array(w * h);
  for (const d of paths) fillPolys(flatten(d).map((poly) => poly.map(([x, y]) => [x * k, y * k])), grid, w, h, 1);
  const seen = new Uint8Array(w * h);
  const stack = [];
  for (let x = 0; x < w; x++) stack.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y++) stack.push(y * w, y * w + w - 1);
  while (stack.length) {
    const i = stack.pop();
    if (seen[i] || grid[i] > 0) continue;
    seen[i] = 1;
    const x = i % w;
    if (x > 0) stack.push(i - 1);
    if (x < w - 1) stack.push(i + 1);
    if (i >= w) stack.push(i - w);
    if (i < w * (h - 1)) stack.push(i + w);
  }
  let holes = 0;
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < w * h; i++) {
    if (seen[i] || grid[i] > 0) continue;
    holes++;
    const [x, y] = [(i % w) / k, Math.floor(i / w) / k];
    box[0] = Math.min(box[0], x);
    box[1] = Math.min(box[1], y);
    box[2] = Math.max(box[2], x);
    box[3] = Math.max(box[3], y);
  }
  console.log(
    `${holes ? "HOLE" : "ok  "} ${bodyKey.padEnd(6)} ${label.padEnd(26)} ` +
      (holes
        ? `a hole in its cloth, ${(holes / (k * k)).toFixed(1)} square units at x ${box[0].toFixed(0)}–${box[2].toFixed(0)}, y ${box[1].toFixed(0)}–${box[3].toFixed(0)}: the page shows through it`
        : `its cloth whole: nothing open inside its outline but what reaches the page`)
  );
  return holes ? 1 : 0;
}

/* ------------------------------------------------- a robe's arm behind it */

/** How many rows above its cuff a robe's arm cover is held to: below them, its hem or its lip may curve. */
const CUFF_ROWS = 2;

/**
 * Does a robe keep her arm behind it, down to its cuff?
 *
 * The stage paints her forearm and hand back over the clothes — see
 * `checkArmsInFront` — except under what a garment says lies over the arm:
 * its arm cover. A robe's sleeve is its cover; a butterfly has no sleeve, so
 * its cover is the stretch of its body over each arm, from the shoulder down
 * to the lip its hand comes out under. Any of her arm under its cloth, above
 * the cuff, that its cover leaves out is painted over the cloth: her arm,
 * seen through the robe.
 */
function checkArmCovered(bodyKey, body, cover, label, cloth, covers, cuff) {
  const under = rasterize(covers);
  const overlay = new Float32Array(W * H);
  for (const zone of body.overlay) {
    const m = zoneMask(body, zone);
    for (let i = 0; i < overlay.length; i++) overlay[i] = Math.max(overlay[i], m[i]);
  }
  let shows = 0;
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  for (let y = 0; y < cuff - CUFF_ROWS; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (overlay[i] < 0.5 || cover[i] < 0.5 || cloth[i] < 0.5 || under[i] >= 0.5) continue;
      shows++;
      box[0] = Math.min(box[0], x);
      box[1] = Math.min(box[1], y);
      box[2] = Math.max(box[2], x);
      box[3] = Math.max(box[3], y);
    }
  }
  console.log(
    `${shows ? "HOLE" : "ok  "} ${bodyKey.padEnd(6)} ${label.padEnd(26)} ` +
      (shows
        ? `${shows} px of her arm under its cloth, above its cuff at y ${cuff}, left out of its arm cover at x ${box[0]}–${box[2]}, y ${box[1]}–${box[3]}: painted over it`
        : `her arm behind it down to its cuff at y ${cuff}: its arm cover holds all of it`)
  );
  return shows ? 1 : 0;
}

/* ------------------------------------------------------- a robe's fastening */

/** How far a closed front's topstitch may sit from its seam, in units: a placket's width, no more. */
const PLACKET = [3, 8];

/**
 * A robe closed on hidden snaps fastens under a plain seam down the centre
 * front — see `ClosedFront` in `garments/sleeves.ts`. The seam lies on its
 * cloth, from its neckline to its hem, ending on both; and the topstitch beside
 * it lies on the cloth too, a placket's width off the seam, on the front that
 * laps over — the left as seen. Every rule above measures the outline, which
 * a seam drawn off the cloth, or stopping short of the hem, would pass.
 */
function checkFastening(bodyKey, label, fastening) {
  const cloth = rasterize(fastening.pieces);
  const solid = (v) => v >= 0.5;
  const on = ([x, y]) => {
    for (let dy = -DETAIL_SLACK; dy <= DETAIL_SLACK; dy++) {
      for (let dx = -DETAIL_SLACK; dx <= DETAIL_SLACK; dx++) {
        const px = Math.round(x) + dx;
        const py = Math.round(y) + dy;
        if (px >= 0 && py >= 0 && px < W && py < H && solid(cloth[py * W + px])) return true;
      }
    }
    return false;
  };
  const { seam, stitch } = fastening;
  const [top, foot] = [seam[0], seam[seam.length - 1]];
  /* where the cloth begins and ends down the seam's own column: its neckline and its hem */
  const x = Math.round(top[0]);
  let first = null;
  let last = null;
  for (let y = 0; y < H; y++) {
    if (!solid(cloth[y * W + x])) continue;
    if (first === null) first = y;
    last = y + 1;
  }
  const bad = [];
  const seamOff = seam.filter((p) => !on(p)).length;
  const stitchOff = stitch.filter((p) => !on(p)).length;
  if (seamOff) bad.push(`${seamOff} points of its seam off the cloth`);
  if (stitchOff) bad.push(`${stitchOff} points of its stitch off the cloth`);
  if (first === null || Math.abs(top[1] - first) > DETAIL_SEAM_SLACK) bad.push(`its seam starts at y ${top[1].toFixed(1)}, its neckline is at y ${first}`);
  if (last === null || Math.abs(foot[1] - last) > DETAIL_SEAM_SLACK) bad.push(`its seam ends at y ${foot[1].toFixed(1)}, its hem is at y ${last}`);
  const apart = stitch.map(([sx, sy]) => {
    let best = Infinity;
    for (const [qx, qy] of seam) if (Math.abs(qy - sy) < 40) best = Math.min(best, qx - sx);
    return best;
  });
  if (apart.some((d) => d < PLACKET[0] || d > PLACKET[1])) {
    bad.push(`its stitch runs ${Math.min(...apart).toFixed(1)}–${Math.max(...apart).toFixed(1)} units left of its seam, not ${PLACKET[0]}–${PLACKET[1]}`);
  }
  console.log(
    `${bad.length ? "HOLE" : "ok  "} ${bodyKey.padEnd(6)} ${label.padEnd(26)} ` +
      `fastened under a seam on the cloth from its neckline at y ${top[1].toFixed(0)} to its hem at y ${foot[1].toFixed(0)}, ` +
      `its stitch ${Math.min(...apart).toFixed(1)}–${Math.max(...apart).toFixed(1)} units beside it`
  );
  for (const line of bad) console.log(`     ${bodyKey.padEnd(6)} fit       ${label} ${line}`);
  return bad.length;
}

/* ------------------------------------------------- the trousers' details */

/**
 * The details sewn into a pair of trousers — the fly, the slanted pockets and
 * the belt loops, drafted by `trouserDetails` in `garments/fit.ts` — lie on
 * the cloth, and move nothing about its outline. Every rule above measures
 * the outline, which the loops are drawn over and the lines are drawn on, so
 * a loop standing off the side seam, or a pocket's stitch run out past it,
 * would pass all of them while changing what the trousers look like. This
 * asks it directly:
 *
 * - every belt loop inside the cloth, to the pixel;
 * - every point of the fly's and the pockets' lines on it, within a unit;
 * - each pocket's opening meeting the side seam at its foot;
 * - and the fly's J stopping short of the crotch, as a fly does.
 */
const DETAIL_SLACK = 1;
/** How far a bodice detail may stand off its cloth, or its end off the waist's seam, in units. */
const DETAIL_SEAM_SLACK = 4;

/**
 * A bodice's details follow its waist: at every waist, on every cut, its
 * buttons sit on it, the lowest clear above the seam, and a wrap's tie is
 * knotted at the seam. Moved down to a dropped waist, or up under the bust, a
 * detail left behind at her own waist would float on the skirt or stop short.
 */
/**
 * A dress sewn above the bust, on every cut and with every sleeve: sewn
 * there where its cut and sleeve take it — see `yokeFits` — and checked at
 * that seam by every pass below that loops the waists; and sleeveless, its
 * skirt's top corners cut along the armhole, so no cloth of the skirt lies
 * outside it, over her bare arm. The same in one piece, from her shoulders,
 * on the shapes that hang from there — see `onePieceFits`. What the panel does with it — no buttons,
 * belt or tie on a belt there, under the bust under a jacket or a neck that
 * will not take it — is the panel's own code, `outfit.ts`, which this script
 * cannot load (it imports through the `@/` alias): its tests hold it.
 */
function checkYoke(bodyKey, wardrobe) {
  let failed = 0;
  for (const garment of wardrobe) {
    if (!garment.skirt?.yoke) continue;
    const mod = CUT_MODULES[garment.asset.front];
    const bad = [];
    let tried = 0;
    let sewn = 0;
    let corners = 0;
    for (const cut of cutsOf(garment.asset.front)) {
      for (const sleeve of sleeveChoicesOf(garment, bodyKey)) {
        tried++;
        const at = UNDERARM_WAISTS.filter((waist) => underarmFits(waist, cut, sleeve ?? undefined));
        if (!at.length) continue;
        sewn++;
        if (sleeve?.length !== "sleeveless" || !mod?.yokeArmhole) continue;
        for (const waist of at) {
        const what = `${cut} · ${sleeve.type} sleeveless · ${waist}`;
        const armhole = mod.yokeArmhole(cut, sleeve, waist);
        if (!armhole) {
          bad.push(`${what}: no armhole to cut the skirt's corners along`);
          continue;
        }
        for (const length of garment.skirt.lengths) {
          for (const shape of shapesAt(waist, garment.skirt.shapes)) {
            if (!shapeLengths(shape, garment.skirt.lengths).includes(length)) continue;
            corners++;
            const cloth = rasterize([mod.skirtFor(undefined, { shape, length, waist }, false, armhole).path]);
            const seam = armhole[armhole.length - 1][1];
            for (const [x, y] of armhole) {
              if (y < seam - 8 || y > seam) continue;
              for (const px of [Math.floor(x) - 1, Math.ceil(600 - x)]) {
                if (cloth[Math.round(y) * W + px] >= 0.5) bad.push(`${what} · ${shape} ${length}: skirt outside the armhole at ${px},${Math.round(y)}`);
              }
            }
          }
        }
        }
      }
    }
    if (bad.length) failed++;
    console.log(
      `${bad.length ? "HOLE" : "ok  "} ${bodyKey.padEnd(6)} ${`${garment.id} · above the bust`.padEnd(38)} ` +
        `${tried} cuts and sleeves: sewn above the bust, or in one piece, on ${sewn}; sleeveless, the skirt inside the armhole on ${corners} cuts, waists, shapes and lengths` +
        (bad.length ? ` — ${bad.slice(0, 6).join("; ")}${bad.length > 6 ? `; and ${bad.length - 6} more` : ""}` : "")
    );
  }
  return failed;
}

/**
 * A dress's pockets «جيوب جانبية», on every skirt it is cut with — each
 * shape, length and waist, above the bust and in one piece too: each lip, and
 * the gape behind it, on the skirt's cloth; the two mirrored against the
 * skirt's own sides, not only against each other; both below the waist seam
 * and well above the hem. See `pocketSlits`.
 */
function checkPockets(bodyKey, wardrobe) {
  let failed = 0;
  for (const garment of wardrobe) {
    if (!garment.pockets?.offered.includes("side")) continue;
    const mod = CUT_MODULES[garment.asset.front];
    const bad = [];
    let tried = 0;
    if (!mod?.pocketSlits) bad.push("no pockets drawn");
    else {
      const waists = [...(garment.skirt?.waists ?? ["natural"]), ...(garment.skirt?.yoke ? UNDERARM_WAISTS : [])];
      for (const waist of waists) {
        for (const shape of shapesAt(waist, garment.skirt.shapes)) {
          for (const length of shapeLengths(shape, garment.skirt.lengths)) {
            tried++;
            const what = `${shape} ${length} · ${waist}`;
            const sk = mod.skirtFor(undefined, { shape, length, waist });
            const { left, right, top, bottom } = mod.pocketSlits(sk, waist);
            const cloth = rasterize([sk.path]);
            const on = (x, y) => cloth[Math.round(y) * W + Math.round(x)] >= 0.5;
            const sides = mod.sidesAt(sk.path);
            for (let i = 0; i < left.length; i++) {
              const [[lx, ly], [rx, ry]] = [left[i], right[i]];
              /* the lip, and the gape 3 units out from it toward the side */
              if (!on(lx, ly) || !on(lx - 3, ly)) bad.push(`${what}: the left pocket off the cloth at ${Math.round(lx)},${Math.round(ly)}`);
              if (!on(rx, ry) || !on(rx + 3, ry)) bad.push(`${what}: the right pocket off the cloth at ${Math.round(rx)},${Math.round(ry)}`);
              const [l, r] = sides(ly);
              if (Math.abs(lx - l - (r - rx)) > 1.5) bad.push(`${what}: the pockets ${(lx - l).toFixed(1)} and ${(r - rx).toFixed(1)} in from the sides at row ${Math.round(ly)}`);
            }
            if (top < mod.seamAt(waist) + 20) bad.push(`${what}: its top at ${top}, on the waist seam`);
            if (bottom > HEM_AT[length] - 40) bad.push(`${what}: its bottom at ${bottom}, near the hem at ${HEM_AT[length]}`);
          }
        }
      }
    }
    if (bad.length) failed++;
    console.log(
      `${bad.length ? "HOLE" : "ok  "} ${bodyKey.padEnd(6)} ${`${garment.id} · pockets`.padEnd(38)} ` +
        `${tried} shapes, lengths and waists: each lip and its gape on the cloth, mirrored against the skirt's sides, below the seam, above the hem` +
        (bad.length ? ` — ${bad.slice(0, 6).join("; ")}${bad.length > 6 ? `; and ${bad.length - 6} more` : ""}` : "")
    );
  }
  return failed;
}

/**
 * A collar's split, on the garments it says — her mandarin's, on her dress:
 * see `Collar.splitOn`, and `splitCut` in dressCut. At every waist the high
 * cut is sewn at, with every sleeve it takes there, the bodice under the
 * collar is cut open down the centre front, and only there: what is cut away
 * mirrors about the centre; its point is `SPLIT_DEPTH` below the band's foot
 * and clear of the waist seam. The band opens with it — see `standOpenEdges`:
 * band and bodice together, what was cloth and is open now is the gap between
 * the band's ends, from its top down to their lower corners, and the V from
 * there to its point, and nothing else — all of it open, so no corner of the
 * bodice shows between them. On any other cut the collar is sewn to, nothing
 * is cut away — a keyhole has its own opening.
 */
function checkSplit(bodyKey, wardrobe) {
  let failed = 0;
  const body = bodies[bodyKey];
  for (const collar of collars.filter((c) => c.splitOn?.length)) {
    const band = rasterize(artPaths(collar.asset.front, body));
    /* the band opened down the V, as the collar draws it on a split — its own runs, laid round each end */
    const { line, run } = FIT_KIT;
    const openBand = rasterize(
      standOpenEdges(artTable(collar.asset.front, body).get("RISE")).map((e) => `${line(e.side, e.top)} ${run(e.end)} ${run(e.foot)} Z`)
    );
    let bandTop = 0;
    /* the band's ends, from its top corner down to its lower corner, where the V starts — left end */
    const [endTop, endLow] = standOpenEdges(artTable(collar.asset.front, body).get("RISE"))[0].end;
    for (const garment of wardrobe.filter((g) => collar.splitOn.includes(g.id))) {
      const mod = CUT_MODULES[garment.asset.front];
      const bad = [];
      let tried = 0;
      let widest = 0;
      if (!mod?.drawnBodice || mod.SPLIT_DEPTH === undefined) bad.push("no split drawn");
      else {
        const point = BAND_FOOT_Y + mod.SPLIT_DEPTH;
        const waists = [...(garment.skirt?.waists ?? ["natural"]), ...(garment.skirt?.yoke ? UNDERARM_WAISTS : [])];
        for (const waist of waists) {
          for (const sleeve of sleeveChoicesOf(garment, bodyKey)) {
            if (fromUnderarm(waist) && !underarmFits(waist, "high", sleeve)) continue;
            tried++;
            const what = `${sleeve ? `${sleeve.type} ${sleeve.length}` : "no sleeve"} · ${waist}`;
            const choice = { neckline: "high", opening: "high", sleeve: sleeve ?? undefined, skirt: { shape: "aline", length: "maxi", waist } };
            const shut = rasterize(mod.drawnBodice(choice).pieces);
            const open = rasterize(mod.drawnBodice({ ...choice, split: true }).pieces);
            const centre = mod.drawnBodice(choice).cut.neck.center;
            const cut = new Set();
            /* cut away: half a pixel's samples or more, cloth before and none after — its point is narrower than a pixel */
            for (let i = 0; i < W * H; i++) if (shut[i] - open[i] >= (SS * SS) / 2) cut.add(i);
            if (cut.size < 40) {
              bad.push(`${what}: not split (${cut.size} px cut away)`);
              continue;
            }
            const px = [...cut].map((i) => [i % W, Math.floor(i / W)]);
            const low = Math.max(...px.map(([, y]) => y)) + 1;
            if (Math.abs(low - point) > 1.5) bad.push(`${what}: its point at y ${low}, not ${point}`);
            if (low > mod.seamAt(waist) - 10) bad.push(`${what}: its point at y ${low}, on the seam at ${mod.seamAt(waist)}`);
            /* its mirror, a pixel either way for where the centre falls between them */
            const mirrored = ([x, y]) => {
              const m = Math.round(2 * centre - x - 1);
              return [m - 1, m, m + 1].some((u) => cut.has(y * W + u));
            };
            const lopsided = px.filter((p) => !mirrored(p)).length;
            if (lopsided > 2) bad.push(`${what}: ${lopsided} px cut away on one side only`);
            /* band and bodice together: what was cloth and is open now, and what is left in the V */
            const half = (SS * SS) / 2;
            /* the band's top by the centre, where its fold dips — beside the small V its shut ends leave between them */
            bandTop = H;
            for (const d of [-12, -10, -8, -6, 6, 8, 10, 12]) {
              for (let y = 0; y < H; y++) if (band[y * W + Math.floor(centre + d)] >= half) { bandTop = Math.min(bandTop, y); break; }
            }
            /* how far inside what should be open a pixel is: between the band's ends down to their lower corners, the V below */
            const endHalf = (y) => centre - (endTop[0] + ((endLow[0] - endTop[0]) * (y - endTop[1])) / (endLow[1] - endTop[1]));
            const inV = (x, y) => (y + 0.5 < endLow[1] ? endHalf(y + 0.5) : splitHalfAt(y + 0.5)) - Math.abs(x + 0.5 - centre);
            let astray = 0;
            let left = 0;
            let opened = H;
            for (let y = 0; y < Math.ceil(point) + 2; y++) {
              for (let x = Math.floor(centre - 40); x < Math.ceil(centre + 40); x++) {
                const i = y * W + x;
                const was = Math.max(shut[i], band[i]);
                const is = Math.max(open[i], openBand[i]);
                if (was - is >= half) {
                  if (inV(x, y) < -1.5) astray++;
                  opened = Math.min(opened, y);
                }
                if (y >= bandTop && y < point - 4 && inV(x, y) > 1.5 && is >= half) left++;
              }
            }
            if (astray) bad.push(`${what}: ${astray} px opened outside the band's ends and the V`);
            if (left) bad.push(`${what}: ${left} px of cloth left between the band's ends or in the V`);
            if (opened > bandTop + 2) bad.push(`${what}: the band shut down to y ${opened}, its top at ${bandTop}`);
            const row = px.filter(([, y]) => y === Math.round(BAND_FOOT_Y) + 1);
            if (row.length) widest = Math.max(widest, Math.max(...row.map(([x]) => x)) - Math.min(...row.map(([x]) => x)) + 1);
            /* on the other cuts the collar is sewn to, never */
            for (const other of cutsOf(garment.asset.front).filter((c) => c !== "high" && NECKLINE_OPENING[c] === collar.opening)) {
              const ch = { ...choice, neckline: other };
              if (mod.drawnBodice({ ...ch, split: true }).pieces.join(" ") !== mod.drawnBodice(ch).pieces.join(" ")) bad.push(`${what}: split on the ${other} cut`);
            }
          }
        }
      }
      if (bad.length) failed++;
      console.log(
        `${bad.length ? "HOLE" : "ok  "} ${bodyKey.padEnd(6)} ${`${garment.id} · ${collar.id} split`.padEnd(38)} ` +
          `${tried} sleeves and waists: open down the centre front to y ${BAND_FOOT_Y + (mod?.SPLIT_DEPTH ?? 0)}, mirrored, ${widest} px across at the band's foot, from the band's ends, open between them from its top at y ${bandTop}, clear of the seam; on no other cut` +
          (bad.length ? ` — ${bad.slice(0, 6).join("; ")}${bad.length > 6 ? `; and ${bad.length - 6} more` : ""}` : "")
      );
    }
  }
  return failed;
}

/**
 * The hem from «A لاين» to «كلوش»: a half circle «نص كلوش» is always fuller
 * than an A-line and never as full as a whole circle. On every garment cut
 * in two or more of them — her dress and her skirt — at every waist it is
 * sewn at and every length, of the shapes offered there (see
 * `shapeFitsWaist`, `ONE_PIECE_SHAPES`), the hem as drawn is wider in that
 * order, by more than `HEM_ORDER_STEP` pixels: measured on the raster, three rows
 * above the hem's side corners.
 *
 * And «كلوش» hangs as cloth: from where it leaves her to its hem its side is
 * straight, or hollow — never out past the straight line between the two by
 * more than `HANG_BOW` pixels, the raster's own steps. It was cut bowing out
 * from her waist and rounded out at the sides like a bell, 36 units at her
 * own waist at the floor.
 */
const HEM_ORDER = ["aline", "flared", "circle"];
const HEM_ORDER_STEP = 4;
const HANG_BOW = 1.5;
/**
 * A bishop's cuff buttons, on the dress: on every cut and waist it is offered
 * at, in both its lengths, one button for each band the bodice shows, on its
 * band — inside it by more than the button's own radius, half way down it —
 * on its outer side, and the two mirrored.
 */
function checkBandButtons(bodyKey, wardrobe) {
  const dress = wardrobe.find((g) => g.id === "female-dress");
  if (!dress) return 0;
  const mod = CUT_MODULES[dress.asset.front];
  const bad = [];
  let checked = 0;
  for (const cut of Object.keys(mod.BODICES))
    for (const waist of dress.skirt.waists)
      for (const length of ["three-quarter", "long"]) {
        let b;
        try {
          b = mod.bodiceFor(cut, { type: "bishop", length }, waist);
        } catch {
          continue;
        }
        if (!b.ends?.length) continue;
        checked++;
        const name = `${cut}, ${waist}, bishop ${length}`;
        const at = b.bandButtons ?? [];
        if (at.length !== b.ends.length) {
          bad.push(`${name}: ${at.length} cuff buttons on ${b.ends.length} bands`);
          continue;
        }
        at.forEach(([x, y], i) => {
          const ys = flatten(b.ends[i]).flat().map(([, v]) => v);
          const [top, foot] = [Math.min(...ys), Math.max(...ys)];
          const span = mod.across(b.ends[i], y);
          if (!span || x - 2.4 <= span[0] || x + 2.4 >= span[1]) bad.push(`${name}: the button at ${x.toFixed(1)},${y.toFixed(1)} off its band`);
          else if (Math.abs(y - (top + foot) / 2) > 1) bad.push(`${name}: the button at y ${y.toFixed(1)}, not half way down its band (${top.toFixed(1)}–${foot.toFixed(1)})`);
          else if (Math.abs(x - span[0]) > Math.abs(x - span[1]) === (x < 300)) bad.push(`${name}: the button at ${x.toFixed(1)} on its band's inner side`);
        });
        if (at.length === 2 && Math.abs(at[0][0] + at[1][0] - 600) > 0.01) bad.push(`${name}: its cuff buttons not mirrored`);
      }
  console.log(
    `${bad.length ? "HOLE" : "ok  "} ${bodyKey.padEnd(6)} ${"female-dress · cuff buttons".padEnd(28)} ` +
      `a bishop's cuff: ${checked} sleeves cut, one button on each band shown, half way down it, on its outer side, mirrored`
  );
  for (const line of bad.slice(0, 3)) console.log(`     ${bodyKey.padEnd(6)}   ${line}`);
  return bad.length;
}

function checkHemOrder(bodyKey, wardrobe) {
  let failed = 0;
  for (const garment of wardrobe.filter((g) => g.skirt && HEM_ORDER.filter((s) => g.skirt.shapes.includes(s)).length > 1)) {
    const mod = CUT_MODULES[garment.asset.front];
    const bad = [];
    let pairs = 0;
    let least = Infinity;
    let hung = 0;
    let bow = -Infinity;
    if (!mod?.skirtFor) bad.push("no skirt drawn");
    else {
      const waists = garment.skirt.waists ? [...garment.skirt.waists, ...(garment.skirt.yoke ? UNDERARM_WAISTS : [])] : [undefined];
      for (const waist of waists) {
        for (const length of garment.skirt.lengths) {
          const shapes = HEM_ORDER.filter(
            (shape) =>
              garment.skirt.shapes.includes(shape) &&
              shapeLengths(shape, garment.skirt.lengths).includes(length) &&
              shapeFitsWaist(shape, waist) &&
              (waist !== "none" || ONE_PIECE_SHAPES.includes(shape))
          );
          const y = HEM_AT[length] - 3;
          /* the outermost covered pixel on the left of a row, as a fraction: its own coverage counted */
          const leftOf = (buf, row) => {
            for (let x = 0; x < W / 2; x++) {
              const v = buf[row * W + x] / (SS * SS);
              if (v > 0) return x + 1 - v;
            }
            return null;
          };
          const widths = shapes.map((shape) => {
            const cut = mod.skirtFor(undefined, { shape, length, ...(waist ? { waist } : {}) });
            const buf = rasterize([cut.path]);
            let [l, r] = [W, -1];
            for (let x = 0; x < W; x++) {
              if (buf[y * W + x] >= (SS * SS) / 2) {
                l = Math.min(l, x);
                r = Math.max(r, x);
              }
            }
            /* «كلوش»: straight from where it leaves her to its hem, never bowing out past that line */
            if (fallReach(shape) && cut.leaves !== undefined) {
              hung++;
              const from = Math.ceil(cut.leaves);
              const [x0, x1] = [leftOf(buf, from), leftOf(buf, y)];
              let worst = -Infinity;
              for (let row = from + 1; row < y; row++) {
                const x = leftOf(buf, row);
                if (x === null || x0 === null || x1 === null) continue;
                worst = Math.max(worst, x0 + ((x1 - x0) * (row - from)) / (y - from) - x);
              }
              bow = Math.max(bow, worst);
              if (worst > HANG_BOW) bad.push(`${waist ?? "its own waist"} ${length}: «كلوش» bows ${worst.toFixed(1)} px out past its line`);
            }
            return r - l + 1;
          });
          for (let i = 0; i + 1 < widths.length; i++, pairs++) {
            least = Math.min(least, widths[i + 1] - widths[i]);
            if (widths[i + 1] - widths[i] <= HEM_ORDER_STEP) bad.push(`${waist ?? "its own waist"} ${length}: ${shapes[i]} ${widths[i]} px, ${shapes[i + 1]} ${widths[i + 1]} px`);
          }
        }
      }
    }
    if (bad.length) failed++;
    console.log(
      `${bad.length ? "HOLE" : "ok  "} ${bodyKey.padEnd(6)} ${`${garment.id} · hems`.padEnd(38)} ` +
        `${pairs} pairs of shapes, waists and lengths: «A لاين» < «نص كلوش» < «كلوش» at the hem, by ${least === Infinity ? "-" : least} px at least; ` +
        `«كلوش» straight to its hem at ${hung} waists and lengths, bowing out ${bow === -Infinity ? "-" : bow.toFixed(1)} px at most` +
        (bad.length ? ` — ${bad.slice(0, 6).join("; ")}${bad.length > 6 ? `; and ${bad.length - 6} more` : ""}` : "")
    );
  }
  return failed;
}

function checkBodiceDetails(bodyKey, wardrobe) {
  let failed = 0;
  for (const garment of wardrobe) {
    const mod = CUT_MODULES[garment.asset.front];
    if (!mod?.details || !garment.skirt?.waists) continue;
    /* and above the bust, or in one piece, on the cuts it is sewn on — see `yokeFits` */
    for (const waist of [...garment.skirt.waists, ...(garment.skirt.yoke ? UNDERARM_WAISTS : [])]) {
      let buttons = 0;
      let tie = "";
      const bad = [];
      for (const cutId of cutsOf(garment.asset.front).filter((c) => !fromUnderarm(waist) || cutsAtWaist(waist).includes(c))) {
        const d = mod.details(cutId, waist);
        const cloth = rasterize(d.pieces);
        const on = ([x, y]) => {
          for (let dy = -DETAIL_SLACK; dy <= DETAIL_SLACK; dy++) {
            for (let dx = -DETAIL_SLACK; dx <= DETAIL_SLACK; dx++) {
              const px = Math.round(x) + dx;
              const py = Math.round(y) + dy;
              if (px >= 0 && py >= 0 && px < W && py < H && cloth[py * W + px] >= 0.5) return true;
            }
          }
          return false;
        };
        if (d.buttons) {
          buttons += d.buttons.at.length;
          const off = d.buttons.at.filter((p) => !on(p)).length;
          const low = Math.max(...d.buttons.at.map(([, y]) => y)) + d.buttons.r;
          if (off > 0) bad.push(`${cutId}: ${off} buttons off the cloth`);
          if (low > d.seamY) bad.push(`${cutId}: its lowest button reaches y ${low.toFixed(1)}, below the seam at ${d.seamY}`);
        }
        if (d.tie) {
          tie = `, the ${cutId}'s tie at y ${d.tie[1].toFixed(1)}`;
          if (Math.abs(d.tie[1] - d.seamY) > 1) bad.push(`${cutId}: its tie is at y ${d.tie[1].toFixed(1)}, the seam at ${d.seamY}`);
          if (!on([d.tie[0], d.tie[1] - DETAIL_SLACK])) bad.push(`${cutId}: its tie is off the cloth`);
        }
      }
      failed += bad.length;
      console.log(
        `${bad.length ? "HOLE" : "ok  "} ${bodyKey.padEnd(6)} ${`${garment.id} · ${waist} waist`.padEnd(28)} ` +
          `details: ${buttons} buttons on the cloth above its seam at y ${mod.details(cutsOf(garment.asset.front)[0], waist).seamY}${tie}`
      );
      for (const line of bad) console.log(`     ${bodyKey.padEnd(6)} ${line}`);
    }
  }
  return failed;
}

/**
 * How far below the 7 cm a button spacing may fall on the shortest bodice —
 * an off-shoulder's, whose band leaves room for two buttons 6.7 cm apart —
 * and how many pixels of a placket may fall outside the dress: none but the
 * odd one its anti-aliased edge rounds to.
 */
const PITCH_FLOOR_CM = 6.6;
const PLACKET_SPILL = 2;
/**
 * Buttoned to the hem, how far above it the last button sits, in cm: clear of
 * it — `BUTTON_HEM_CLEAR` of a spacing at least, which on the closest-spaced
 * bodice is 4 cm — and no more than one and that share of a spacing beyond.
 * Fixed numbers, so that a change to that share is caught here rather than
 * agreed with.
 */
const HEM_CLEAR_CM = [3.9, 13];

/**
 * Two rows of buttons, double-breasted, as photo 1's — in centimetres, not
 * read from the numbers that place them: the two rows 9–11 cm apart, each the
 * same distance from the centre front; spaced 7–11.5 cm down the bodice; the
 * last 4–6 cm above the waist seam.
 */
const DOUBLE_APART_CM = [9, 11];
const DOUBLE_PITCH_CM = [7, 11.5];
const DOUBLE_LAST_CM = [4, 6];
/** How far inside a pleated skirt's flat panel its placket keeps: a pleat's fold is 1.8 units across at most — see `pleatFolds`. */
const PANEL_FOLD = 1.8;
/** How deep each sash is, in cm: a sash 5 to 7, a ribbon 2.5 to 3.5. */
const SASH_DEPTH_CM = { sash: [5, 7], ribbon: [2.5, 3.5] };
/** How far the belt bow's loops reach from the knot, in cm: 10 to 11.5 at the front, 6.5 to 7.5 at her side. */
const BOW_REACH_CM = { front: [10, 11.5], side: [6.5, 7.5] };

/**
 * A dress buttoned down its front and belted — see `garments/closures.ts`.
 *
 * - **Plackets.** On every cut that can be buttoned, at every waist, its
 *   placket lies on the bodice — never in the opening — and on through every
 *   skirt shape and length to the hem, never past it: the dress cut with
 *   them paints no more than the dress cut without. A pleated skirt's hem is
 *   level across the flat panel the placket lies on; a mermaid is buttoned
 *   to the waist only, whatever is asked.
 * - **Buttons.** Every button whole on the cloth and down the centre front;
 *   evenly spaced, 7 to 8 cm apart (`PITCH_FLOOR_CM` on the shortest
 *   bodice); buttoned to the waist, the last just above the seam; to the
 *   hem, carried on at the same spacing, the last clear of the hem by its
 *   share of a spacing and no more than a spacing beyond it. And none half
 *   under the belt: each is either all under it or all clear of it.
 * - **Belt.** At every waist, shape and length, 3 to 4 cm deep, centred on
 *   the seam where it shows, reaching a little past the dress at its sides
 *   on every row and never far past them, its buckle at the centre front.
 * - **Sash.** A sash 5 to 7 cm deep and a ribbon 2.5 to 3.5, each tied in
 *   the belt bow at the front or at her side, over every skirt: the band
 *   centred where the belt is and ending where it ends; the bow's loops
 *   reaching 10 to 11.5 cm at the front and 6.5 to 7.5 at the side, its
 *   tails 30 to 40 cm along them and not alike. `check-edges.mjs` holds the
 *   bow's shape, and holds it to the dress. The wrap wears the sash at its side, whatever belt is asked for.
 */
function checkClosures(bodyKey, wardrobe) {
  let failed = 0;
  for (const garment of wardrobe) {
    const mod = CUT_MODULES[garment.asset.front];
    if (!mod?.frontButtons || !garment.buttons || !garment.skirt?.waists) continue;
    const bad = [];
    let buttons = 0;
    let lo = Infinity;
    let hi = 0;
    let plackets = 0;
    let panels = 0;
    const cuts = BUTTONED_CUTS.filter((c) => cutsOf(garment.asset.front).includes(c));
    /* a cut that closes with a button of its own — a keyhole's, and its loop — takes no placket: two closures */
    for (const cut of cuts) {
      const own = mod.bodiceFor(cut).cut.buttons;
      if (own && mod.bodiceFor(cut, undefined, "natural", "waist").placket) {
        bad.push(`${cut}: it closes with its own button, and is offered a placket too`);
      }
    }
    const bounds = (path, y) => mod.across(path, y);
    let doubles = 0;
    let sashes = 0;
    /* a wrap wears its sash, at its side, whatever belt is asked for — and no other cut is sashed unasked */
    for (const cut of cutsOf(garment.asset.front)) {
      const sashed = SASHED_CUTS.includes(cut);
      if (Boolean(mod.sashOf({ neckline: cut })) !== sashed) bad.push(`${cut}: ${sashed ? "does not wear its sash" : "wears a sash unasked"}`);
      if (sashed && (mod.beltWorn({ neckline: cut, belt: "brown" }) !== "sash" || mod.bowPlaceOf({ neckline: cut, bowAt: "front" }) !== "side")) bad.push(`${cut}: wears a belt other than its sash at its side`);
      if (!sashed && (mod.sashOf({ neckline: cut, belt: "ribbon" }) !== "ribbon" || mod.bowPlaceOf({ neckline: cut, belt: "ribbon", bowAt: "side" }) !== "side")) bad.push(`${cut}: does not take the sash it is given`);
    }
    const doubleCuts = DOUBLE_CUTS.filter((c) => cutsOf(garment.asset.front).includes(c));
    /* two rows are offered only where one row is, to the waist, and never on a cut closed by its own placket */
    for (const c of doubleCuts) if (!cuts.includes(c)) bad.push(`${c}: offered two rows of buttons and not one`);
    for (const waist of garment.skirt.waists) {
      const seam = mod.seamAt(waist);
      /*
        Two rows: on the bodice itself — no placket, every button whole on the
        cloth — level with each other across the centre front, evenly spaced,
        the last above the seam and clear of a belt; and the same over every
        skirt, since they stop at the waist.
      */
      for (const cut of doubleCuts) {
        const skirt = { ...mod.DEFAULT_SKIRT, waist };
        const name = `${cut} · ${waist}, two rows`;
        const choice = { neckline: cut, skirt, buttons: "waist", buttonRows: "two" };
        const cloth = mod.cloth(choice, true);
        const bare = mod.cloth({ neckline: cut, skirt }, true);
        if (cloth.length !== bare.length || cloth.some((d, i) => d !== bare[i])) bad.push(`${name}: a placket is sewn on with two rows`);
        const sewn = rasterize(cloth);
        const run = mod.frontButtons(choice);
        const group = run.groups[run.groups.length - 1];
        doubles++;
        const xs = [...new Set(group.at.map(([x]) => x.toFixed(3)))].map(Number).sort((a, b) => a - b);
        if (xs.length !== 2) {
          bad.push(`${name}: its buttons are in ${xs.length} rows`);
          continue;
        }
        if (Math.abs((xs[0] + xs[1]) / 2 - mod.FRONT_X) > 0.01) bad.push(`${name}: its rows are not either side of the centre front`);
        if (cm(xs[1] - xs[0]) < DOUBLE_APART_CM[0] || cm(xs[1] - xs[0]) > DOUBLE_APART_CM[1]) bad.push(`${name}: its rows are ${cm(xs[1] - xs[0]).toFixed(1)} cm apart`);
        const [left, right] = xs.map((x) => group.at.filter(([bx]) => Math.abs(bx - x) < 1e-6).map(([, y]) => y).sort((a, b) => a - b));
        if (left.length !== right.length || left.some((y, i) => Math.abs(y - right[i]) > 1e-6)) bad.push(`${name}: its two rows are not level`);
        const gaps = left.slice(1).map((y, i) => y - left[i]);
        if (gaps.length && Math.max(...gaps) - Math.min(...gaps) > 0.01) bad.push(`${name}: its buttons are not evenly spaced`);
        if (gaps.length && (cm(gaps[0]) < DOUBLE_PITCH_CM[0] || cm(gaps[0]) > DOUBLE_PITCH_CM[1])) bad.push(`${name}: its buttons are ${cm(gaps[0]).toFixed(2)} cm apart down it`);
        const last = cm(seam - left[left.length - 1]);
        if (last < DOUBLE_LAST_CM[0] || last > DOUBLE_LAST_CM[1]) bad.push(`${name}: its last buttons are ${last.toFixed(1)} cm above the seam`);
        const belt = mod.beltFor(skirt);
        for (const [x, y] of group.at) {
          const rim = [[0, 0], ...Array.from({ length: 8 }, (_, k) => [Math.cos((k * Math.PI) / 4), Math.sin((k * Math.PI) / 4)])];
          const off = rim.filter(([dx, dy]) => sewn[Math.round(y + dy * (group.r - 0.5)) * W + Math.round(x + dx * (group.r - 0.5))] < 0.5);
          if (off.length) bad.push(`${name}: the button at ${x.toFixed(1)},${y.toFixed(1)} hangs off the cloth`);
          if (y + group.r > belt.top - 1) bad.push(`${name}: the button at y ${y.toFixed(1)} is under the belt`);
        }
        /* to the waist whatever the skirt: the same buttons over each shape */
        for (const shape of garment.skirt.shapes) {
          const other = mod.frontButtons({ ...choice, skirt: { ...skirt, shape, length: shapeLengths(shape, garment.skirt.lengths)[0] } });
          if (JSON.stringify(other.groups) !== JSON.stringify(run.groups)) bad.push(`${name}: buttoned otherwise over a ${shape} skirt`);
        }
      }
      for (const shape of garment.skirt.shapes) {
        for (const length of shapeLengths(shape, garment.skirt.lengths)) {
          const skirt = { shape, length, waist };
          const name = `${shape} ${length} · ${waist}`;
          const belt = mod.beltFor(skirt);
          for (const cut of cuts) {
            /* a mermaid buttons to the waist only: asked for the hem, nothing is sewn down its skirt */
            if (fallOf(shape).from !== undefined) {
              const hemmed = mod.cloth({ neckline: cut, skirt, buttons: "hem" }, true);
              const waisted = mod.cloth({ neckline: cut, skirt, buttons: "waist" }, true);
              const asked = mod.frontButtons({ neckline: cut, skirt, buttons: "hem" });
              const given = mod.frontButtons({ neckline: cut, skirt, buttons: "waist" });
              if (hemmed.length !== waisted.length || hemmed.some((d, i) => d !== waisted[i])) bad.push(`${cut}, ${name}: a placket runs down its skirt`);
              if (JSON.stringify(asked.groups) !== JSON.stringify(given.groups)) bad.push(`${cut}, ${name}: buttoned below its waist`);
              buttons += given.groups[given.groups.length - 1].at.length;
              continue;
            }
            /* the dress as cut for it — a pleated skirt with its flat panel — without the plackets, against the dress with them */
            /* both as drawn with no collar on it, bare — see `CutSpec.bare` — so only the plackets differ */
            const plain = rasterize([...mod.bodiceFor(cut, undefined, waist, "none", false, false, true).pieces, mod.skirtFor(undefined, skirt, true).path]);
            const sewn = rasterize(mod.cloth({ neckline: cut, skirt, buttons: "hem" }, true));
            let spill = 0;
            for (let i = 0; i < plain.length; i++) if (sewn[i] >= 0.5 && plain[i] < 0.5) spill++;
            plackets++;
            if (spill > PLACKET_SPILL) bad.push(`${cut}, ${name}: its placket paints ${spill} px off the dress`);
            const run = mod.frontButtons({ neckline: cut, skirt, buttons: "hem" });
            const group = run.groups[run.groups.length - 1];
            const ys = group.at.map(([, y]) => y);
            buttons += ys.length;
            const gaps = ys.slice(1).map((y, i) => y - ys[i]);
            if (gaps.length && Math.max(...gaps) - Math.min(...gaps) > 0.01) bad.push(`${cut}, ${name}: its buttons are not evenly spaced`);
            const pitch = cm(run.pitch);
            lo = Math.min(lo, pitch);
            hi = Math.max(hi, pitch);
            if (pitch < PITCH_FLOOR_CM || pitch > 8.001) bad.push(`${cut}, ${name}: its buttons are ${pitch.toFixed(2)} cm apart`);
            /* whole on the cloth: the centre and eight points round the rim */
            for (const [x, y] of group.at) {
              if (Math.abs(x - mod.FRONT_X) > 0.01) bad.push(`${cut}, ${name}: a button off the centre front at x ${x}`);
              const rim = [[0, 0], ...Array.from({ length: 8 }, (_, k) => [Math.cos((k * Math.PI) / 4), Math.sin((k * Math.PI) / 4)])];
              const off = rim.filter(([dx, dy]) => {
                const px = Math.round(x + dx * (group.r - 0.5));
                const py = Math.round(y + dy * (group.r - 0.5));
                return sewn[py * W + px] < 0.5;
              });
              if (off.length) bad.push(`${cut}, ${name}: the button at y ${y.toFixed(1)} hangs off the cloth`);
              /* all under the belt or all clear of it */
              const [top, bottom] = [y - group.r, y + group.r];
              const under = top >= belt.top - 0.01 && bottom <= belt.bottom + 0.01;
              const clear = bottom <= belt.top - 1 || top >= belt.bottom + 1;
              if (!under && !clear) bad.push(`${cut}, ${name}: the button at y ${y.toFixed(1)} is half under the belt`);
            }
            const toWaist = mod.frontButtons({ neckline: cut, skirt, buttons: "waist" });
            const waistYs = toWaist.groups[toWaist.groups.length - 1].at.map(([, y]) => y);
            const last = waistYs[waistYs.length - 1];
            if (Math.abs(last - (seam - BUTTON_LAST)) > 0.01) bad.push(`${cut}, ${name}: buttoned to the waist, its last button is at y ${last.toFixed(1)}`);
            if (waistYs.some((y, i) => Math.abs(y - ys[i]) > 1e-9)) bad.push(`${cut}, ${name}: buttoned to the hem, its bodice is buttoned otherwise`);
            const hem = mod.skirtPlacketFor(undefined, skirt).hem;
            const gap = hem - ys[ys.length - 1];
            if (cm(gap) < HEM_CLEAR_CM[0] || cm(gap) > HEM_CLEAR_CM[1]) {
              bad.push(`${cut}, ${name}: its last button is ${cm(gap).toFixed(1)} cm above the hem`);
            }
          }
          /* a pleated skirt buttoned to the hem: its hem level across the flat panel under the placket, no pleat stepping in it */
          if (fallOf(shape).pleats) {
            const level = mod.skirtFor(undefined, skirt, true).hem.filter(([x]) => x > mod.PANEL[0] + 0.01 && x < mod.PANEL[1] - 0.01).map(([, y]) => y);
            panels++;
            if (!level.length || Math.max(...level) - Math.min(...level) > 0.5) bad.push(`${name}: its hem steps under the placket`);
            const sp = mod.across(mod.skirtPlacketFor(undefined, skirt).path, (mod.skirtFor(undefined, skirt, true).waistY + 600) / 2);
            const [pl, pr] = mod.PANEL;
            if (cm(pr - pl) < 3 || cm(pr - pl) > 4) bad.push(`${name}: its flat panel is ${cm(pr - pl).toFixed(1)} cm across`);
            if (!sp || sp[0] - pl < PANEL_FOLD || pr - sp[1] < PANEL_FOLD) bad.push(`${name}: its placket reaches within a pleat's fold of the panel's edge`);
          }
          /* the belt: its depth, its row, its reach past the dress, its buckle */
          if (Math.abs(cm(belt.bottom - belt.top) - cm(BELT_WIDTH)) > 0.01 || cm(BELT_WIDTH) < 3 || cm(BELT_WIDTH) > 4) {
            bad.push(`${name}: the belt is ${cm(belt.bottom - belt.top).toFixed(1)} cm deep`);
          }
          if (Math.abs(belt.mid - (seam - BELT_ABOVE_SEAM)) > 0.01) bad.push(`${name}: the belt is centred at y ${belt.mid}, not on the seam`);
          const sk = mod.skirtFor(undefined, skirt);
          if (!(belt.top < sk.waistY && belt.bottom > sk.waistY + 3)) bad.push(`${name}: the belt does not cover the seam at y ${sk.waistY}`);
          const body = mod.bodiceFor("round", undefined, waist).pieces[0];
          for (const [x, y] of belt.left) {
            const dress = Math.min(y <= seam ? (bounds(body, y)?.[0] ?? Infinity) : Infinity, y >= sk.waistY ? (bounds(sk.path, y)?.[0] ?? Infinity) : Infinity);
            const proud = dress - x;
            if (proud < 0.2 || proud > 3) bad.push(`${name}: at y ${y} the belt is ${proud.toFixed(1)} units outside the dress`);
          }
          if (Math.abs(belt.buckle.x - mod.FRONT_X) > 0.01 || Math.abs(belt.buckle.y - belt.mid) > 0.01) bad.push(`${name}: the buckle is off the centre front`);
          /* the sashes: each tied in the belt bow, at the front and at her side */
          for (const kind of (garment.belts?.offered ?? []).filter((b) => isSash(b))) {
            for (const place of ["front", "side"]) {
              const sash = mod.sashOn(skirt, kind, place);
              const tag = `${kind} at the ${place}, ${name}`;
              sashes++;
              const w = SASHES[kind].width;
              const [dlo, dhi] = SASH_DEPTH_CM[kind];
              if (cm(w) < dlo || cm(w) > dhi || Math.abs(sash.bottom - sash.top - w) > 0.01) bad.push(`${tag}: the band is ${cm(sash.bottom - sash.top).toFixed(1)} cm deep`);
              if (Math.abs(sash.mid - belt.mid) > 0.01) bad.push(`${tag}: the band is centred at y ${sash.mid}, the belt at ${belt.mid}`);
              if (!(sash.top < sk.waistY && sash.bottom > sk.waistY + 3)) bad.push(`${tag}: the band does not cover the seam at y ${sk.waistY}`);
              for (const [x, y] of sash.left) {
                const dress = Math.min(y <= seam ? (bounds(body, y)?.[0] ?? Infinity) : Infinity, y >= sk.waistY ? (bounds(sk.path, y)?.[0] ?? Infinity) : Infinity);
                const proud = dress - x;
                if (proud < 0.2 || proud > 3) bad.push(`${tag}: at y ${y} the band is ${proud.toFixed(1)} units outside the dress`);
              }
              const [kx, ky] = sash.knot;
              if (Math.abs(ky - sash.mid) > 0.01) bad.push(`${tag}: the knot is off the band's middle row`);
              if (place === "front" && Math.abs(kx - mod.FRONT_X) > 0.01) bad.push(`${tag}: the knot is off the centre front`);
              const end = 600 - sash.left.reduce((a, b) => (Math.abs(b[1] - sash.mid) < Math.abs(a[1] - sash.mid) ? b : a))[0];
              if (place === "side" && (end - kx < 8 || kx - mod.FRONT_X < 20)) bad.push(`${tag}: the knot is ${(end - kx).toFixed(1)} units in from the band's end, ${(kx - mod.FRONT_X).toFixed(1)} from the front`);
              const reach = cm(sash.bow.reach);
              const [rlo, rhi] = BOW_REACH_CM[place];
              if (reach < rlo || reach > rhi || sash.bow.reach !== BOW_REACH[place]) bad.push(`${tag}: its loops reach ${reach.toFixed(1)} cm`);
              /* its tails: 30 to 40 cm along them, the one in front the longer by 2 to 6 */
              const lengths = sash.bow.tailLines.map((l) => cm(l.slice(1).reduce((a, p, i) => a + Math.hypot(p[0] - l[i][0], p[1] - l[i][1]), 0)));
              for (const len of lengths) if (len < 30 || len > 40) bad.push(`${tag}: a tail is ${len.toFixed(1)} cm long`);
              if (lengths[1] - lengths[0] < 2 || lengths[1] - lengths[0] > 6) bad.push(`${tag}: its front tail is ${(lengths[1] - lengths[0]).toFixed(1)} cm longer than the other`);
            }
          }
        }
      }
    }
    failed += bad.length;
    console.log(
      `${bad.length ? "HOLE" : "ok  "} ${bodyKey.padEnd(6)} ${`${garment.id} · front`.padEnd(28)} ` +
        `buttons and belt: ${plackets} plackets on the cloth, ${panels} pleated panels level, ${buttons} buttons ${lo.toFixed(1)}–${hi.toFixed(1)} cm apart, ${doubles} double-breasted fronts, ` +
        `the belt ${cm(BELT_WIDTH).toFixed(1)} cm on the seam at every waist, ${sashes} sashes tied in the belt bow`
    );
    for (const line of bad.slice(0, 12)) console.log(`     ${bodyKey.padEnd(6)} ${line}`);
    if (bad.length > 12) console.log(`     ${bodyKey.padEnd(6)} … and ${bad.length - 12} more`);
  }
  return failed;
}

/* ------------------------------------------------------------ belt on top */

/** The rows a belt is checked in, from its seam: above the widest band's top, below the longest tail's end. */
const BELT_ROWS = { above: 60, below: 260 };
/** How near half a button's share under the belt may be for drawing it or not to be either right: the rows are sampled a unit a pixel. */
const HIDE_SLACK = 0.15;
/** Of the four samples a pixel takes, how many make it a part's: half. */
const OWNS = 2;
/** The sailor collar's drawing, which is cut to the bodice at its waist — see `sailorCollarFront`. */
const SAILOR_ART = "female-sailor-collar-front";

/** Fill paths into rows `y0` to `y0 + h` of the canvas, across its whole width. */
function rasterizeRows(paths, y0, h) {
  const buf = new Float32Array(W * h);
  for (const d of paths) fillPolys(flatten(d).map((poly) => poly.map(([x, y]) => [x, y - y0])), buf, W, h, SS);
  return buf;
}

/** The indices of a buffer's pixels a part owns. */
const ownedOf = (buf) => {
  const out = [];
  for (let i = 0; i < buf.length; i++) if (buf[i] >= OWNS) out.push(i);
  return out;
};

/**
 * The belt is worn over the dress — over whatever of it reaches the waist —
 * and only what is worn on top lies over the belt. Every cut, at every
 * waist, over every skirt, in every belt it takes — fabric, leather, sash
 * and ribbon, a sash's bow at the front and at her side — with no bow and,
 * on a fabric belt, with each bow tied on it:
 *
 * - **Collars.** Every collar the cut takes, with every sleeve it is checked
 *   with: wherever it meets the belt or its bow the belt is drawn above it —
 *   no pixel of it, nor of the stripes sewn on it, shows there — and it ends
 *   under the belt, nothing of it coming out below.
 * - **The bodice's other parts.** Its buttons, to the waist and to the hem,
 *   in one row or two; its placket; a wrap's edge: all under the belt.
 * - **On top.** The buckle and every bow tied on a belt are drawn over it;
 *   a tie knotted at the neck that reaches the belt hangs over it.
 *
 * "Above" is the stage's own order, `GARMENT_LAYERS`, read from the module
 * the stage draws by: each part is filled in where the stage draws it, and
 * what shows of a part is whatever no part drawn after it covers. With no
 * belt there is nothing to check: the collar is drawn as it always was.
 */
function checkBeltOnTop(bodyKey, body, wardrobe) {
  let failed = 0;
  const ORDER = Object.fromEntries(GARMENT_LAYERS.map((layer, i) => [layer, i]));
  for (const garment of wardrobe) {
    const mod = CUT_MODULES[garment.asset.front];
    if (!mod?.sashOn || !garment.belts || !garment.skirt?.waists) continue;
    /* what fails, by the part it is about — the order first, then the collars — so a report is read in that order */
    const bad = { order: [], collar: [], buttons: [], hidden: [], placket: [], edge: [], rows: [], half: [] };
    /* the order itself: the belt after the dress's own parts, its buckle and its ties after it */
    for (const under of ["cloth", "buttons", "collar"]) if (!(ORDER.belt > ORDER[under])) bad.order.push(`the belt is drawn before the ${under}, so under it`);
    for (const over of ["buckle", "tie"]) if (!(ORDER[over] > ORDER.belt)) bad.order.push(`the ${over} is drawn before the belt, so under it`);

    const cuts = cutsOf(garment.asset.front);
    const sews = (collar, opening) => opening !== null && opening !== undefined && (collar.cuts ?? [collar.opening]).includes(opening);
    const collarsOn = (cut) => collarsForGarment(garment).filter((c) => (c.necklines ? c.necklines.includes(cut) : sews(c, NECKLINE_OPENING[cut])));
    /* a collar cut to the bodice — the sailor's — with every sleeve the cut takes, and none, as `checkCollars` checks it; any other with the dress's own */
    const sleevesFor = (collar, cut) => {
      if (!collar.necklines || NECKLINE_SLEEVES[cut] !== "both") return [null];
      const types = garment.sleeves.types.filter((t) => SLEEVE_KINDS[t].bodies.includes(bodyKey) && SLEEVE_KINDS[t].construction !== "band");
      return [null, { type: "set-in", length: "sleeveless" }, ...types.map((type) => ({ type, length: SLEEVE_KINDS[type].lengths[0] }))];
    };
    /* each collar as the stage draws it: the sailor cut to the bodice at its waist off the V, any other as `artPaths` reads it */
    const collarPaths = (collar, cut, waist, sleeve) =>
      collar.asset.front === SAILOR_ART && cut !== "v" ? COLLAR_CUTS.sailorOn(cut, waist, sleeve ?? undefined).map((p) => p.path) : artPaths(collar.asset.front, body, { cut, sleeve });
    const ysOf = (paths) => paths.flatMap((d) => flatten(d).flat().map(([, y]) => y));
    const tieStyles = (garment.ties?.offered ?? []).filter((t) => t !== "none");

    let checked = 0;
    let collarsDrawn = 0;
    const meets = { collar: 0, buttons: 0, hidden: 0, placket: 0, edge: 0, bow: 0, buckle: 0, neckTie: 0, half: 0 };
    const reaching = new Set();
    const tiesReaching = new Set();
    for (const waist of garment.skirt.waists) {
      const seam = mod.seamAt(waist);
      const y0 = Math.floor(seam - BELT_ROWS.above);
      const h = BELT_ROWS.above + BELT_ROWS.below;
      const inRows = (paths) => rasterizeRows(paths, y0, h);
      /* a pixel's index in the rows checked, from the canvas's */
      const at = (x, y) => (y >= y0 && y < y0 + h && x >= 0 && x < W ? (y - y0) * W + x : -1);
      /* every collar on every cut, as drawn at this waist: only what reaches these rows is filled in */
      const collarsAt = new Map(
        cuts.map((cut) => [
          cut,
          collarsOn(cut).flatMap((collar) =>
            sleevesFor(collar, cut).map((sleeve) => {
              const paths = collarPaths(collar, cut, waist, sleeve);
              collarsDrawn++;
              return { collar, sleeve, pixels: Math.max(...ysOf(paths)) < y0 ? [] : ownedOf(inRows(paths)) };
            })
          ),
        ])
      );
      /*
        every tie knotted at a cut's neck, in each style it takes there — with
        no collar, or over one — and a tie a collar draws, knotted under it —
        a shirt collar's necktie and bow tie, her bow under a Peter Pan — as
        the collar fits it: at this waist, a necktie to its seam
      */
      const neckTies = new Map(
        cuts.map((cut) => {
          const point = mod.dressPoints({ neckline: cut, skirt: { ...mod.DEFAULT_SKIRT, waist } }).find((p) => p.kind === "neck");
          const ties = new Map();
          for (const collar of [undefined, ...collarsOn(cut)])
            for (const style of tieStyles) {
              if (!tiePlaces(garment.ties.offered, cut, collar, false, style).includes("neck")) continue;
              const own = collar?.ties?.under?.includes(style);
              const name = own ? `${style} on its ${collar.id.replace(/^female-|-collar$/g, "")} collar` : style;
              if (ties.has(name)) continue;
              const pieces = own
                ? shirtTie(style, bodyKey, collarTieFit(collar, bodyKey, body, cut, { skirt: { ...mod.DEFAULT_SKIRT, waist } })).pieces
                : point
                  ? tieAt(style, point.at, "neck").pieces
                  : null;
              if (pieces) ties.set(name, { style: name, pixels: ownedOf(inRows(pieces)) });
            }
          return [cut, [...ties.values()]];
        })
      );
      /* each cut's placket on its bodice, buttoned so — the same over every skirt — and a skirt's down to its hem */
      const plackets = new Map();
      const placketOf = (key, d) => {
        if (!plackets.has(key)) plackets.set(key, d ? ownedOf(inRows([d])) : []);
        return plackets.get(key);
      };
      /* a wrap's edge, where it lies on the panel under it, a point a unit */
      const edges = new Map(
        cuts.map((cut) => {
          /* as drawn, with no collar on it: bare — see `CutSpec.bare` */
          const wrap = mod.bodiceFor(cut, undefined, waist, "none", false, false, true).cut.wrap;
          const edge = [];
          for (let k = 1; wrap && k < wrap.over.length; k++) {
            const [a, b] = [wrap.over[k - 1], wrap.over[k]];
            const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1])));
            for (let s = 0; s < n; s++) edge.push(at(Math.floor(a[0] + ((b[0] - a[0]) * s) / n), Math.floor(a[1] + ((b[1] - a[1]) * s) / n)));
          }
          return [cut, edge];
        })
      );
      /* a cut's buttons, buttoned so over a skirt, as the pixels they cover, and the placket they are sewn on */
      const buttonsAt = new Map();
      const frontOf = (cut, b, skirt) => {
        const choice = { neckline: cut, skirt, ...b };
        const pixels = [];
        /* each button where it is sewn, as a disc — see the belt's rule for what it hides */
        const discs = [];
        for (const g of mod.frontButtons(choice).groups) {
          for (const [cx, cy] of g.at) {
            discs.push({ cx, cy, r: g.r });
            for (let y = Math.floor(cy - g.r); y <= Math.ceil(cy + g.r); y++) {
              for (let x = Math.floor(cx - g.r); x <= Math.ceil(cx + g.r); x++) {
                let n = 0;
                for (const sy of [0.25, 0.75]) for (const sx of [0.25, 0.75]) if ((x + sx - cx) ** 2 + (y + sy - cy) ** 2 <= g.r ** 2) n++;
                const i = at(x, y);
                if (n >= OWNS && i >= 0) pixels.push(i);
              }
            }
          }
        }
        const sewn = b.buttonRows === "two" ? "none" : b.buttons;
        const bodice = placketOf(`${cut}|${sewn}`, mod.bodiceFor(cut, undefined, waist, sewn).placket?.path);
        const hem = b.buttons === "hem" && mod.buttonedToHem(choice) ? placketOf(`skirt|${skirt.shape}|${skirt.length}`, mod.skirtPlacketFor(undefined, skirt).path) : [];
        return { name: b.buttonRows === "two" ? "two rows to the waist" : `to the ${b.buttons}`, pixels, placket: [...bodice, ...hem], b, discs };
      };
      for (const shape of garment.skirt.shapes) {
        for (const length of shapeLengths(shape, garment.skirt.lengths)) {
          const skirt = { shape, length, waist };
          const name = `${shape} ${length} · ${waist}`;
          const fabric = mod.beltFor(skirt);
          /*
            Each belt as the dress draws it, by what it resolves a choice to —
            the fabric or leather belt, or each sash and ribbon tied at each
            place — and, for its band alone, the rows it covers in each column.
          */
          const belts = new Map();
          const beltOf = (choice) => {
            if (!mod.beltWorn(choice)) return null;
            const sash = mod.sashFor(choice);
            /* a half belt: its two tabs, and nothing across her centre front — see `halfBeltFor` */
            const half = !sash && choice.belt === "half" ? mod.halfBeltFor(skirt) : null;
            const key = sash ? `${sash.kind} at the ${sash.place}` : half ? "half belt" : "belt";
            if (!belts.has(key)) {
              const paths = sash ? [sash.path, ...sash.bow.pieces] : half ? half.tabs : [fabric.path];
              const ys = ysOf(paths);
              if (Math.min(...ys) < y0 || Math.max(...ys) >= y0 + h) bad.rows.push(`${name}, ${key}: runs out of the rows checked`);
              const band = ownedOf(inRows(sash ? [sash.path] : half ? half.tabs : [fabric.path]));
              const foot = new Int32Array(W).fill(-1);
              for (const i of band) foot[i % W] = Math.max(foot[i % W], Math.floor(i / W));
              belts.set(key, { name: key, buf: inRows(paths), foot, sash, half });
            }
            return belts.get(key);
          };
          /* the bows tied on a fabric belt, at its front and its side: drawn as ties, after it */
          const narrow = mod.narrowSkirt(skirt);
          const bows = mod
            .dressPoints({ neckline: mod.DEFAULT_CUT, belt: "self", skirt })
            .filter((p) => p.kind !== "neck")
            .flatMap((p) => tieStyles.filter((s) => BELT_TIE_STYLES.includes(s)).map((style) => ({ style, where: p.kind, buf: inRows(tieAt(style, p.at, p.kind, narrow).pieces) })));
          /* the buckle on a buckled belt: its frame, round the hole the belt shows through */
          const { x: bx, y: by, w: bw, h: bh, frame } = fabric.buckle;
          const inBuckle = (i) => {
            const [x, y] = [(i % W) + 0.5, Math.floor(i / W) + y0 + 0.5];
            const outer = Math.abs(x - bx) <= bw / 2 && Math.abs(y - by) <= bh / 2;
            return outer && !(Math.abs(x - bx) < bw / 2 - frame && Math.abs(y - by) < bh / 2 - frame);
          };
          for (const cut of cuts) {
            /* its buttons, as offered over this skirt, and the placket each is sewn on */
            const buttoned = buttonsOn(cut, garment.buttons?.offered ?? ["none"], shape).flatMap((buttons) => [
              { buttons },
              ...(buttons === "waist" && DOUBLE_CUTS.includes(cut) && garment.buttons?.rows?.includes("two") ? [{ buttons, buttonRows: "two" }] : []),
            ]);
            const fronts = buttoned.map((b) => {
              /* buttoned to the waist, the same buttons over every skirt at this waist — see `checkClosures` — so worked out once */
              const key = `${cut}|${b.buttons}|${b.buttonRows ?? "one"}${b.buttons === "hem" ? `|${shape}|${length}` : ""}`;
              if (!buttonsAt.has(key)) buttonsAt.set(key, frontOf(cut, b, skirt));
              return buttonsAt.get(key);
            });
            const edge = edges.get(cut);
            const offered = beltsOn(cut, garment.belts.offered).filter((b) => b !== "none");
            for (const belt of offered) {
              for (const place of isSash(belt) ? (SASHED_CUTS.includes(cut) ? ["side"] : ["front", "side"]) : [undefined]) {
                const B = beltOf({ neckline: cut, belt, bowAt: place, skirt });
                if (!B) continue;
                /* with no bow on it, and on a fabric belt each bow tied on it */
                for (const bow of belt === "self" ? [null, ...bows] : [null]) {
                  checked++;
                  const buckled = !B.sash && !B.half && !bow;
                  const covers = [
                    { layer: "belt", at: (i) => B.buf[i] >= OWNS },
                    ...(bow ? [{ layer: "tie", at: (i) => bow.buf[i] >= OWNS }] : []),
                    ...(buckled ? [{ layer: "buckle", at: inBuckle }] : []),
                  ];
                  /* whether a part's pixel shows: no part drawn after it covers it */
                  const shows = (i, layer) => !covers.some((c) => ORDER[c.layer] > ORDER[layer] && c.at(i));
                  const tag = `${cut}, ${name}, ${belt === "self" ? "fabric belt" : belt === "brown" || belt === "black" ? `${belt} leather belt` : B.name}${bow ? ` with a ${bow.style} at its ${bow.where.slice(5)}` : ""}`;
                  const onBelt = (pixels) => pixels.filter((i) => i >= 0 && B.buf[i] >= OWNS);
                  /* the collars: under the belt where they meet it, and ending under it */
                  for (const entry of collarsAt.get(cut)) {
                    const meet = onBelt(entry.pixels);
                    if (!meet.length) continue;
                    meets.collar++;
                    reaching.add(`${entry.collar.id.replace(/^female-|-collar$/g, "")} on the ${cut}`);
                    const over = meet.filter((i) => shows(i, "collar")).length;
                    const below = entry.pixels.filter((i) => B.foot[i % W] >= 0 && Math.floor(i / W) > B.foot[i % W] && B.buf[i] < OWNS && shows(i, "collar")).length;
                    const sleeve = entry.sleeve ? ` in ${entry.sleeve.type} ${entry.sleeve.length} sleeves` : "";
                    if (over) bad.collar.push(`${tag}${sleeve}: ${over} px of the ${entry.collar.id} show over the belt`);
                    if (below) bad.collar.push(`${tag}${sleeve}: the ${entry.collar.id} comes out ${below} px below the belt`);
                  }
                  /* the buttons and their placket */
                  for (const front of fronts) {
                    const meet = onBelt(front.pixels);
                    if (meet.length) {
                      meets.buttons++;
                      const over = meet.filter((i) => shows(i, "buttons")).length;
                      if (over) bad.buttons.push(`${tag}, buttoned ${front.name}: ${over} px of its buttons show over the belt`);
                    }
                    /*
                      Any button the belt covers by more than half is not
                      drawn — it would show only as a sliver at the belt's
                      edge — and none is moved: each button's share under
                      the belt, its bow, the buckle or a tie on it, sampled
                      on these rows, against what the dress draws. Within
                      `HIDE_SLACK` of half either is right.
                    */
                    const choice = { neckline: cut, skirt, ...front.b, belt, ...(place ? { bowAt: place } : {}), ...(bow ? { tie: bow.style, tieAt: bow.where } : {}) };
                    const drawn = mod.shownButtons(choice).groups.flatMap((g) => g.at.map(([x, y]) => `${x},${y},${g.r}`));
                    const sewn = new Set(front.discs.map((d) => `${d.cx},${d.cy},${d.r}`));
                    for (const k of drawn) if (!sewn.has(k)) bad.hidden.push(`${tag}, buttoned ${front.name}: a button drawn at ${k} where none is sewn — moved`);
                    for (const d of front.discs) {
                      let n = 0;
                      let under = 0;
                      for (let sy = 0; sy < 8; sy++)
                        for (let sx = 0; sx < 8; sx++) {
                          const [x, y] = [d.cx - d.r + ((sx + 0.5) * d.r) / 4, d.cy - d.r + ((sy + 0.5) * d.r) / 4];
                          if ((x - d.cx) ** 2 + (y - d.cy) ** 2 > d.r ** 2) continue;
                          n++;
                          const i = at(Math.floor(x), Math.floor(y));
                          if (i >= 0 && (B.buf[i] >= OWNS || (bow && bow.buf[i] >= OWNS) || (buckled && Math.abs(x - bx) <= bw / 2 && Math.abs(y - by) <= bh / 2))) under++;
                        }
                      const share = n ? under / n : 0;
                      const shown = drawn.includes(`${d.cx},${d.cy},${d.r}`);
                      if (!shown) meets.hidden++;
                      if (shown && share > 0.5 + HIDE_SLACK) bad.hidden.push(`${tag}, buttoned ${front.name}: the button at ${d.cx.toFixed(1)},${d.cy.toFixed(1)} is ${Math.round(share * 100)}% under the belt, and drawn`);
                      if (!shown && share < 0.5 - HIDE_SLACK) bad.hidden.push(`${tag}, buttoned ${front.name}: the button at ${d.cx.toFixed(1)},${d.cy.toFixed(1)} is only ${Math.round(share * 100)}% under the belt, and not drawn`);
                    }
                    const placket = onBelt(front.placket);
                    if (placket.length) {
                      meets.placket++;
                      const over = placket.filter((i) => shows(i, "cloth")).length;
                      if (over) bad.placket.push(`${tag}, buttoned ${front.name}: ${over} px of its placket show over the belt`);
                    }
                  }
                  /* the wrap's edge */
                  const lying = onBelt(edge);
                  if (lying.length) {
                    meets.edge++;
                    const over = lying.filter((i) => shows(i, "cloth")).length;
                    if (over) bad.edge.push(`${tag}: the wrap's edge shows over the belt at ${over} points`);
                  }
                  /* on top of it: the bow tied on it, the buckle */
                  if (bow) meets.bow++;
                  if (buckled) meets.buckle++;
                  /*
                    a half belt: its tabs ending `HALF_BELT_IN` of the way in, mirrored, nothing of
                    them across her front; a button on each tab; each pleat's crease below its
                    tab's inner end and inside the skirt, at the same share of the way across it
                    row by row — out with a flare as it falls, in with a pencil
                  */
                  if (B.half && !bow) {
                    meets.half++;
                    const hb = B.half;
                    const mid = Math.floor(hb.mid);
                    let between = 0;
                    for (let x = Math.ceil(hb.inner + 1); x < 600 - hb.inner - 1; x++) if (B.buf[at(x, mid)] >= OWNS) between++;
                    if (between) bad.half.push(`${tag}: ${between} px of its tabs across her front, between their ends`);
                    for (const [bx2, by2] of hb.buttons) {
                      const i = at(Math.floor(bx2), Math.floor(by2));
                      if (i < 0 || B.buf[i] < OWNS || Math.abs(by2 - hb.mid) > 0.01) bad.half.push(`${tag}: a button at ${bx2.toFixed(1)},${by2.toFixed(1)} off its tab`);
                    }
                    if (Math.abs(hb.buttons[0][0] + hb.buttons[1][0] - 600) > 0.01) bad.half.push(`${tag}: its buttons not mirrored`);
                    const sk = mod.skirtFor(undefined, skirt);
                    const [crease, other] = hb.pleats;
                    if (Math.abs(crease[0][0] - hb.inner) > 0.01 || Math.abs(crease[0][1] - hb.bottom) > 0.01) bad.half.push(`${tag}: its pleat starts at ${crease[0].map((v) => v.toFixed(1))}, not under its tab's inner end`);
                    let share = null;
                    for (let k = 1; k < crease.length; k++) {
                      const span = mod.across(sk.path, crease[k][1]);
                      if (!span || crease[k][0] <= span[0] || crease[k][0] >= 300) {
                        bad.half.push(`${tag}: its pleat at y ${crease[k][1]} outside the skirt`);
                        continue;
                      }
                      const across = (crease[k][0] - span[0]) / (300 - span[0]);
                      share ??= across;
                      if (Math.abs(across - share) > 0.01) bad.half.push(`${tag}: its pleat at y ${crease[k][1]} ${Math.round(across * 100)}% of the way across the skirt, not ${Math.round(share * 100)}%: off its flare`);
                      if (Math.abs(other[k][0] + crease[k][0] - 600) > 0.01) bad.half.push(`${tag}: its pleats not mirrored at y ${crease[k][1]}`);
                    }
                    if (crease.length < 2 || crease[crease.length - 1][1] < HEM_AT[skirt.length] - 24) bad.half.push(`${tag}: its pleat stops at y ${crease[crease.length - 1][1]}, short of the hem`);
                  }
                  /* a tie at the neck that reaches it, which is worn over it */
                  for (const tie of neckTies.get(cut)) {
                    if (!onBelt(tie.pixels).length) continue;
                    meets.neckTie++;
                    tiesReaching.add(`${tie.style} on the ${cut} · ${waist}`);
                  }
                }
              }
            }
          }
        }
      }
    }
    /* a check that met nothing would pass whatever the order: the wrap's collar has to be found under its sash */
    if (!reaching.size) bad.collar.push("no collar meets a belt anywhere: the wrap's sailor collar runs down to its sash");
    const all = Object.values(bad).flat();
    failed += all.length;
    console.log(
      `${all.length ? "HOLE" : "ok  "} ${bodyKey.padEnd(6)} ${`${garment.id} · front`.padEnd(28)} ` +
        `belt on top: ${checked} belts and bows, ${collarsDrawn} collars as drawn; ` +
        `a collar meets the belt ${meets.collar} times (${[...reaching].join(", ")}), the buttons ${meets.buttons}, the placket ${meets.placket}, a wrap's edge ${meets.edge}` +
        `${all.length ? "" : " — each drawn under it, the collar ending under it"}; ` +
        `${meets.hidden} buttons more than half under it not drawn, none moved; ` +
        `on it ${meets.buckle} buckles and ${meets.bow} bows${all.length ? "" : ", drawn over it"}; ${meets.half} half belts, tabs and buttons and pleats where they belong; a tie at the neck reaches it ${meets.neckTie} times (${tiesReaching.size} ties) and hangs over it`
    );
    /* the order's own lines, then each part: how many failed, and the first few */
    const LABEL = { collar: "a collar over or below the belt", buttons: "buttons over the belt", hidden: "a button drawn more than half under the belt, or hidden less, or moved", placket: "a placket over the belt", edge: "a wrap's edge over the belt", rows: "a belt beyond the rows checked", half: "a half belt's tab, button or pleat off where it belongs" };
    for (const line of bad.order) console.log(`     ${bodyKey.padEnd(6)} ${line}`);
    for (const [kind, lines] of Object.entries(bad)) {
      if (kind === "order" || !lines.length) continue;
      console.log(`     ${bodyKey.padEnd(6)} ${lines.length} × ${LABEL[kind]}, the first:`);
      for (const line of lines.slice(0, 3)) console.log(`     ${bodyKey.padEnd(6)}   ${line}`);
    }
  }
  return failed;
}

/* --------------------------------------------------- ties under a collar */

/** The garments a necktie or a bow tie is offered on — the user's three: her blouse, the shirt-dress, his shirt; not a thobe, not a polo. */
const SHIRTED = ["female-blouse", "female-dress", "male-shirt"];
/** A shirt collar: the one collar a necktie sits under. */
const isShirtCollar = (collar) => /-shirt-collar$/.test(collar?.id ?? "");
/** Her Peter Pan: her ribbon bow is tied under it as well — the user's call. */
const isPeterPan = (collar) => /-peter-pan-collar$/.test(collar?.id ?? "");
/** The collars a knot or a scarf is tied over, as before: a sailor's, a Peter Pan's. */
const OVER_COLLARS = /-(sailor|peter-pan)-collar$/;

/**
 * A shirt collar seen from the front, as the user described it (the photos
 * bowtieMen and TiePositions-Shapes): it stands `STAND_CM` up each side of
 * the neck, and its fold runs down from the sides to centre front in a V
 * `V_CM` deep — a wide one, its arms coming into the middle at least
 * `V_WIDE`° from upright — where its halves meet, just above the top button:
 * the button's middle `BUTTON_BELOW` units under where they meet.
 */
const STAND_CM = [3, 4];
const V_CM = [3, 6];
const V_WIDE = 35;
const BUTTON_BELOW = [2, 6];
/** How far below where a shirt collar's halves meet a tie's knot may start and still sit at the bottom of the V, in units: about `KNOT_DROP`. */
const KNOT_AT_V = [0, 2.5];

/**
 * How a collar fits a tie it draws — see `TieFit`: where its halves meet,
 * read off its drawing (a shirt collar's `MEET`, the bottom of its V; a Peter
 * Pan's two halves, cut to the cut, touch at the neckline's centre front);
 * the row a necktie reaches for `choice` — the app's `necktieTo`; and where a
 * bow's knot sits: on a shirt collar at the bottom of the V (`ribbonAt`,
 * `butterflyAt`), under a Peter Pan where its rounded ends touch only the
 * loops' tops (`ribbonUnder`). With the collar's pieces as paths — every
 * piece in front of the neck, and its leaves alone.
 */
const tieFits_ = new Map();
function collarTieFit(collar, bodyKey, body, cut, choice = {}) {
  const key = `${collar.id}|${cut ?? ""}`;
  if (!tieFits_.has(key)) {
    if (isPeterPan(collar)) {
      const halves = COLLAR_CUTS.peterPan(cut);
      const meet = halves.left[0];
      const paths = [FIT_KIT.outline(halves.left), FIT_KIT.outline(halves.right)];
      tieFits_.set(key, { meet, bow: ribbonUnder(paths.map((d) => ringsOf(d)), meet), bowUnder: true, paths, leaves: paths });
    } else {
      const T = artTable(collar.asset.front, body);
      const meet = T.get("MEET");
      const leaves = [T.get("LEAF_LEFT_PATH"), T.get("LEAF_RIGHT_PATH")];
      tieFits_.set(key, { meet, bow: bodyKey === "female" ? ribbonAt(meet) : butterflyAt(meet), paths: [T.get("BAND_PATH"), ...leaves], leaves });
    }
  }
  return { ...tieFits_.get(key), to: necktieTo(bodyKey, choice) };
}

/** The rows a run of points spans, top and bottom; and the columns, left and right. */
const rowsOf = (pts) => [Math.min(...pts.map(([, y]) => y)), Math.max(...pts.map(([, y]) => y))];
const colsOf = (pts) => [Math.min(...pts.map(([x]) => x)), Math.max(...pts.map(([x]) => x))];

/**
 * The neck's width and the head's, from the photograph's silhouette — what a
 * bow tie is sized between (the user's photo bowtieSize): wider than the
 * neck, no wider than the head. The neck is the narrowest row from the jaw
 * down to a little above the collar's seam; the head is the median row from
 * a little under the crown to a little above the jaw — the median, so the
 * ears, a few rows wider, do not count.
 */
function neckAndHead(rows, anchors) {
  const jaw = jawline(rows, anchors);
  const widths = (from, to) => {
    const out = [];
    for (let y = from; y <= to; y++) if (rows[y]) out.push(rows[y].width);
    return out;
  };
  const head = widths(anchors.crownY + 20, jaw - 5).sort((a, b) => a - b);
  return { neck: Math.min(...widths(jaw, NECK_SEAM_Y - 6)), head: head[Math.floor(head.length / 2)] };
}

/**
 * The ties a collar draws, knotted under it — round 25, the user's photos
 * ShirtCollarTie, ShirtCollarBowtie, WomenRibbon, femaleBowtieMenTie,
 * bowtieMen, bowtieSize and TiePositions-Shapes:
 *
 * - **Offered**: a necktie only with a shirt collar on, on her blouse, the
 *   shirt-dress and his shirt — never a thobe or a polo, whatever collar they
 *   wear, never a neckline with no collar; a bow tie with one, or under her
 *   Peter Pan — by the rule the app offers by, `tiePlaces`, for every
 *   garment, every cut it takes and every collar on it. The knot, the scarf
 *   and the sailor's own necktie where they always were.
 * - **The shirt collar, a V round the neck**: it stands 3–4 cm up each side
 *   of the neck; its fold runs down from the sides to where its halves meet
 *   at centre front, the lowest point of it, never climbing on the way — a
 *   wide V, 3–6 cm deep, the neck showing in it: nothing of the collar above
 *   its fold; closed — both leaves run to where the halves meet; the top
 *   button just below.
 * - **Each tie at the bottom of the V**: its knot's top just under where the
 *   halves meet, on the middle. Drawn in the stage's order, `GARMENT_LAYERS`:
 *   the placket's buttons, then the tie, then the collar laid again over a
 *   tie knotted under it; nothing of a tie above the fold. The necktie's knot
 *   snug in the V, the leaves over its sides; its blade straight down the
 *   middle, widening and never narrowing, gently, to a point.
 * - **How far a necktie reaches**: the middle of the waistband it is worn
 *   over — a skirt's, trousers', as each draws its band — or, on the dress,
 *   the middle of its belt, or its waist seam, at every waist and belt.
 * - **The bows touch the collar only at their top**: on a shirt collar each
 *   lies on the leaves — none of the collar in sight beside or below its
 *   lower half, each leaf running on behind it; under her Peter Pan the
 *   rounded ends lie over the loops' tops only, nine tenths of the loops
 *   showing. Her bow full and round: 10–12 cm across, each loop 4–5 cm tall
 *   and about as long; a ribbon 2.5–3 cm wide and a knot a little narrower;
 *   two tails straight down, one either side, never crossing, 0.5–2 cm
 *   apart, 15–20 cm, as wide as the ribbon, twisting slightly, cut on a
 *   slant. His wider than his neck and no wider than his head, a classic
 *   bow's depth, with no tails.
 * - **Under a jacket**, in its opening: the knot shows there, and nothing of
 *   the tie anywhere else.
 */
function checkShirtTies(bodyKey, body, wardrobe, rows) {
  const bad = { order: [], offer: [], v: [], top: [], band: [], snug: [], points: [], blade: [], reach: [], bow: [], jacket: [] };
  const ORDER = Object.fromEntries(GARMENT_LAYERS.map((layer, i) => [layer, i]));
  if (!(ORDER.tie > ORDER.trim)) bad.order.push("the tie is drawn before the placket's buttons: they would show on it");
  if (!(ORDER.tie > ORDER.belt)) bad.order.push("the tie is drawn before the belt: it is worn over it");
  if (!(ORDER.tie > ORDER.collar)) bad.order.push("the tie is drawn before the collar: a bow lies on its leaves, a tie's knot over its band");
  if (!(ORDER.fall > ORDER.tie)) bad.order.push("the collar laid over a tie knotted under it is drawn before the tie: it would not lie over the knot's sides, or the bow's loops");

  /* 1. where each is offered: every garment, every cut it takes, every collar that fits the cut, and none */
  let offers = 0;
  /* a bow tie is only ever a collar's to draw: a garment knots a knot, a necktie or a scarf of its own, never a bow tie */
  for (const c of collars)
    if (c.ties?.offered.includes("bowtie") && !c.ties.under?.includes("bowtie")) bad.offer.push(`${c.id}: offers a bow tie it does not draw itself — no garment draws one of its own`);
  const fits = (c, cut) => cut === undefined || (c.necklines ? c.necklines.includes(cut) : NECKLINE_OPENING[cut] != null && (c.cuts ?? [c.opening]).includes(NECKLINE_OPENING[cut]));
  /* the V only where the user asked for it: a shirt collar wraps the neck on her blouse, the shirt-dress and his shirt — on his thobe, his polo, her t-shirt it lies as it always has */
  for (const c of collars.filter((c) => c.gender === bodyKey && isShirtCollar(c)))
    for (const garment of wardrobe.filter((g) => collarsForGarment(g).includes(c))) {
      const wraps = (c.wrapsOn ?? []).includes(garment.id);
      if (wraps !== SHIRTED.includes(garment.id)) bad.v.push(`${c.id} on ${garment.id}: ${wraps ? "wraps the neck in a V" : "lies level"} — the V is for her blouse, the shirt-dress and his shirt only`);
    }
  for (const garment of wardrobe) {
    const offered = garment.ties?.offered ?? [];
    const cuts = garment.acceptsNeckline ? cutsOf(garment.asset.front) : [undefined];
    for (const cut of cuts) {
      for (const collar of [undefined, ...collarsForGarment(garment).filter((c) => fits(c, cut))]) {
        offers++;
        const centred = cut === undefined || NECKLINE_TIED.includes(cut);
        const shirted = SHIRTED.includes(garment.id) && isShirtCollar(collar);
        const ppBow = SHIRTED.includes(garment.id) && isPeterPan(collar);
        const over = garment.id === "female-dress" && cut !== undefined && (!collar || OVER_COLLARS.test(collar.id));
        const want = {
          necktie: centred && (shirted || (garment.id === "female-dress" && /-sailor-collar$/.test(collar?.id ?? ""))),
          bowtie: centred && (shirted || ppBow),
          knot: centred && over,
          scarf: centred && over,
        };
        for (const [style, should] of Object.entries(want)) {
          const is = tiePlaces(offered, cut, collar, false, style).includes("neck");
          if (is !== should) bad.offer.push(`${garment.id}${cut ? ` cut ${cut}` : ""}, ${collar ? collar.id : "no collar"}: ${is ? "offers" : "does not offer"} a ${style} at the neck`);
        }
      }
    }
  }

  const notes = [];
  const sizes = neckAndHead(rows, body.anchors);

  /*
    A bow at a collar, and the collar round it, filled in: whether the
    collar's points touch only the bow's top. `wingsId` names its loops or
    wings. On a shirt collar the bow lies on the leaves, in front of them (the
    photos bowtieMen and WomenRibbon): none of the collar in sight beside or
    below its lower half — its points do not hang past it — and each leaf
    running on behind it — they reach it. Under a Peter Pan the bow lies
    under the rounded ends: they lie over the loops' tops only, and over a
    little of each.
  */
  const touchesTop = (tag, tie, fit, wingsId) => {
    const wings = tie.parts.find((p) => p.id === wingsId)?.pieces ?? [];
    const all = tie.pieces.flatMap((d) => flatten(d).flat());
    const y0 = Math.floor(fit.meet[1] - 30);
    const inRows = (paths) => rasterizeRows(paths, y0, Math.ceil(rowsOf(all)[1] + 6 - y0));
    const collarBuf = inRows(fit.paths);
    const wingBufs = wings.map((d) => inRows([d]));
    const mid = tie.at[1];
    const rowOf = (i) => Math.floor(i / W) + y0 + 0.5;
    if (!tie.under) {
      const tieBuf = inRows(tie.pieces);
      const [x0, x1] = colsOf(wings.flatMap((d) => flatten(d).flat()));
      let shown = 0;
      for (let i = 0; i < tieBuf.length; i++) {
        const x = (i % W) + 0.5;
        if (collarBuf[i] >= OWNS && tieBuf[i] < OWNS && x >= x0 - 3 && x <= x1 + 3 && rowOf(i) > mid) shown++;
      }
      if (shown) bad.points.push(`${tag}: ${shown} px of the collar show beside or below the bow's lower half — its points hang past the bow, rather than touching only its top`);
      fit.leaves.forEach((d, k) => {
        const leaf = inRows([d]);
        let n = 0;
        for (let i = 0; i < leaf.length; i++) if (leaf[i] >= OWNS && wingBufs.some((b) => b[i] >= OWNS)) n++;
        if (n < 8) bad.points.push(`${tag}: the ${k ? "right" : "left"} leaf runs behind the bow ${n} px — its point does not reach the bow`);
      });
      return "on the leaves, the collar touching only its top";
    }
    let [px, over, low] = [0, 0, 0];
    for (const buf of wingBufs) {
      let [n, o] = [0, 0];
      for (let i = 0; i < buf.length; i++) {
        if (buf[i] < OWNS) continue;
        n++;
        if (collarBuf[i] < OWNS) continue;
        o++;
        if (rowOf(i) > mid) low++;
      }
      if (n === 0 || o < 0.005 * n) bad.points.push(`${tag}: the collar lies over ${n ? ((100 * o) / n).toFixed(1) : 0}% of a loop — it does not touch its top`);
      px += n;
      over += o;
    }
    if (low) bad.points.push(`${tag}: the collar lies over ${low} px of the loops' lower half — more than their tops`);
    const shows = px ? 1 - over / px : 0;
    if (shows < 0.9) bad.bow.push(`${tag}: ${(100 * shows).toFixed(0)}% of its loops show — the collar covers more than their tops`);
    return `under the collar, ${(100 * shows).toFixed(0)}% of its loops showing`;
  };

  /* her ribbon bow at a collar fitted `fit` — see the comment above */
  const ribbonChecks = (tag, tie, fit) => {
    const { meet } = fit;
    const all = tie.pieces.flatMap((d) => flatten(d).flat());
    const top = rowsOf(all)[0];
    const knot = flatten(tie.knot).flat();
    const [kx, ky] = [colsOf(knot), rowsOf(knot)];
    if (Math.abs((kx[0] + kx[1]) / 2 - meet[0]) > 0.5) bad.bow.push(`${tag}: its knot ${((kx[0] + kx[1]) / 2 - meet[0]).toFixed(1)} units off the middle`);
    if (fit.bowUnder) {
      /*
        under a Peter Pan: below where its rounded ends meet, and no further below
        the lowest of them beside it than a third of the knot's height — just below
        them, its loops' tops under them: see `touchesTop`
      */
      if (!tie.under) bad.bow.push(`${tag}: drawn over the collar — under a Peter Pan her bow is tied under it`);
      if (ky[0] <= meet[1] + KNOT_DROP) bad.bow.push(`${tag}: its knot's top at row ${ky[0].toFixed(1)}, not below where the collar's ends meet, ${meet[1].toFixed(1)}`);
      for (const d of fit.paths) {
        const low = rowsOf(flatten(d).flat().filter(([x]) => Math.abs(x - meet[0]) < RIBBON_BOW.span / 2))[1];
        if (ky[0] > low + (ky[1] - ky[0]) / 3) bad.bow.push(`${tag}: its knot starts at row ${ky[0].toFixed(1)}, well below the collar's lowest at ${low.toFixed(1)} — hanging below the collar, not just under it`);
      }
      if (top <= meet[1]) bad.bow.push(`${tag}: something of it above where the collar's ends meet`);
    } else {
      /* on a shirt collar: at the bottom of its V, on the leaves */
      if (tie.under) bad.bow.push(`${tag}: drawn under the collar's leaves — on a shirt collar her bow lies on them, its loops in full`);
      const at = ky[0] - meet[1];
      if (at < KNOT_AT_V[0] || at > KNOT_AT_V[1]) bad.v.push(`${tag}: its knot starts ${at.toFixed(1)} units below where the collar's halves meet — not at the bottom of the V`);
    }
    const where = touchesTop(tag, tie, fit, "loops");
    /* full and round */
    const loops = tie.parts.find((p) => p.id === "loops")?.pieces ?? [];
    const loopPts = loops.map((d) => flatten(d).flat());
    const across = loopPts.length ? colsOf(loopPts.flat()) : [0, 0];
    if (cm(across[1] - across[0]) < 10 || cm(across[1] - across[0]) > 12) bad.bow.push(`${tag}: its loops ${cm(across[1] - across[0]).toFixed(1)} cm across, not 10–12`);
    for (const pts of loopPts) {
      const [[a, b], [c, d]] = [colsOf(pts), rowsOf(pts)];
      if (cm(d - c) < 4 || cm(d - c) > 5) bad.bow.push(`${tag}: a loop ${cm(d - c).toFixed(1)} cm tall, not 4–5`);
      if (d - c < 0.75 * (b - a)) bad.bow.push(`${tag}: a loop ${cm(b - a).toFixed(1)} × ${cm(d - c).toFixed(1)} cm — a flat strip, not full and round`);
    }
    /* the ribbon, and the knot a little narrower */
    if (cm(RIBBON_BOW.width) < 2.5 || cm(RIBBON_BOW.width) > 3) bad.bow.push(`${tag}: a ribbon ${cm(RIBBON_BOW.width).toFixed(1)} cm wide, not 2.5–3`);
    if (kx[1] - kx[0] >= RIBBON_BOW.width || kx[1] - kx[0] < 0.75 * RIBBON_BOW.width) bad.bow.push(`${tag}: its knot ${cm(kx[1] - kx[0]).toFixed(1)} cm across — not a little narrower than the ribbon, ${cm(RIBBON_BOW.width).toFixed(1)}`);
    /* the tails */
    const tails = tie.parts.filter((p) => p.id.startsWith("tail")).map((p) => flatten(p.pieces[0]));
    const lines = tie.tailLines ?? [];
    if (tails.length !== 2 || lines.length !== 2) {
      bad.bow.push(`${tag}: ${tails.length} tails, not two`);
      return;
    }
    const [l, r] = tails.map((t) => colsOf(t.flat()));
    if (!(l[1] < meet[0] && r[0] > meet[0])) bad.bow.push(`${tag}: its tails cross the middle — they hang one either side, never crossing`);
    const gap = r[0] - l[1];
    if (cm(gap) < 0.5 || cm(gap) > 2) bad.bow.push(`${tag}: its tails ${cm(gap).toFixed(1)} cm apart, not slightly apart, 0.5–2`);
    const twists = [];
    lines.forEach((line, k) => {
      const n = line.length - 1;
      const [a, b] = [line[0], line[n]];
      const angle = (Math.atan2(Math.abs(b[0] - a[0]), b[1] - a[1]) * 180) / Math.PI;
      if (angle > 3) bad.bow.push(`${tag}: a tail falls ${angle.toFixed(1)}° from upright — not straight down`);
      let length = 0;
      for (let i = 1; i <= n; i++) length += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
      if (cm(length) < 15 || cm(length) > 20) bad.bow.push(`${tag}: a tail ${cm(length).toFixed(1)} cm long, not 15–20`);
      const across = (y) => {
        const xs = crossingsAt(tails[k], y).flat();
        return xs.length >= 2 ? [Math.min(...xs), Math.max(...xs)] : null;
      };
      const [mx, my] = line[Math.floor(n / 2)];
      const halfway = across(my);
      const wide = halfway ? halfway[1] - halfway[0] : 0;
      if (cm(wide) < 2.5 || cm(wide) > 3 || !halfway || Math.abs((halfway[0] + halfway[1]) / 2 - mx) > 0.6) bad.bow.push(`${tag}: a tail ${cm(wide).toFixed(1)} cm across halfway down, not the ribbon's 2.5–3`);
      /* a slight twist: from two fifths of the way down to its last sixth it draws in somewhere by a tenth to three tenths */
      let narrowest = wide;
      for (let i = Math.ceil(0.4 * n); i <= Math.floor(0.85 * n); i++) {
        const at = across(line[i][1]);
        if (at) narrowest = Math.min(narrowest, at[1] - at[0]);
      }
      const twist = wide ? 1 - narrowest / wide : 0;
      twists.push(twist);
      if (twist < 0.1 || twist > 0.3) bad.bow.push(`${tag}: a tail draws in ${(100 * twist).toFixed(0)}% where it twists — not a slight twist, a tenth to three tenths`);
      /* cut on a slant: its lowest point on its outer side, a fifth of the ribbon's width below its inner corner — read well inside its inner half */
      const low = tails[k].flat().reduce((p, q) => (q[1] > p[1] ? q : p));
      const innerLow = Math.max(...tails[k].flat().filter(([x]) => -Math.sign(b[0] - meet[0]) * (x - b[0]) > 0.3 * RIBBON_BOW.width).map(([, y]) => y));
      if (Math.sign(low[0] - b[0]) !== Math.sign(b[0] - meet[0]) || low[1] - innerLow < 0.2 * RIBBON_BOW.width)
        bad.bow.push(`${tag}: a tail's end is not cut on a slant, its outer corner ${(low[1] - innerLow).toFixed(1)} units lower`);
    });
    notes.push(
      `${tag}: ${where}, knot ${(ky[0] - meet[1]).toFixed(0)} units below where its halves meet, loops ${cm(across[1] - across[0]).toFixed(1)} cm across, ` +
        `tails ${cm(gap).toFixed(1)} cm apart, ${lines.map((line) => cm(line.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - line[i][0], p[1] - line[i][1]), 0)).toFixed(1)).join("/")} cm, twisting ${twists.map((t) => `${(100 * t).toFixed(0)}%`).join("/")}`
    );
  };

  /* 2. this body's shirt collar: a V round the neck, closed where its halves meet */
  const collar = collars.find((c) => c.gender === bodyKey && isShirtCollar(c));
  const T = artTable(collar.asset.front, body);
  const [meet, roll, side, edges] = [T.get("MEET"), T.get("ROLL"), T.get("SIDE"), T.get("BAND_EDGES")];
  const leaves = [T.get("LEAF_LEFT_PATH"), T.get("LEAF_RIGHT_PATH")];
  const band = T.get("BAND_PATH");
  if (!meet || !roll || !side || !edges || !band || leaves.some((d) => !d)) bad.top.push(`${collar.id}: its drawing does not read — no point where its halves meet, no fold, no sides, no band, or no leaves`);
  else {
    /* closed: both leaves run to the point where the halves meet */
    leaves.forEach((d, k) => {
      const near = Math.min(...flatten(d).flat().map(([x, y]) => Math.hypot(x - meet[0], y - meet[1])));
      if (near > 0.5) bad.top.push(`${collar.id}: its ${k ? "right" : "left"} leaf stops ${near.toFixed(1)} units short of where the halves meet — open at the front`);
    });
    /* it stands up each side of the neck, above the seam there */
    const stand = edges.leftSide[0][1] - side[1];
    if (cm(stand) < STAND_CM[0] || cm(stand) > STAND_CM[1]) bad.v.push(`${collar.id}: it stands ${cm(stand).toFixed(1)} cm up the side of the neck, not ${STAND_CM.join("–")}`);
    /* its fold runs down from the sides to where its halves meet, the lowest point of it, never climbing on the way: a V */
    const depth = meet[1] - side[1];
    if (cm(depth) < V_CM[0] || cm(depth) > V_CM[1]) bad.v.push(`${collar.id}: its halves meet ${cm(depth).toFixed(1)} cm below its sides — not a V round the neck, ${V_CM.join("–")} cm deep`);
    const m = roll.reduce((best, p, i) => (Math.hypot(p[0] - meet[0], p[1] - meet[1]) < Math.hypot(roll[best][0] - meet[0], roll[best][1] - meet[1]) ? i : best), 0);
    const lowest = roll.reduce((p, q) => (q[1] > p[1] ? q : p));
    if (Math.hypot(roll[m][0] - meet[0], roll[m][1] - meet[1]) > 0.6 || lowest[1] > meet[1] + 0.3) bad.v.push(`${collar.id}: its fold is lowest at (${lowest[0].toFixed(1)}, ${lowest[1].toFixed(1)}), not where its halves meet — not a V`);
    let climbs = 0;
    for (let i = 1; i <= m; i++) if (roll[i][1] < roll[i - 1][1] - 0.05) climbs++;
    for (let i = m + 1; i < roll.length; i++) if (roll[i][1] > roll[i - 1][1] + 0.05) climbs++;
    if (climbs) bad.v.push(`${collar.id}: its fold climbs ${climbs} times on its way down to the middle — not a V`);
    /* wide: each arm coming into the middle at least V_WIDE° from upright */
    const arms = [roll[Math.max(0, m - 2)], roll[Math.min(roll.length - 1, m + 2)]].map(([x, y]) => (Math.atan2(Math.abs(meet[0] - x), meet[1] - y) * 180) / Math.PI);
    if (Math.min(...arms) < V_WIDE) bad.v.push(`${collar.id}: its fold comes into the middle ${Math.min(...arms).toFixed(0)}° from upright — a narrow V, not a wide one`);
    /* the neck shows in the V: nothing of the collar in front of the neck above its fold */
    const rollAt = (x) => {
      for (let i = 1; i < roll.length; i++) {
        const [[ax, ay], [bx, by]] = [roll[i - 1], roll[i]];
        if ((ax - x) * (bx - x) <= 0 && ax !== bx) return ay + ((x - ax) * (by - ay)) / (bx - ax);
      }
      return x < Math.min(roll[0][0], roll[roll.length - 1][0]) || x > Math.max(roll[0][0], roll[roll.length - 1][0]) ? -Infinity : Math.min(...roll.map(([, y]) => y));
    };
    const vy0 = Math.floor(side[1] - 6);
    const front = rasterizeRows([band, ...leaves], vy0, Math.ceil(meet[1] - vy0 + 2));
    let inV = 0;
    for (let i = 0; i < front.length; i++) {
      const [x, y] = [(i % W) + 0.5, Math.floor(i / W) + vy0 + 0.5];
      if (front[i] >= OWNS && x > side[0] + 1 && x < 2 * meet[0] - side[0] - 1 && y < rollAt(x) - 1) inV++;
    }
    if (inV) bad.v.push(`${collar.id}: ${inV} px of it above its fold, across the neck — the neck does not show in the V`);
    /*
      its back turns round the neck at each side, rounding over from where the
      fold starts there: a unit below its top it stands out past the collar's
      sides under three fifths of what it does below the rounding — not a box
      standing behind the collar, square at both ends (the user's note)
    */
    const back = T.get("STAND_BEHIND_PATH");
    if (!back) bad.v.push(`${collar.id}: its back does not read`);
    else {
      const polys = flatten(back);
      const sideR = edges.rightSide[edges.rightSide.length - 1];
      const out = (y) => {
        const xs = crossingsAt(polys, y).flat();
        return xs.length >= 2 ? Math.max(side[0] - Math.min(...xs), Math.max(...xs) - sideR[0]) : NaN;
      };
      const [near, full] = [out(side[1] + 1), out(side[1] + 16)];
      if (!(near <= 0.6 * full) && full >= 1) bad.v.push(`${collar.id}: its back stands out ${near.toFixed(1)} units past the collar's sides a unit below its top, of its ${full.toFixed(1)} — a box behind the neck, not rounding over`);
      notes.push(`its back rounding over at each side, out ${near.toFixed(1)} of ${full.toFixed(1)} units a unit below its top`);
    }
    /* the top button just below where the halves meet */
    const button = T.get("BUTTON_DROP") ?? T.get("BUTTON_ROWS")?.[1]?.[0];
    if (!(button >= BUTTON_BELOW[0] && button <= BUTTON_BELOW[1])) bad.v.push(`${collar.id}: its top button ${button} units below where the halves meet — not just below, ${BUTTON_BELOW.join("–")}`);
    notes.push(`${collar.id}: stands ${cm(stand).toFixed(1)} cm at the sides of the neck, a V ${cm(depth).toFixed(1)} cm deep, its arms coming in ${Math.min(...arms).toFixed(0)}° from upright, the button ${button} under it`);

    /* each tie on it, as it arrives over nothing: a necktie to the waistband of what each body wears under a shirt */
    const fit = collarTieFit(collar, bodyKey, body, undefined);
    const y0 = Math.floor(meet[1] - 30);
    const h = Math.ceil(fit.to + 12 - y0);
    const inRows = (paths) => rasterizeRows(paths, y0, h);
    const leaf = inRows(leaves);
    const jacketGarment = wardrobe.find((g) => g.category === "outerwear" && g.layer === "outer" && g.defaultCollar);
    const J = jacketGarment ? jacketOf(jacketGarment, body) : null;
    const lapel = jacketGarment ? rasterize(artPaths(collars.find((c) => c.id === jacketGarment.defaultCollar).asset.front, body)) : null;
    for (const style of ["necktie", "bowtie"]) {
      const tie = shirtTie(style, bodyKey, fit);
      const tag = `${collar.id}, ${style}`;
      const buf = inRows(tie.pieces);
      const knotBuf = inRows([tie.knot]);
      /* what shows of it: a tie knotted under the leaves lies under them, laid again over it; a bow on them */
      const shows = (i) => buf[i] >= OWNS && !(tie.under && leaf[i] >= OWNS);
      const xy = (i) => [(i % W) + 0.5, Math.floor(i / W) + y0 + 0.5];
      /* no band round the neck: nothing of it above the fold */
      let above = 0;
      for (let i = 0; i < buf.length; i++) if (shows(i) && xy(i)[1] < rollAt(xy(i)[0])) above++;
      if (above) bad.band.push(`${tag}: ${above} px of it show above the collar's fold — round the neck`);
      /* at the bottom of the V, on the middle */
      const knotPts = flatten(tie.knot).flat();
      const [kx, ky] = [colsOf(knotPts), rowsOf(knotPts)];
      if (style === "necktie") {
        const at = ky[0] - meet[1];
        if (at < KNOT_AT_V[0] || at > KNOT_AT_V[1]) bad.v.push(`${tag}: its knot starts ${at.toFixed(1)} units below where the collar's halves meet — not at the bottom of the V`);
        if (Math.abs((kx[0] + kx[1]) / 2 - meet[0]) > 0.5) bad.v.push(`${tag}: its knot ${((kx[0] + kx[1]) / 2 - meet[0]).toFixed(1)} units off the middle`);
        const [kt, , kh] = NECKTIE[bodyKey].knot;
        /* the knot snug: between the leaves every pixel is the tie's, down to where the knot's sides come out from under them */
        const mx = Math.round(meet[0] - 0.5);
        let depth = 0;
        let gaps = 0;
        for (let y = Math.ceil(meet[1] + KNOT_DROP + 1); y < meet[1] + KNOT_DROP + kh; y++) {
          const row = (y - y0) * W;
          let [l, r] = [mx, mx];
          while (l > 0 && leaf[row + l] < OWNS) l--;
          while (r < W - 1 && leaf[row + r] < OWNS) r++;
          let [kl, kr] = [Infinity, -Infinity];
          for (let x = l - 20; x <= r + 20; x++) if (knotBuf[row + x] >= OWNS) [kl, kr] = [Math.min(kl, x), Math.max(kr, x)];
          /* the knot's sides out from under the leaves: below here the leaves part from it, and the shirt shows beside it */
          if (!(kl <= l && kr >= r)) break;
          depth = y - meet[1];
          for (let x = l + 2; x <= r - 2; x++) if (!shows(row + x)) gaps++;
        }
        if (gaps) bad.snug.push(`${tag}: ${gaps} px between the leaves are not the knot's — something shows between it and them`);
        if (depth < 0.25 * kh) bad.snug.push(`${tag}: the knot fills the V between the leaves only ${depth.toFixed(1)} units down, under a quarter of its ${kh}-unit height — not snug`);
        /* the points over its sides: the knot runs on under each leaf */
        const underLeaf = [0, 0];
        for (let i = 0; i < knotBuf.length; i++) if (knotBuf[i] >= OWNS && leaf[i] >= OWNS) underLeaf[xy(i)[0] < meet[0] ? 0 : 1]++;
        if (Math.min(...underLeaf) < 12) bad.points.push(`${tag}: the knot runs under the leaves ${underLeaf[0]} px on the left and ${underLeaf[1]} on the right — the points do not lie over its sides`);
        if (!tie.under) bad.points.push(`${tag}: the necktie is not drawn under the collar's leaves`);
        /* the blade: straight down the middle, widening, never narrowing, to a point */
        const foot = ky[1];
        const widest = NECKTIE[bodyKey].blade[1];
        let last = 0;
        let off = 0;
        let narrows = 0;
        let lowest = -1;
        for (let r = 0; r < h; r++) for (let x = 0; x < W; x++) if (shows(r * W + x)) lowest = Math.max(lowest, r);
        for (let y = Math.ceil(foot + 2); y < fit.to - widest / 2 - 1; y++) {
          const row = (y - y0) * W;
          let [l, r] = [Infinity, -Infinity];
          for (let x = 0; x < W; x++) if (shows(row + x)) [l, r] = [Math.min(l, x), Math.max(r, x)];
          if (l > r) continue;
          off = Math.max(off, Math.abs((l + r + 1) / 2 - meet[0]));
          if (r - l + 1 < last - 1) narrows++;
          last = Math.max(last, r - l + 1);
        }
        if (off > 1) bad.blade.push(`${tag}: the blade runs ${off.toFixed(1)} units off the middle`);
        if (narrows) bad.blade.push(`${tag}: the blade narrows on its way down, at ${narrows} rows`);
        const wide = cm(last);
        const [lo, hi] = bodyKey === "female" ? [4.8, 6.2] : [6.6, 8.2];
        if (wide < lo || wide > hi) bad.blade.push(`${tag}: the blade is ${wide.toFixed(1)} cm at its widest, not ${lo}–${hi}`);
        const under = NECKTIE[bodyKey].blade[0];
        const lean = (Math.atan2((widest - under) / 2, fit.to - widest / 2 - foot) * 180) / Math.PI;
        if (lean > 6) bad.blade.push(`${tag}: the blade widens ${lean.toFixed(1)}° a side — not gently`);
        const tipY = lowest + y0 + 1;
        if (Math.abs(tipY - fit.to) > 1.5) bad.blade.push(`${tag}: the point ends at row ${tipY}, not ${fit.to}, where it reaches`);
        const point = (() => {
          const row = (lowest - 2) * W;
          let n = 0;
          for (let x = 0; x < W; x++) if (shows(row + x)) n++;
          return n;
        })();
        /* a point is a few pixels across there; a blade cut square, its whole width */
        if (point > widest / 3) bad.blade.push(`${tag}: ${point} px wide two rows above its end — it does not end in a point`);
        notes.push(`necktie knot ${(ky[0] - meet[1]).toFixed(0)} under where the halves meet, ${cm(kt).toFixed(1)} cm, snug ${depth.toFixed(0)} units down, under the leaves ${underLeaf.join("/")} px, blade to ${wide.toFixed(1)} cm`);
      } else if (bodyKey === "female") {
        ribbonChecks(`${collar.id}, her bow`, tie, fit);
      } else {
        const all = tie.pieces.flatMap((d) => flatten(d).flat());
        const [x0, x1] = colsOf(all);
        const [ya, yb] = rowsOf(all);
        if (tie.under) bad.bow.push(`${tag}: drawn under the collar's leaves — his bow tie lies on them`);
        if (tie.tailLines || yb > tie.at[1] + BUTTERFLY.wing + 0.5) bad.bow.push(`${tag}: it has tails, or something hangs below its wings`);
        const at = ky[0] - meet[1];
        if (at < KNOT_AT_V[0] || at > KNOT_AT_V[1]) bad.v.push(`${tag}: its knot starts ${at.toFixed(1)} units below where the collar's halves meet — not at the bottom of the V`);
        if (Math.abs((kx[0] + kx[1]) / 2 - meet[0]) > 0.5) bad.v.push(`${tag}: its knot ${((kx[0] + kx[1]) / 2 - meet[0]).toFixed(1)} units off the middle`);
        /* wider than his neck, no wider than his head — the photo bowtieSize — and a classic bow's depth */
        if (!(x1 - x0 > sizes.neck && x1 - x0 <= sizes.head))
          bad.bow.push(`${tag}: ${cm(x1 - x0).toFixed(1)} cm across — not wider than his neck, ${cm(sizes.neck).toFixed(1)} cm, and no wider than his head, ${cm(sizes.head).toFixed(1)}`);
        if (cm(yb - ya) < 4.5 || cm(yb - ya) > 6.5) bad.bow.push(`${tag}: ${cm(yb - ya).toFixed(1)} cm deep — not a classic bow tie's 4.5–6.5`);
        const where = touchesTop(tag, tie, fit, "wings");
        notes.push(`his bow tie ${cm(x1 - x0).toFixed(1)} × ${cm(yb - ya).toFixed(1)} cm (his neck ${cm(sizes.neck).toFixed(1)}, his head ${cm(sizes.head).toFixed(1)}), ${where}, no tails`);
      }
      /* under the jacket, in its opening */
      if (J) {
        let alone = 0;
        let kept = 0;
        let outside = 0;
        for (let i = 0; i < buf.length; i++) {
          if (!shows(i)) continue;
          const [x, y] = [i % W, Math.floor(i / W) + y0];
          const c = y * W + x;
          const knotted = knotBuf[i] >= OWNS;
          if (knotted) alone++;
          const seen = J.shows(c) && J.cloth[c] < 0.5 && lapel[c] < 0.5;
          if (!seen) continue;
          if (knotted) kept++;
          if (y >= J.top && y < J.bottom && !J.inOpening(x, y)) outside++;
        }
        if (kept < 0.8 * alone) bad.jacket.push(`${tag}: under the ${jacketGarment.id} only ${kept} of its knot's ${alone} px show — not in its opening`);
        if (outside) bad.jacket.push(`${tag}: ${outside} px of it show outside the ${jacketGarment.id}'s opening`);
      }
    }
  }

  /* 3. her bow under a Peter Pan: on a top's crew neck, and on every cut of the dress it follows */
  const pp = collars.find((c) => c.gender === bodyKey && isPeterPan(c));
  const dress = wardrobe.find((g) => g.id === "female-dress");
  if (pp && dress) {
    for (const cut of [undefined, ...cutsOf(dress.asset.front).filter((cut) => fits(pp, cut) && NECKLINE_TIED.includes(cut))]) {
      const f = collarTieFit(pp, bodyKey, body, cut);
      ribbonChecks(`her bow under the Peter Pan${cut ? ` on ${cut}` : " on a top"}`, shirtTie("bowtie", bodyKey, f), f);
    }
  }

  /*
    4. How far a necktie reaches: the middle of the waistband it is worn over,
    as each bottom draws its band — the app gives a top the waistband its
    bottom declares; over nothing, the band of what each body arrives in under
    a shirt — and on the dress, the middle of its belt, or its waist seam.
  */
  const reaches = [];
  const bandRows = (bottom) => {
    const mod = CUT_MODULES[bottom.asset.front];
    const cut = mod?.skirtFor ? mod.skirtFor() : mod?.legsFor?.();
    return cut?.band ? rowsOf(flatten(cut.band).flat()) : null;
  };
  const bottoms = wardrobe.filter((g) => g.category === "bottom" && g.gender === bodyKey);
  for (const top of wardrobe.filter((g) => g.category === "top" && (g.ties?.offered ?? []).includes("necktie"))) {
    for (const bottom of bottoms) {
      const rows = bandRows(bottom);
      const band = CUT_MODULES[bottom.asset.front]?.WAISTBAND;
      if (!rows || !band) {
        bad.reach.push(`${top.id} over ${bottom.id}: ${rows ? "no waistband declared" : "no band drawn"} to reach`);
        continue;
      }
      const to = necktieTo(bodyKey, { waistband: band });
      const want = (rows[0] + rows[1]) / 2;
      if (Math.abs(to - want) > 1) bad.reach.push(`${top.id} over ${bottom.id}: its necktie's point at row ${to}, the waistband's middle ${want.toFixed(1)} (${rows.map((y) => y.toFixed(1)).join("–")})`);
      reaches.push(`${bottom.id.replace(/^(fe)?male-/, "")} ${to}`);
    }
    /* over nothing: the band of what each body arrives in under a shirt — her skirt, his trousers */
    const arrives = bottoms.find((g) => g.id === (bodyKey === "female" ? "female-skirt" : "male-trousers"));
    const rows = arrives && bandRows(arrives);
    const to = necktieTo(bodyKey, {});
    if (!rows || Math.abs(to - (rows[0] + rows[1]) / 2) > 1) bad.reach.push(`${top.id} over nothing: its necktie's point at row ${to}, not the middle of ${arrives?.id ?? "a"} waistband`);
  }
  if (dress && bodyKey === "female") {
    const mod = CUT_MODULES[dress.asset.front];
    for (const waist of dress.skirt.waists)
      for (const belt of ["none", ...(dress.belts?.offered ?? []).filter((b) => b !== "none")]) {
        const skirt = { ...mod.DEFAULT_SKIRT, waist };
        /* a half belt has nothing across her front: the tie reaches the seam, as with none */
        const want = belt === "none" || belt === "half" ? mod.seamAt(waist) : mod.beltFor(skirt).mid;
        const to = necktieTo(bodyKey, { skirt, belt });
        if (Math.abs(to - want) > 1) bad.reach.push(`the shirt-dress, ${waist} waist, ${belt === "none" ? "no belt" : `${belt} belt`}: its necktie's point at row ${to}, not ${belt === "none" ? "its waist seam" : "its belt's middle"}, ${want}`);
      }
    reaches.push(`shirt-dress at its seam or belt ${[...new Set(dress.skirt.waists.flatMap((waist) => ["none", "self"].map((belt) => necktieTo(bodyKey, { skirt: { ...mod.DEFAULT_SKIRT, waist }, belt }))))].join("/")}`);
  }
  if (reaches.length) notes.push(`necktie points at the waistband: ${reaches.join(", ")}`);

  const all = Object.values(bad).flat();
  console.log(
    `${all.length ? "HOLE" : "ok  "} ${bodyKey.padEnd(6)} ${`${collar?.id ?? "-"} · ties`.padEnd(28)} ` +
      `ties under a collar: ${offers} garment × cut × collar offers by the rule — a necktie only under a shirt collar, a bow tie under one or her Peter Pan, on ${SHIRTED.filter((id) => wardrobe.some((g) => g.id === id)).join(", ")}; ` +
      `${notes.join("; ")}${all.length ? "" : "; each tie at the bottom of the V, no band showing, each in the jacket's opening"}`
  );
  const LABEL = {
    offer: "offered where it should not be, or not where it should",
    v: "the collar not a V round the neck, or a tie not at its bottom",
    top: "the collar open at the front",
    band: "a tie's band round the neck",
    snug: "a knot not snug between the points",
    points: "the collar's points not where they belong on a tie",
    blade: "the blade not straight, gentle or ending in a point",
    reach: "a necktie not reaching the waistband, the belt or the seam",
    bow: "a bow tie not as the photos",
    jacket: "a tie not in the jacket's opening",
  };
  for (const line of bad.order) console.log(`     ${bodyKey.padEnd(6)} ${line}`);
  for (const [kind, lines] of Object.entries(bad)) {
    if (kind === "order" || !lines.length) continue;
    console.log(`     ${bodyKey.padEnd(6)} ${lines.length} × ${LABEL[kind]}, the first:`);
    for (const line of lines.slice(0, 3)) console.log(`     ${bodyKey.padEnd(6)}   ${line}`);
  }
  return all.length;
}

/** How far a skirt's hem may sit from its length's row, in units. */
const HEM_SLACK = 1;

/**
 * A skirt's hem falls where its length says: the corners where its sides meet
 * the hem both sit on the length's row — see `HEM_AT` in `skirts.ts`.
 *
 * A corner is a point of the outline's edge where, going down, the edge stops
 * running down and turns along the hem: steep on the row above it, shallow on
 * the row below. Each side's is the outermost such point near the bottom. On a
 * skirt that flares that is simply its outermost point there; a pencil's sides
 * lean in, so its outermost point is higher up its side, and not a corner.
 */
function checkHem(bodyKey, label, paths, skirt) {
  const want = HEM_AT[skirt.length];
  const polys = paths.flatMap((d) => flatten(d));
  const pts = polys.flat().filter(([, y]) => y >= want - 30);
  /* the outline's edge on a row, on one side: its outermost crossing there */
  const edge = (y, side) => {
    const xs = crossingsAt(polys, y).flat();
    return xs.length ? (side < 0 ? Math.min(...xs) : Math.max(...xs)) : null;
  };
  const isCorner = ([x, y], side) => {
    const [up, at, down] = [edge(y - 1, side), edge(y, side), edge(y + 1, side)];
    if (up === null || at === null || down === null || Math.abs(x - at) > 0.5) return false;
    return Math.abs(at - up) <= 1 && Math.abs(down - at) > 1;
  };
  const corner = (side, pick) =>
    pts
      .filter((q) => isCorner(q, side))
      .reduce((best, q) => (!best || pick(q[0], best[0]) || (q[0] === best[0] && q[1] > best[1]) ? q : best), null) ?? [NaN, NaN];
  const left = corner(-1, (a, b) => a < b);
  const right = corner(1, (a, b) => a > b);
  const off = Math.max(Math.abs(left[1] - want), Math.abs(right[1] - want));
  const ok = off <= HEM_SLACK;
  console.log(
    `${ok ? "ok  " : "HOLE"} ${bodyKey.padEnd(6)} ${label.padEnd(28)} hem at y ${left[1].toFixed(1)} and ${right[1].toFixed(1)}, ` +
      `its length's row ${want}`
  );
  return ok ? 0 : 1;
}

/** The least a fly's J may stop above the crotch, in centimetres: "a little above" it. */
const FLY_ABOVE_CROTCH = 1;

function checkTrouserDetails(bodyKey, body, profile, wardrobe) {
  let failed = 0;
  const cm = (u) => u * BODY_CANVAS.cmPerUnit;
  /* every pair of trousers in every leg: each cut module's `legsFor` — a leg moves the side seam the pockets meet */
  const pairs = wardrobe.flatMap((garment) =>
    CUT_MODULES[garment.asset.front]?.legsFor
      ? (garment.legs?.offered ?? [null]).map((leg) => ({ garment, leg }))
      : []
  );
  for (const { garment, leg } of pairs) {
    const assetId = garment.asset.front;
    const label = leg && leg !== garment.legs?.default ? `${garment.id} · ${leg}` : garment.id;
    const { fly, pockets, loops } = CUT_MODULES[assetId].legsFor(undefined, leg ?? undefined).details;
    const cloth = rasterize(artPaths(assetId, body, { leg }));
    const on = ([x, y]) => {
      for (let dy = -DETAIL_SLACK; dy <= DETAIL_SLACK; dy++) {
        for (let dx = -DETAIL_SLACK; dx <= DETAIL_SLACK; dx++) {
          const px = Math.round(x) + dx;
          const py = Math.round(y) + dy;
          if (px >= 0 && py >= 0 && px < W && py < H && cloth[py * W + px] >= 0.5) return true;
        }
      }
      return false;
    };

    const loopPaint = rasterize(loops.pieces);
    let loopOut = 0;
    for (let i = 0; i < loopPaint.length; i++) if (loopPaint[i] >= 0.5 && cloth[i] < 0.5) loopOut++;

    const lines = [fly?.stitch, fly?.edge, ...pockets.flatMap((p) => [p.edge, p.stitch])].filter(Boolean);
    const points = lines.flatMap((d) => flatten(d).flat());
    const off = points.filter((p) => !on(p)).length;

    /* each opening's foot, on the side seam: the cloth's own edge on that row */
    const unmet = pockets.filter((p) => {
      const pts = flatten(p.edge).flat();
      const [x, y] = pts[pts.length - 1];
      const row = Math.round(y);
      let lo = W, hi = -1;
      for (let px = 0; px < W; px++) if (cloth[row * W + px] >= 0.5) { lo = Math.min(lo, px); hi = Math.max(hi, px); }
      return Math.min(Math.abs(x - lo), Math.abs(x - hi)) > DETAIL_SLACK + 1;
    }).length;

    const foot = fly ? flatten(fly.stitch).flat().at(-1) : null;
    const above = foot ? cm(profile.crotchY - foot[1]) : null;
    const short = above !== null && above < FLY_ABOVE_CROTCH;

    const bad = loopOut > 0 || off > 0 || unmet > 0 || short;
    if (bad) failed++;
    console.log(
      `${bad ? "OFF " : "ok  "} ${bodyKey.padEnd(6)} ${label.padEnd(26)} ` +
        `details on the cloth: ${loops.pieces.length} loops, ${loopOut} px outside it; ` +
        `${points.length - off}/${points.length} points of the fly and pockets on it; ` +
        `${pockets.length - unmet}/${pockets.length} pockets meet the side seam` +
        (above !== null ? `; the fly stops ${above.toFixed(1)} cm above the crotch` : "")
    );
  }
  return failed;
}

/* --------------------------------------------------------- the layering */

/**
 * A garment under a jacket is inside it — see `Encloses` in
 * `garments/sleeves.ts`. Asked of every outfit the picker allows: each outer
 * garment that holds what is under it, over every garment it can be worn with,
 * in every cut and every sleeve that garment comes in.
 *
 * The renderer hides the inner layer, from the jacket's shoulders to its hem,
 * everywhere outside the jacket's outline with its front closed. This draws
 * that, and then asks what shows: inner cloth with no outer cloth over it,
 * between the shoulders and the hem, is allowed only in the jacket's front
 * opening — the run of open cloth through the centre line on that row — and
 * below its cuffs. Anything else is an inner layer showing outside the outer
 * one, which is exactly what a wrong outline would let through.
 *
 * It also asks three things of the fit. That the jacket's shoulder sits
 * outside the shoulder under it, before any mask: nothing of the inner layer
 * shows past it. That a long inner sleeve shows `REVEAL` below the jacket's
 * cuff, as tailoring does — or nothing at all below a sleeve cut to a long
 * sleeve's own end, an abaya's, which hides it. And that nothing the outfit erases between them is
 * left unpainted once the inner layer is hidden — a sleeve hidden over an arm
 * the jacket does not cover would be a hole.
 */
const LAYER_LEAK = 0;
/** The most an outfit's outline may jump outward from one row to the next across a jacket's hem. */
const HEM_STEP = 2;
/** How much of a long inner sleeve should show below a jacket's: 1 to 1.5 cm, in units. */
const REVEAL = [5, 8.5];
/** Below a sleeve cut as long as it is, none of it. */
const HIDDEN = [0, 0];

/**
 * What an outer garment is checked over in each of its other styles — her
 * abaya closed: the plan's outfits rather than every cut and sleeve of
 * everything again. The dress as it arrives, in long sleeves, as an empire
 * A-line maxi and a mermaid maxi; the blouse and the t-shirt; the skirt as it
 * arrives and as an A-line maxi; the trousers. Nothing worn under it at all
 * is the base layer's check.
 */
const LONG_SLEEVE = { type: "set-in", length: "long" };
const UNDER_EACH_STYLE = {
  "female-dress": [
    {},
    { sleeve: LONG_SLEEVE },
    { sleeve: LONG_SLEEVE, skirt: { shape: "aline", length: "maxi", waist: "empire" } },
    { skirt: { shape: "mermaid", length: "maxi" } },
  ],
  "female-blouse": [{}],
  "female-t-shirt": [{}],
  "female-skirt": [{}, { skirt: { shape: "aline", length: "maxi" } }],
  "female-trousers": [{}, { leg: "wide" }, { leg: "palazzo" }, { leg: "flare" }],
};

/** Every sleeve a garment can be cut with, its cuffs included; `[null]` for one that has no choice. */
function sleeveChoicesOf(garment, bodyKey) {
  if (!garment.sleeves) return [null];
  const out = [];
  for (const type of garment.sleeves.types) {
    if (!SLEEVE_KINDS[type].bodies.includes(bodyKey)) continue;
    for (const length of garment.sleeves.lengths ?? ["sleeveless", ...SLEEVE_KIT.typeLengths(type, garment.sleeves.more)]) {
      const cuffs = SLEEVE_KIT.cuffsOffered(garment.sleeves.cuffs, { type, length });
      for (const cuff of cuffs.length > 0 ? cuffs : [null]) {
        out.push(cuff ? { type, length, cuff } : { type, length });
      }
    }
  }
  return out;
}

/** What an outer garment holds inside it, read out of its drawing — or out of its cut, for one drafted in a module, as it is worn. */
function enclosesOf(assetId, body, choice = {}) {
  if (CUT_MODULES[assetId]) return CUT_MODULES[assetId].enclosesFor?.(choice) ?? CUT_MODULES[assetId].encloses ?? null;
  for (const v of artTable(assetId, body).values()) {
    if (v && typeof v === "object" && v.encloses && Array.isArray(v.encloses.envelope)) return v.encloses;
  }
  return null;
}

/** The picker's rule: two garments conflict if they share a layer or one rules the other out. */
const conflicts = (a, b) =>
  a.id === b.id || a.layer === b.layer || a.incompatibleWith.includes(b.id) || b.incompatibleWith.includes(a.id);

/**
 * A jacket as what it holds: its cloth, the envelope and windows an inner
 * layer shows through, the rows it holds that layer over, and each row's
 * front opening. `null` for an outer garment that holds nothing.
 */
function jacketOf(outer, body, front = null, sleeve = null) {
  const enc = enclosesOf(outer.asset.front, body, { front: front ?? undefined, sleeve: sleeve ?? undefined });
  if (!enc) return null;
  const open = (v) => v < 0.5;
  const cloth = rasterize(artPaths(outer.asset.front, body, { front, sleeve }));
  const inside = rasterize(enc.envelope);
  const windows = rasterize(enc.windows);
  const [top, bottom] = [Math.ceil(enc.band[0]), Math.floor(enc.band[1])];
  /*
    Each row's front opening: the run through the centre line that is within
    the jacket and open in its cloth — or, where the fronts lap there,
    through a pixel either side of it, which is the opening's tip at the
    button. Within it: the neck hole is not the opening, and cloth missing
    beside the neck, joined to the hole, is not either.
  */
  const gap = new Float32Array(W * H);
  for (let i = 0; i < gap.length; i++) gap[i] = inside[i] >= 0.5 && open(cloth[i]) ? 1 : 0;
  const opening = [];
  for (let y = top; y < bottom; y++) {
    opening[y] = [W / 2, W / 2 - 1, W / 2 + 1, W / 2 - 2, W / 2 + 2]
      .map((x) => runAt(gap, y, x, (v) => v > 0.5))
      .find((r) => r !== null) ?? null;
  }
  const inOpening = (x, y) => {
    const r = opening[y];
    return r !== null && r !== undefined && x >= r[0] && x <= r[1];
  };
  /* whether what is worn inside shows at a pixel — the stage's mask: outside the band, or within the jacket */
  const shows = (i) => {
    const y = Math.floor(i / W);
    return y < top || y >= bottom || inside[i] >= 0.5 || windows[i] >= 0.5;
  };
  /*
    Where its envelope and its cloth part by less than a pixel: a pixel on the
    envelope's own edge — in it, and the next one out is not — with its cloth
    the next one in. The two are drawn as different outlines of the same edge,
    and rasterised, one can take a pixel the other leaves: a notch, not
    something worn under it showing.
  */
  const fringe = (x, y) => {
    const i = y * W + x;
    const inward = x < W / 2 ? 1 : -1;
    return inside[i] >= 0.5 && inside[i - inward] < 0.5 && !open(cloth[i + inward]);
  };
  return { enc, cloth, inside, windows, top, bottom, opening, inOpening, shows, gap, fringe };
}

/**
 * The neck where it is narrowest, and its middle: the throat. Not the canvas's
 * centre line — the photographs are registered on the trunk, and her head sits
 * three units left of it. Below, the neck flares into the shoulders; this is
 * the column it rises in, and what lies outside it is beside the neck.
 */
function neckColumn(profile) {
  let best = null;
  for (let y = 0; y < H; y++) {
    const l = edgeAt(profile.neckLeft, y);
    const r = edgeAt(profile.neckRight, y);
    if (l === null || r === null) continue;
    if (!best || r - l < best.right - best.left) best = { left: l, right: r };
  }
  return { ...best, throat: (best.left + best.right) / 2, foot: edgeEnd(profile.neckLeft) };
}

/**
 * Does what is worn under a jacket or an abaya show beside the neck as much
 * on one side as on the other?
 *
 * Its neckline is cut to the throat, and whatever is worn under it shows in
 * that opening: so the opening, beside the neck, has to reach as far on the
 * left as on the right, measured from the throat. It is the opening that is
 * measured, not what fills it: a one-shoulder or a wrap under it fills its
 * two sides differently, and may. A front cut by mirroring the other about the
 * canvas's centre line instead stood six units off her neck on one side, and
 * the dress under it showed there.
 *
 * Read in each row from its neck points to the foot of the neck: the run of it
 * that would show what is under it through the throat, and how far that
 * reaches past the neck's column on each side.
 */
function besideNeck(jacket, profile) {
  const neck = neckColumn(profile);
  const x = Math.round(neck.throat);
  let left = 0;
  let right = 0;
  let skew = 0;
  let at = null;
  for (let y = jacket.top; y <= Math.min(neck.foot, jacket.bottom - 1); y++) {
    const r = runAt(jacket.gap, y, x, (v) => v > 0.5);
    if (r === null) continue;
    const [l, h] = [Math.max(0, neck.left - r[0]), Math.max(0, r[1] + 1 - neck.right)];
    left = Math.max(left, l);
    right = Math.max(right, h);
    if (Math.abs(l - h) > skew) {
      skew = Math.abs(l - h);
      at = y;
    }
  }
  return { left, right, skew, at, rows: [jacket.top, Math.min(neck.foot, jacket.bottom - 1)] };
}

function checkLayering(bodyKey, body, cover, wardrobe) {
  let failed = 0;
  const profile = profileFor(bodyKey);
  const solid = (v) => v >= 0.5;

  /*
    Each outer garment in each way it is worn — her abaya open and closed,
    with each of its sleeves — the way it arrives first.
  */
  const holders = wardrobe.flatMap((outer) => {
    const fronts = outer.fronts ? [outer.fronts.default, ...outer.fronts.offered.filter((f) => f !== outer.fronts.default)] : [null];
    const own = outer.sleeves?.default;
    const sleeves =
      own && CUT_MODULES[outer.asset.front]
        ? [own, ...sleeveChoicesOf(outer, bodyKey).filter((c) => c.type !== own.type || c.length !== own.length)]
        : [null];
    return fronts
      .flatMap((front) => sleeves.map((sleeve) => ({ outer, front, sleeve })))
      .map((h, k) => ({ ...h, first: k === 0 }));
  });
  for (const { outer, front, sleeve, first } of holders) {
    const jacket = jacketOf(outer, body, front, sleeve);
    if (!jacket) continue;
    const name = [
      outer.id,
      front && front !== outer.fronts.default ? front : null,
      sleeve && sleeve.type !== outer.sleeves.default.type ? (outer.sleeves.names?.[sleeve.type]?.en ?? sleeve.type).toLowerCase() : null,
    ]
      .filter(Boolean)
      .join(" · ");
    const { enc, cloth: outerCloth, inside, windows, top, bottom, inOpening, fringe } = jacket;
    const shoulderTo = top + 40;
    /*
      Beside the neck, where an outer garment's corners are trimmed — see
      `Encloses.neck` — from the band's top down to the foot of the neck: what
      stands above its shoulder line there and is cut away by its envelope is
      hidden, as a puffed crown is under its own; anywhere else it is a
      shoulder the outer garment does not sit outside of.
    */
    const neckFoot = neckColumn(profile).foot;
    const hiddenByNeck = (x, y, i) =>
      enc.neck !== undefined && y <= neckFoot && x >= enc.neck[0] && x <= enc.neck[1] && !solid(inside[i]) && !solid(windows[i]);

    /* beside the neck, where what is worn under it shows: as far on one side as on the other, from the throat */
    const neck = besideNeck(jacket, profile);
    const lopsided = neck.skew > MAX_LOPSIDED;
    if (lopsided) failed++;
    console.log(
      `${lopsided ? "HOLE" : "ok  "} ${bodyKey.padEnd(6)} ${`${name} beside the neck`.padEnd(38)} ` +
        `y ${neck.rows[0]}–${neck.rows[1]}: its opening reaches ${neck.left.toFixed(1)} units past the neck on the left ` +
        `and ${neck.right.toFixed(1)} on the right, from the throat; sides within ${neck.skew.toFixed(1)}` +
        (lopsided ? ` — at y ${neck.at}, its neckline is not cut to the throat` : "")
    );

    /*
      Closed, it shows what is under it in its neckline and nowhere else down
      its front: from the foot of the neck to its hem, no opening at all — a
      closed front that parted would show the dress through it, and every rule
      below would read the parting as its opening.
    */
    if (front === "closed") {
      const foot = neckColumn(profile).foot;
      const open = [];
      for (let y = foot; y < bottom; y++) if (jacket.opening[y]) open.push(y);
      if (open.length) failed++;
      console.log(
        `${open.length ? "HOLE" : "ok  "} ${bodyKey.padEnd(6)} ${`${name} shut`.padEnd(38)} ` +
          (open.length
            ? `open down its front on ${open.length} rows, y ${open[0]}–${open[open.length - 1]}: what is under it shows there`
            : `y ${foot}–${bottom}: nothing of what is under it shows down its front, below its neckline`)
      );
    }

    for (const inner of wardrobe) {
      if (inner.layer === "outer" || conflicts(inner, outer)) continue;
      const cuts = cutsOf(inner.asset.front);
      /* at the waist its skirt arrives with, then each other: every sleeve, every cut, every other length */
      const ownWaist = inner.skirt?.default.waist;
      /* and above the bust under what may be worn over it there — an abaya, not a jacket: see `YOKE_OVER` */
      const yokeUnder = Boolean(inner.skirt?.yoke) && YOKE_OVER.includes(outer.id);
      const every = [null, ...(inner.skirt?.waists ?? []).filter((w) => w !== ownWaist), ...(yokeUnder ? UNDERARM_WAISTS : [])].flatMap((waist) => {
        const base = waist ? { ...inner.skirt.default, waist } : null;
        /* above the bust or in one piece, only the cuts and sleeves that take it — see `yokeFits` — and in one piece the shapes */
        const cutsAt = fromUnderarm(waist) ? cuts.filter((c) => cutsAtWaist(waist).includes(c)) : cuts;
        const sleevesAt = sleeveChoicesOf(inner, bodyKey).filter((sleeve) => !fromUnderarm(waist) || underarmFits(waist, cutsAt[0], sleeve));
        return [
          ...sleevesAt.map((sleeve) => ({ cut: cutsAt[0] ?? null, sleeve, skirt: base })),
          ...cutsAt.slice(1).map((cut) => ({ cut, sleeve: null, skirt: base })),
          ...(inner.skirt?.lengths ?? [])
            .filter((length) => length !== inner.skirt.default.length)
            .map((length) => ({ cut: cutsAt[0] ?? null, sleeve: null, skirt: { ...(base ?? inner.skirt.default), length } })),
          /* every other shape, at every length */
          ...shapesAt(waist, inner.skirt?.shapes ?? [])
            .filter((shape) => shape !== inner.skirt.default.shape)
            .flatMap((shape) =>
              shapeLengths(shape, inner.skirt.lengths).map((length) => ({ cut: cutsAt[0] ?? null, sleeve: null, skirt: { ...(base ?? inner.skirt.default), shape, length } }))
            ),
          /* every other leg a pair of trousers is cut to */
          ...(inner.legs?.offered ?? [])
            .filter((leg) => !waist && leg !== inner.legs.default)
            .map((leg) => ({ cut: cuts[0] ?? null, sleeve: null, skirt: null, leg })),
          /* and every sleeve on a shape wide enough to reach her arms, where a skirt may show beside a cuff */
          ...shapesAt(waist, inner.skirt?.shapes ?? [])
            .filter((shape) => besideArms({ shape, length: inner.skirt.default.length }))
            .flatMap((shape) =>
              sleevesAt.map((sleeve) => ({ cut: cutsAt[0] ?? null, sleeve, skirt: { ...(base ?? inner.skirt.default), shape } }))
            ),
        ];
      });
      /* in each other way it is worn, over the plan's outfits — see `UNDER_EACH_STYLE` */
      const variants = first
        ? every
        : (UNDER_EACH_STYLE[inner.id] ?? []).map((c) => ({
            cut: cuts[0] ?? null,
            sleeve: c.sleeve ?? null,
            skirt: c.skirt ? { ...inner.skirt.default, ...c.skirt } : null,
            leg: c.leg ?? null,
          }));
      if (variants.length === 0) continue;
      let leak = 0;
      let shoulder = 0;
      let step = 0;
      let stepAt = "";
      /* a loose sleeve's crown is its own business: it rises past the shoulder on purpose */
      let looseShoulder = 0;
      /* and so is what an outer garment's trimmed corners leave above them beside the neck, hidden by its envelope */
      let neckShoulder = 0;
      let holes = 0;
      let worst = "";
      const reveals = [];
      const looseReveals = [];
      for (const { cut, sleeve, skirt, leg = null } of variants) {
        const cloth = rasterize(artPaths(inner.asset.front, body, { cut, sleeve, skirt, inside: enc.hem, leg }));
        /*
          The shoulder the layer sits outside of: the cut it was drafted against,
          the one a collar is sewn to. A bare crew's or V's corner, on the neck's
          own point, stands a little above an abaya's shoulder there — hidden
          under it, as everything of the dress outside it is from its shoulders
          down: what shows is held to the cut as drawn, below.
        */
        const drafted = rasterize(artPaths(inner.asset.front, body, { cut, sleeve, skirt, inside: enc.hem, leg, asDrafted: true }));
        /* the skirt alone, as it comes out from under the hem: one wide enough shows beside the cuff, and is not the sleeve */
        const style = CUT_MODULES[inner.asset.front]?.skirtFor && inner.skirt ? (skirt ?? inner.skirt.default) : null;
        const skirtCloth = style ? rasterize([CUT_MODULES[inner.asset.front].skirtFor(enc.hem, style).path]) : null;
        const empty = drawn(bodyKey, `${inner.id} under ${outer.id}`, cloth);
        failed += empty;
        if (empty) continue;
        const visible = new Float32Array(W * H);
        let l = 0;
        let s = 0;
        let sNeck = 0;
        for (let y = 0; y < H; y++) {
          for (let x = 0; x < W; x++) {
            const i = y * W + x;
            const drawnHere = solid(cloth[i]);
            const draftedHere = solid(drafted[i]);
            if (!drawnHere && !draftedHere) continue;
            const banded = y >= top && y < bottom;
            const past = banded && !solid(outerCloth[i]) && !inOpening(x, y);
            /* before the mask: a shoulder the jacket does not sit outside of — but beside the neck under trimmed corners, hidden */
            if (past && y < shoulderTo && draftedHere) {
              if (hiddenByNeck(x, y, i)) sNeck++;
              else s++;
            }
            if (!drawnHere) continue;
            const shown = !banded || solid(inside[i]) || solid(windows[i]);
            if (shown) visible[i] = 1;
            if (past && shown && !solid(windows[i]) && !fringe(x, y)) l++;
          }
        }
        /*
          How far a long inner sleeve shows below the jacket's cuff, on the left
          arm — read only over the arm, and never off the skirt, so a skirt
          beside the hand, or one wide enough to show in the cuff's window, is
          not taken for a sleeve. The loose sleeves are reported but not held to
          it: a bell's hem dips by design.
        */
        if (sleeve?.length === "long") {
          let rows = 0;
          for (let y = Math.ceil(enc.cuff); y < bottom; y++) {
            let any = false;
            const reach = Math.min(W / 2 - 40, (edgeAt(profile.armInner, y) ?? W / 2) + 3);
            for (let x = 0; x < reach && !any; x++) {
              const i = y * W + x;
              any = visible[i] > 0 && solid(windows[i]) && !solid(outerCloth[i]) && !(skirtCloth && solid(skirtCloth[i]));
            }
            if (any) rows++;
          }
          (LOOSE_SLEEVES.includes(sleeve.type) ? looseReveals : reveals).push(rows);
        }
        /* and what the outfit erases, painted by the jacket or by what still shows of the inner layer */
        const bares = cut ? (NECKLINE_BARES[cut] ?? []) : [];
        const own = ownCoverage(inner, skirt ?? undefined).filter((z) => !bares.includes(z));
        const sleeved = inner.sleeves && (cut === null || NECKLINE_SLEEVES[cut] === "both");
        const coverage = [
          ...new Set([...(sleeved ? sleeveCoverage(bodyKey, own, sleeve ?? inner.sleeves.default) : own), ...outer.coverage]),
        ];
        const h = countHoles(cover, erasedZones(body, coverage), [outerCloth, visible], null).holes;
        /*
          No step at the jacket's hem: row by row across it, the outfit's outline
          on each side may not jump outward — a garment coming out from under
          the hem wider than it was a shelf with square corners.
        */
        const edges = [];
        for (let y = Math.floor(enc.hem.y) - 8; y <= Math.ceil(enc.hem.y) + 16; y++) {
          let lo = null;
          let hi = null;
          for (let x = 60; x < W - 60; x++) {
            const i = y * W + x;
            if (solid(outerCloth[i]) || visible[i] > 0) {
              if (lo === null) lo = x;
              hi = x;
            }
          }
          edges.push([lo, hi]);
        }
        let st = 0;
        for (let r = 1; r < edges.length; r++) {
          const [l0, h0] = edges[r - 1];
          const [l1, h1] = edges[r];
          if (l0 !== null && l1 !== null) st = Math.max(st, l0 - l1);
          if (h0 !== null && h1 !== null) st = Math.max(st, h1 - h0);
        }
        const label = `${cut ?? ""}${sleeve ? ` ${sleeve.type} ${sleeve.length}${sleeve.cuff ? ` ${sleeve.cuff} cuff` : ""}` : ""}`.trim();
        if (st > step) stepAt = label || "as it arrives";
        step = Math.max(step, st);
        const loose = sleeve && LOOSE_SLEEVES.includes(sleeve.type);
        if (l > leak || (!loose && s > shoulder) || h > holes) worst = label || "as it arrives";
        leak = Math.max(leak, l);
        if (loose) looseShoulder = Math.max(looseShoulder, s);
        else shoulder = Math.max(shoulder, s);
        neckShoulder = Math.max(neckShoulder, sNeck);
        holes = Math.max(holes, h);
      }
      const reveal = reveals.length ? [Math.min(...reveals), Math.max(...reveals)] : null;
      /* a jacket's sleeve is cut short of a long one, which shows below it; one cut to a long sleeve's own end hides it */
      const want = enc.cuff < SLEEVE_KIT.hemRow(bodyKey, { type: "set-in", length: "long" }) ? REVEAL : HIDDEN;
      const badReveal = reveal !== null && (reveal[0] < want[0] || reveal[1] > want[1]);
      const bad = leak > LAYER_LEAK || shoulder > LAYER_LEAK || holes > 40 || badReveal || step > HEM_STEP;
      if (bad) failed++;
      const cm = (u) => (u * BODY_CANVAS.cmPerUnit).toFixed(1);
      console.log(
        `${bad ? "HOLE" : "ok  "} ${bodyKey.padEnd(6)} ${`${name} over ${inner.id}`.padEnd(38)} ` +
          `${String(variants.length).padStart(2)} cuts and sleeves: ${leak} px outside, ` +
          `${shoulder} px past its shoulder${looseShoulder ? ` (a puffed crown ${looseShoulder} px, hidden)` : ""}` +
          `${neckShoulder ? ` (beside the neck ${neckShoulder} px, hidden)` : ""}, ${holes} px uncovered, ` +
          `a ${step} px step at its hem${step > HEM_STEP ? ` (${stepAt})` : ""}` +
          (reveal ? `, a long sleeve shows ${cm(reveal[0])}–${cm(reveal[1])} cm below the cuff` : "") +
          (looseReveals.length ? ` (a loose one ${cm(Math.max(...looseReveals))} at most)` : "") +
          (bad && worst ? `  — worst: ${worst}` : "")
      );
    }
  }
  return failed;
}

/**
 * How far a skirt may show past a top over it in a row above the top's hem, in
 * pixels. Their sides lie together at her waist, which rounds to a pixel; and
 * a skirt's outline rounds its top right corner a unit or two wider than its
 * left, under its band — `column`'s outline ends on its first point again, so
 * the two corners take different tangents. That is the skirt as approved, on
 * its own as much as under a top.
 */
const UNDER_TOP_SLACK = 2;

/**
 * Does a skirt show past a top worn over it?
 *
 * A top lies over a skirt as a jacket does — see `tucked`: above the top's
 * hem the skirt lies inside its side, and it comes out from under the hem no
 * wider than the top there, flaring from there to its own hem. A circle skirt
 * cut to its own width stood out beside a fitted blouse's waist.
 *
 * Every top that can be worn over a skirt, with each of its sleeves' sides,
 * over every shape at every length: in each row above the top's hem corner,
 * how much of the skirt shows past the top, at either side — in the gap under
 * an arm too, so each side is read with the first sleeve that has it, the
 * least sleeve there is; and across the hem, no step out in the outline of
 * the two. A top with no `COVER` would leave the skirt at its own width
 * under it, and fails.
 */
function checkUnderTops(bodyKey, body, wardrobe) {
  let failed = 0;
  const solid = (v) => v >= 0.5;
  const bottoms = wardrobe.filter((g) => g.skirt && g.layer === "bottom" && CUT_MODULES[g.asset.front]);
  const tops = wardrobe.filter((g) => g.category === "top");
  for (const bottom of bottoms) {
    for (const top of tops) {
      if (conflicts(top, bottom)) continue;
      const name = `${top.id} over ${bottom.id}`;
      const table = artTable(top.asset.front, body);
      const coverFn = table.get("COVER");
      if (typeof coverFn !== "function") {
        failed++;
        console.log(`HOLE ${bodyKey.padEnd(6)} ${name.padEnd(38)} has no COVER: a skirt under it is drawn at its own width`);
        continue;
      }
      /* each side once, with the first sleeve that has it */
      const covers = new Map();
      for (const sleeve of sleeveChoicesOf(top, bodyKey)) {
        const c = coverFn(sleeve);
        const key = JSON.stringify([c.y, c.x, c.side]);
        if (!covers.has(key)) covers.set(key, { c, sleeve });
      }
      let showing = 0;
      let step = 0;
      let drawnIn = 0;
      let styles = 0;
      let worst = "";
      for (const { c, sleeve } of covers.values()) {
        const topCloth = rasterize(artPaths(top.asset.front, body, { sleeve }));
        const topBody = rasterize([table.get("CLOTH")(sleeve, false)[0]]);
        const hemRow = Math.floor(c.y);
        for (const shape of bottom.skirt.shapes) {
          for (const length of shapeLengths(shape, bottom.skirt.lengths)) {
            const style = { ...bottom.skirt.default, shape, length };
            /* its own outline: its band is shading laid inside it, so the outline is all of it that can show */
            const mod = CUT_MODULES[bottom.asset.front];
            const cloth = rasterize([mod.skirtFor(undefined, style, c).path]);
            const own = rasterize([mod.skirtFor(undefined, style).path]);
            styles++;
            const label = `${shape} ${length}, ${sleeve ? `${sleeve.type} ${sleeve.length}` : "as it arrives"}`;
            /* above the hem: what of it shows past the top, in the worse half of each row */
            let most = 0;
            for (let y = 0; y < hemRow; y++) {
              let l = 0;
              let r = 0;
              for (let x = 0; x < W; x++) {
                const i = y * W + x;
                if (solid(cloth[i]) && !solid(topCloth[i])) x < W / 2 ? l++ : r++;
              }
              most = Math.max(most, l, r);
            }
            if (most > showing) worst = label;
            showing = Math.max(showing, most);
            /* across the hem: the run through the middle, of the top's body and the skirt, never stepping out */
            let prev = null;
            for (let y = hemRow - 8; y <= hemRow + 16; y++) {
              const on = (x) => solid(topBody[y * W + x]) || solid(cloth[y * W + x]);
              let [lo, hi] = [W / 2, W / 2];
              while (lo > 0 && on(lo - 1)) lo--;
              while (hi < W - 1 && on(hi + 1)) hi++;
              const run = on(W / 2) ? [lo, hi] : null;
              if (run && prev) {
                const st = Math.max(prev[0] - run[0], run[1] - prev[1]);
                if (st > step) {
                  step = st;
                  if (st > HEM_STEP) worst = label;
                }
              }
              prev = run;
            }
            /* how far it was drawn in, where it comes out */
            const edge = (g) => {
              for (let x = 0; x < W / 2; x++) if (solid(g[(hemRow + 1) * W + x])) return x;
              return null;
            };
            const [a, b] = [edge(own), edge(cloth)];
            if (a !== null && b !== null) drawnIn = Math.max(drawnIn, b - a);
          }
        }
      }
      const bad = showing > UNDER_TOP_SLACK || step > HEM_STEP;
      if (bad) failed++;
      console.log(
        `${bad ? "HOLE" : "ok  "} ${bodyKey.padEnd(6)} ${name.padEnd(38)} ` +
          `${String(styles).padStart(3)} styles over ${covers.size} sides: shows ${showing} px past it in a row above its hem at most, ` +
          `a ${step} px step at its hem, drawn in up to ${drawnIn} px where it comes out` +
          (bad ? `  — worst: ${worst}` : "")
      );
    }
  }
  return failed;
}

/*
  ------------------------------------------------------------ the base layer

  What each mannequin wears under everything — see `garments/baseLayer.ts`.
  Imported for real, like the fit kit, so this measures the pieces the stage
  draws, and asks the stage's own rule which of them an outfit shows.
*/
const BASE = await import(src("src/lib/garments/baseLayer.ts"));
const { BUST, BAND_FOOT_Y, standOpenEdges, splitHalfAt } = await import(src("src/lib/garments/art/female/yoke.ts"));

/** How far round each apex her chest is held to be covered: 3 cm. */
const CHEST_RADIUS = 16;
/**
 * A hem turns up into its garment's side in a curve, and over the last rows
 * of the turn what is under it shows beside it: the shorts at a shirt's
 * rounded corner. A sliver up the side runs further than this.
 */
const HEM_TURN = 4;

/**
 * The base layer, in every outfit the picker allows.
 *
 * An outfit is any pick of at most one garment a layer that the picker lets
 * stand together, each garment in every neckline cut it has. In each:
 *
 *   - the rule, as it was asked for: the tank only with no top or dress on,
 *     the shorts only with no bottom or dress on. Written out here, and the
 *     stage's `baseLayer` held to it;
 *   - inside a jacket, nothing of it shows but in the jacket's front opening,
 *     and the shorts below the jacket's hem;
 *   - nothing of it shows in a row that a garment worn over it closes all the
 *     way across the body — a waistband over the tank, a top over the shorts
 *     above its hem. Anything showing there is a sliver beside that garment,
 *     or a glimpse through it;
 *   - and her bust, and both bodies' hips, are never bare: covered by what is
 *     worn, as it is drawn, or by what shows of the base layer.
 *
 * Sleeves are left as each garment arrives in them, and collars are not
 * drawn: neither reaches anything measured here.
 */
function checkBaseLayer(bodyKey, body, cover, wardrobe) {
  const solid = (v) => v >= 0.5;
  const profile = profileFor(bodyKey);
  const female = bodyKey === "female";
  const N = W * H;

  /* where a set of pixels lies, as the other checks report it */
  const span = (px) => {
    const xs = px.map((i) => i % W);
    const ys = px.map((i) => Math.floor(i / W));
    return `x ${Math.min(...xs)}–${Math.max(...xs)}, y ${Math.min(...ys)}–${Math.max(...ys)}`;
  };

  const own = BASE.BASE_PIECES[bodyKey];
  const pieceCloth = { shorts: rasterize(own.shorts.shapes), tank: own.tank ? rasterize(own.tank.shapes) : null };

  /*
    A hand or forearm hangs in front of the clothes — where nothing worn
    covers it — and what it hides is neither bare nor showing. The regions
    below leave out wherever one can hang; what shows is asked per outfit.
  */
  const overlay = body.overlay.map((z) => zoneMask(body, z));
  const inFront = (i) => overlay.some((m) => m[i] > 0);
  const frontFor = (outfit) => {
    const covered = new Set();
    for (const { garment, cut } of outfit) {
      const bares = cut ? (NECKLINE_BARES[cut] ?? []) : [];
      const own = ownCoverage(garment).filter((z) => !bares.includes(z));
      const sleeved = garment.sleeves && (cut === null || NECKLINE_SLEEVES[cut] === "both");
      for (const z of sleeved ? sleeveCoverage(bodyKey, own, garment.sleeves.default) : own) covered.add(z);
    }
    const masks = body.overlay.filter((z) => !covered.has(z)).map((z) => zoneMask(body, z));
    return (i) => masks.some((m) => m[i] > 0);
  };

  /*
    The trunk, row by row, from the armpit down: between the body's own edges,
    so an arm hanging beside it is no part of it. Below the crotch it is the
    two legs, and the gap between them is not body.
  */
  const trunk = new Map();
  for (let y = profile.armpitY; y <= edgeEnd(profile.legOuter); y++) {
    const l = y < profile.crotchY ? edgeAt(profile.torso, y) : edgeAt(profile.legOuter, y);
    if (l === null) continue;
    const xs = [];
    for (let x = Math.ceil(l); x <= Math.floor(W - l); x++) if (solid(cover[y * W + x])) xs.push(x);
    if (xs.length > 0) trunk.set(y, xs);
  }

  /* her bust, a disc round each apex; and the hips, the body's own hip zone on the trunk */
  const chest = [];
  if (female) {
    for (const [cx, cy] of BUST.points) {
      for (let y = Math.floor(cy - CHEST_RADIUS); y <= Math.ceil(cy + CHEST_RADIUS); y++) {
        for (let x = Math.floor(cx - CHEST_RADIUS); x <= Math.ceil(cx + CHEST_RADIUS); x++) {
          const i = y * W + x;
          if (Math.hypot(x - cx, y - cy) <= CHEST_RADIUS && solid(cover[i]) && !inFront(i)) chest.push(i);
        }
      }
    }
  }
  const hipZone = zoneMask(body, "hip");
  const hips = [];
  for (const [y, xs] of trunk) {
    for (const x of xs) if (solid(hipZone[y * W + x]) && !inFront(y * W + x)) hips.push(y * W + x);
  }

  /* every outfit the picker allows: at most one garment a layer, none ruling another out… */
  let picks = [[]];
  for (const layer of LAYER_ORDER) {
    const choices = wardrobe.filter((g) => g.layer === layer);
    picks = picks.flatMap((p) => [p, ...choices.filter((g) => p.every((h) => !conflicts(g, h))).map((g) => [...p, g])]);
  }
  /* …each garment in every cut it has, and a robe open and closed, innermost first */
  const outfits = picks.map((pick) =>
    pick.reduce(
      (acc, garment) => {
        const cuts = cutsOf(garment.asset.front);
        const fronts = garment.fronts?.offered ?? [null];
        return acc.flatMap((o) =>
          (cuts.length > 0 ? cuts : [null]).flatMap((cut) => fronts.map((front) => [...o, { garment, cut, front }]))
        );
      },
      [[]]
    )
  );

  /*
    What the stage draws of an outfit: a garment every zone of which a layer
    over it covers is not drawn — `visibleStack`, asked of the record's
    coverage less what its cut bares.
  */
  const drawnOf = (outfit) => {
    const above = new Set();
    const out = [];
    for (let k = outfit.length - 1; k >= 0; k--) {
      const { garment, cut } = outfit[k];
      const bares = cut ? (NECKLINE_BARES[cut] ?? []) : [];
      const coverage = ownCoverage(garment).filter((z) => !bares.includes(z));
      if (!(coverage.length > 0 && coverage.every((z) => above.has(z)))) out.unshift(outfit[k]);
      for (const z of coverage) above.add(z);
    }
    return out;
  };

  const clothCache = new Map();
  const clothOf = (garment, cut, inside, front = null) => {
    const key = `${garment.id}|${cut ?? ""}|${inside ? "inside" : ""}|${front ?? ""}`;
    if (!clothCache.has(key)) clothCache.set(key, rasterize(artPaths(garment.asset.front, body, { cut, inside, front })));
    return clothCache.get(key);
  };
  const jacketCache = new Map();
  const jacketFor = (garment, front = null) => {
    const key = `${garment.id}|${front ?? ""}`;
    if (!jacketCache.has(key)) jacketCache.set(key, jacketOf(garment, body, front));
    return jacketCache.get(key);
  };

  let failed = 0;
  let tried = 0;
  for (const variants of outfits) {
    const ids = variants[0].map(({ garment }) => garment.id);
    const label = ids.length > 0 ? ids.join(" + ") : "nothing worn";
    const worst = { rule: "", outside: 0, closed: 0, chest: 0, hips: 0, at: "" };
    let shownKinds = [];
    for (const outfit of variants) {
      tried++;
      const categories = outfit.map(({ garment }) => garment.category);
      /* the rule, as asked */
      const wants = [
        ...(!categories.some((c) => c === "bottom" || c === "dress") ? ["shorts"] : []),
        ...(female && !categories.some((c) => c === "top" || c === "dress") ? ["tank"] : []),
      ];
      const kinds = BASE.baseLayer(bodyKey, categories).map((p) => p.kind);
      if (kinds.join() !== wants.join()) worst.rule = `draws ${kinds.join(", ") || "none"}, the rule says ${wants.join(", ") || "none"}`;
      shownKinds = kinds;

      /* as drawn: each garment inside every jacket over it, shown only where that jacket shows it */
      const drawn = drawnOf(outfit);
      const holders = drawn.map(({ garment, front }, k) => ({ k, J: jacketFor(garment, front) })).filter(({ J }) => J);
      const shownIn = (k, i) => holders.every((h) => h.k <= k || h.J.shows(i));
      const layers = drawn.map(({ garment, cut, front }, k) => ({
        garment,
        front,
        cloth: clothOf(garment, cut, holders.find((h) => h.k > k)?.J.enc.hem ?? null, front),
        k,
      }));
      const clothShown = new Uint8Array(N);
      for (const { cloth, k } of layers) {
        for (let i = 0; i < N; i++) if (!clothShown[i] && solid(cloth[i]) && shownIn(k, i)) clothShown[i] = 1;
      }
      /* and the base layer under it all, inside every jacket, and behind a bare hand */
      const front = frontFor(outfit);
      const baseShown = new Uint8Array(N);
      const kindAt = new Map();
      for (const kind of kinds) {
        const c = pieceCloth[kind];
        for (let i = 0; i < N; i++) {
          if (!baseShown[i] && solid(c[i]) && !clothShown[i] && shownIn(-1, i) && !front(i)) {
            baseShown[i] = 1;
            kindAt.set(i, kind);
          }
        }
      }

      /* inside a jacket: only in its opening — and the shorts below its hem */
      const outside = new Set();
      for (const { J } of holders) {
        for (const [i, kind] of kindAt) {
          const y = Math.floor(i / W);
          const below = y >= J.bottom && kind === "shorts";
          if (!below && !(y >= J.top && y < J.bottom && J.inOpening(i % W, y))) outside.add(i);
        }
      }
      /* nothing in a row a garment over it closes across the body */
      const peeks = new Set();
      for (const { garment, cloth, front } of layers) {
        if (jacketFor(garment, front)) continue;
        const shut = new Set();
        for (const [y, xs] of trunk) if (xs.every((x) => solid(cloth[y * W + x]))) shut.add(y);
        for (const y of shut) {
          /* short of the turn at either end of the run it closes */
          let within = true;
          for (let d = 1; d <= HEM_TURN && within; d++) within = shut.has(y - d) && shut.has(y + d);
          if (!within) continue;
          for (let x = 0; x < W; x++) if (baseShown[y * W + x]) peeks.add(y * W + x);
        }
      }
      const closed = peeks.size;
      /* and nothing bare */
      const bare = (px) => px.filter((i) => !clothShown[i] && !baseShown[i]);
      const chestBare = bare(chest);
      const hipsBare = bare(hips);

      const cut = outfit.find(({ cut }) => cut)?.cut ?? "";
      const wrong = [...outside, ...peeks, ...chestBare, ...hipsBare];
      if (wrong.length > worst.outside + worst.closed + worst.chest + worst.hips) {
        worst.at = [cut, wrong.length > 0 ? `at ${span(wrong)}` : ""].filter(Boolean).join(" ");
      }
      worst.outside = Math.max(worst.outside, outside.size);
      worst.closed = Math.max(worst.closed, closed);
      worst.chest = Math.max(worst.chest, chestBare.length);
      worst.hips = Math.max(worst.hips, hipsBare.length);
    }
    const bad = worst.rule !== "" || worst.outside > 0 || worst.closed > 0 || worst.chest > 0 || worst.hips > 0;
    if (bad) failed++;
    /* how many ways it was checked: every cut, and a robe open and closed */
    const ways = variants[0].reduce((n, { garment }) => n * Math.max(1, cutsOf(garment.asset.front).length), 1);
    const robed = variants[0].some(({ garment }) => garment.fronts);
    const cuts = ways > 1 || robed ? ` · ${[ways > 1 ? `${ways} cuts` : "", robed ? "open and closed" : ""].filter(Boolean).join(", ")}` : "";
    console.log(
      `${bad ? "HOLE" : "ok  "} ${bodyKey.padEnd(6)} ${`${label}${cuts}`.padEnd(46)} ` +
        `shows ${shownKinds.join(" and ") || "none of it"}: ` +
        `${worst.outside} px outside a jacket's opening, ${worst.closed} px under a garment closed over it` +
        `${female ? `, bust ${worst.chest} px bare` : ""}, hips ${worst.hips} px bare` +
        (worst.rule ? ` — ${worst.rule}` : "") +
        (bad && worst.at ? `  — worst: ${worst.at}` : "")
    );
  }
  console.log(`     ${bodyKey.padEnd(6)} base layer: ${tried} outfits, ${outfits.length} without counting cuts, ${failed} failing\n`);
  return failed;
}

/*
  Which checks run: all of them, or with `--quick` only those a change since
  the last commit can reach — see `quick-check.mjs`. And how long each took.
*/
const QUICK = process.argv.includes("--quick");
const STARTED = Date.now();
const plan = QUICK
  ? planQuick({
      root: ROOT,
      args: process.argv.slice(2),
      garments,
      artOf: (g) => `src/lib/garments/art/${artFile(g.asset.front).split("\\").join("/")}`,
      cutModule: (g) => CUT_MODULE_FILES[g.asset.front],
      collarArt: collars.flatMap((c) => [c.asset.front, c.asset.behindBody].filter(Boolean)).map((id) => `src/lib/garments/art/${artFile(id).split("\\").join("/")}`),
    })
  : { want: () => true, full: true, lines: [] };
for (const line of plan.lines) console.log(line);
if (plan.lines.length) console.log("");
/* `--dry`: say what a quick run would check, and stop */
if (process.argv.includes("--dry")) process.exit(0);
const times = new Map();
/** Run a check if the plan wants it, and add its time to its section's. */
const timed = (section, check) => {
  if (!plan.want(section)) return 0;
  const t = Date.now();
  const failed = check();
  times.set(section, (times.get(section) ?? 0) + Date.now() - t);
  return failed;
};

failures += timed("wardrobe", () => checkWardrobes() + checkCollarWardrobes());

/*
  The edges parts are laid along, each checked once rather than once per
  outfit — see `check-edges.mjs`. On every garment cut with edges: the dress.
*/
failures += timed("edges", () => {
  let failed = 0;
  for (const garment of garmentsFor("female")) {
    const mod = CUT_MODULES[garment.asset.front];
    if (!mod?.dressEdges) continue;
    const body = bodies.female;
    const cover = bodyCoverage(body);
    const kinds = SLEEVE_KINDS;
    const offered = garment.sleeves.types.filter((t) => kinds[t].bodies.includes("female"));
    const sews = (collar, opening) => opening !== null && opening !== undefined && (collar.cuts ?? [collar.opening]).includes(opening);
    /* what the panel offers, by the panel's own rules — see `sleeveTypesFor` and `sleeveLengthsFor` in data/sleeves.ts */
    const world = {
      cuts: cutsOf(garment.asset.front),
      lopsided: LOPSIDED,
      sleevesOn: (cut) => {
        const mode = NECKLINE_SLEEVES[cut];
        if (mode === "band") return SLEEVE_KIT.BAND_CUT_TYPES.filter((t) => kinds[t].bodies.includes("female") && (kinds[t].construction === "band" || offered.includes(t)));
        if (mode === "both") return offered.filter((t) => kinds[t].construction !== "band");
        if (mode === "none") return [];
        return offered.filter((t) => kinds[t].construction === "set-in" && !SLEEVE_KIT.SHOULDER_TYPES.includes(t));
      },
      lengthsOf: (type, cut) =>
        garment.sleeves.lengths
          ? [...garment.sleeves.lengths]
          : kinds[type].construction === "band" || NECKLINE_SLEEVES[cut] === "band"
            ? [...kinds[type].lengths]
            : ["sleeveless", ...SLEEVE_KIT.typeLengths(type, garment.sleeves.more)],
      cuffsOn: (sleeve) => SLEEVE_KIT.cuffsOffered(garment.sleeves.cuffs, sleeve),
      skirt: { shapes: garment.skirt.shapes, waists: [...garment.skirt.waists, ...(garment.skirt.yoke ? UNDERARM_WAISTS : [])], lengthsOf: (shape) => shapeLengths(shape, garment.skirt.lengths) },
      /* where a seam above the bust is sewn, and a dress in one piece, as the panel resolves it — see `skirtOf` */
      yokeFits,
      onePieceFits,
      /* «كلوش» only where it hangs — see `shapeFitsWaist` */
      shapeFitsWaist,
      buttonsOn: (cut, shape) => buttonsOn(cut, garment.buttons?.offered ?? ["none"], shape),
      openingsOn: (cut) => [...new Set(collarsForGarment(garment).filter((c) => (c.necklines ? c.necklines.includes(cut) : sews(c, NECKLINE_OPENING[cut]))).map((c) => c.opening))],
      /* the ties it knots itself, and where each can be knotted — the panel's own rule, see `tiePlaces`; a bow tie is only ever a collar's, which draws it: see `checkShirtTies` */
      tieStyles: (garment.ties?.offered ?? []).filter((t) => t !== "none" && t !== "bowtie"),
      doubleCuts: garment.buttons?.rows?.includes("two") ? DOUBLE_CUTS : [],
      /* the sashes: which belts are one, how wide each is, where each is tied on a cut, and how far the bow's loops reach */
      isSash,
      sashWidth: (kind) => SASHES[kind].width,
      bowReach: (place) => BOW_REACH[place],
      bowPlacesOn: (cut) => (SASHED_CUTS.includes(cut) ? ["side"] : ["front", "side"]),
      /* her arms where the photograph is drawn again over the clothes — the forearms' and the hands' zones */
      armRings: ["forearm", "hand"].flatMap((z) => flatten(bodies.female.zones[z])),
      tiePlacesOn: (cut, opening, belt, style) => {
        /* with an opening, each collar over it a tie is knotted over — a tie a collar knots under it is its own, drawn by it; with none, a collar that takes no tie */
        const drawsIt = (c) => (style ? Boolean(c.ties?.under?.includes(style)) : Boolean(c.ties?.under && c.ties.offered.every((s) => c.ties.under.includes(s))));
        const collared = opening
          ? collarsForGarment(garment).filter((c) => c.opening === opening && !drawsIt(c) && (c.necklines ? c.necklines.includes(cut) : sews(c, NECKLINE_OPENING[cut])))
          : [undefined];
        const places = new Set((collared.length ? collared : [{ id: "none" }]).flatMap((c) => tiePlaces(garment.ties?.offered ?? [], cut, c, belt === "self", style)));
        return ["neck", "belt-front", "belt-side"].filter((p) => places.has(p));
      },
      beltsOn: (cut) => (garment.belts ? beltsOn(cut, garment.belts.offered) : ["none"]),
    };
    /* a whole outfit's holes, as `checkCut` counts them */
    const holes = (choice) => {
      const cut = choice.neckline;
      const sleeve = choice.sleeve ?? null;
      const skirt = choice.skirt ?? null;
      const cloth = rasterize(artPaths(garment.asset.front, body, { cut, sleeve, skirt, opening: choice.opening ?? null }));
      const bares = NECKLINE_BARES[cut] ?? [];
      const cutCoverage = ownCoverage(garment, skirt ?? undefined).filter((z) => !bares.includes(z));
      const sleeved = garment.sleeves && NECKLINE_SLEEVES[cut] === "both";
      const coverage = sleeved ? sleeveCoverage("female", cutCoverage, sleeve ?? garment.sleeves.default) : cutCoverage;
      const { holes: n, at } = countHoles(cover, erasedZones(body, coverage), [cloth], null);
      return { n: n > 40 ? n : 0, at };
    };
    failed += checkEdges({
      garment,
      mod,
      collarMod: COLLAR_CUTS,
      offer: { sleeves: garment.sleeves, skirt: garment.skirt, buttons: garment.buttons?.offered ?? ["none"], collared: world.cuts.filter((cut) => world.openingsOn(cut).length > 0) },
      world,
      holes,
    });
  }
  console.log("");
  return failed;
});

for (const bodyKey of Object.keys(bodies)) {
  const body = bodies[bodyKey];
  const cover = bodyCoverage(body);
  const rows = edgeRows(cover);
  const profile = profileFor(bodyKey);
  failures += timed("body", () =>
    checkProfile(bodyKey, body, profile) + checkArmsInFront(bodyKey, body, cover) + checkAnchors(bodyKey, cover, rows, body.anchors) + checkSeams(bodyKey, rows, body)
  );
  failures += timed("wardrobe", () => checkWardrobe(bodyKey) + checkDrawingsRead(bodyKey, body, garmentsFor(bodyKey)));
  failures += timed("trousers", () => checkTrouserDetails(bodyKey, body, profile, garmentsFor(bodyKey)));
  failures += timed("bodice", () => checkBodiceDetails(bodyKey, garmentsFor(bodyKey)));
  failures += timed("yoke", () => checkYoke(bodyKey, garmentsFor(bodyKey)));
  failures += timed("closures", () => checkClosures(bodyKey, garmentsFor(bodyKey)));
  failures += timed("belts", () => checkBeltOnTop(bodyKey, body, garmentsFor(bodyKey)));
  failures += timed("pockets", () => checkPockets(bodyKey, garmentsFor(bodyKey)));
  failures += timed("split", () => checkSplit(bodyKey, garmentsFor(bodyKey)));
  failures += timed("hems", () => checkHemOrder(bodyKey, garmentsFor(bodyKey)));
  failures += timed("cuff buttons", () => checkBandButtons(bodyKey, garmentsFor(bodyKey)));
  failures += timed("ties", () => checkShirtTies(bodyKey, body, garmentsFor(bodyKey), rows));
  failures += timed("layering", () =>
    checkLayering(bodyKey, body, cover, garmentsFor(bodyKey)) + checkUnderTops(bodyKey, body, garmentsFor(bodyKey)) + checkBaseLayer(bodyKey, body, cover, garmentsFor(bodyKey))
  );
  const coverageStarted = Date.now();
  const rgba = Buffer.alloc(W * H * 4);
  const holeMap = new Uint8Array(W * H);

  /**
   * The garments this body can actually be dressed in — which, now that a
   * garment names the one body it is cut for, is exactly the garments cut for
   * it. One wardrobe each, never the cross product.
   *
   * The cross product used to pass, and that is what hid the bug: the female
   * drawings happened to be cut loose enough to clear the male figure too, so
   * checking a dress against him said "ok" while the app was busy putting it
   * on him. Fitting was never the question — eligibility was.
   */
  const wardrobe = garmentsFor(bodyKey);

  /** Each garment's cloth, rasterized once — the collar pass reuses them. */
  const painted = new Map();

  for (const garment of wardrobe) {
    if (!plan.want(`coverage:${garment.id}`)) continue;
    /*
      Every rule below runs once per **cut**, not once per garment.

      A garment that takes necklines is fifteen garments as far as geometry is
      concerned: each cut moves the top corner of the body panel, and three of
      them take the sleeves off entirely. Checking only the one it happens to
      default to would leave fourteen unmeasured — and the whole reason the
      cuts are drafted rather than drawn is that unmeasured geometry in this
      project has always drifted.
    */
    const cuts = cutsOf(garment.asset.front);
    const wornCuts = cuts.length > 0 ? cuts : [null];
    let paint = null;

    /**
     * Every rule a cut of a garment is held to, for one cut and one sleeve.
     *
     * Asked once per neckline cut in the sleeve the garment arrives in, and
     * once per sleeve in the cut it arrives in — so every neckline and every
     * sleeve is measured, without drawing every one of their products.
     */
    const checkCut = (cutId, sleeve, label, loose, skirt = null, front = null, leg = null) => {
      const cloth = rasterize(
        artPaths(garment.asset.front, body, { cut: cutId, sleeve, skirt, front, leg })
      );
      let failed = drawn(bodyKey, label, cloth);

      /*
        A cut can **bare** a zone — a strapless bodice takes the shoulders and
        the arms off a dress that otherwise covers them — so coverage is asked
        of the cut rather than of the record. Releasing a zone can only ever
        make this easier: what is not erased cannot be a hole.
      */
      const bares = cutId ? (NECKLINE_BARES[cutId] ?? []) : [];
      const cutCoverage = ownCoverage(garment, skirt ?? undefined).filter((z) => !bares.includes(z));
      /*
        And the sleeve decides the arm: a zone is claimed only if the sleeve
        spans all of it — the same rule `effectiveCoverage` applies, so the
        checker and the renderer erase the same photograph.
      */
      const sleeved =
        garment.sleeves && (cutId === null || NECKLINE_SLEEVES[cutId] === "both");
      const coverage = sleeved
        ? sleeveCoverage(bodyKey, cutCoverage, sleeve ?? garment.sleeves.default)
        : cutCoverage;

      const erased = erasedZones(body, coverage);
      const { holes, at } = countHoles(cover, erased, [cloth], holeMap);

      const tag = holes > 40 ? "HOLE" : "ok  ";
      if (holes > 40) failed++;
      console.log(
        `${tag} ${bodyKey.padEnd(6)} ${label.padEnd(26)} ` +
          `${String(holes).padStart(6)} px uncovered` +
          (holes > 40
            ? `  at x ${at.x0}–${at.x1}, y ${at.y0}–${at.y1}`
            : "")
      );

      /*
        Coverage says the cloth reaches the body. These three say it is the right
        shape when it gets there — square on the shoulders, clear of the arms, and
        open between the legs. A slab passes the first and fails all three, which
        is exactly the state this wardrobe was in.
      */
      if (!LOPSIDED.includes(cutId)) {
        failed += checkSymmetry(bodyKey, label, cloth);
      }
      /*
        A cut-on sleeve is cut in one with the body down to a deep underarm,
        and a flutter falls open over the arm: neither has the daylight under
        the arm a set-in sleeve keeps, by construction rather than by fault.
      */
      /*
        A skirt that falls clear of her — hung from a seam above her waist, an
        empire's, or cut straight, an A-line: its seam, its slope, the skirt
        alone, and whether the sleeve swings free over it. See the rules it
        changes, in `checkArmGap`, `checkStandOff` and `checkBareShoulders`.
      */
      /*
        as it arrives, in its own skirt — the dress's and the skirt's «نص كلوش», which
        falls on a line from its seam: read as the same skirt chosen is
      */
      const fell = skirt ?? (garment.skirt ? (CUT_MODULES[garment.asset.front].DEFAULT_SKIRT ?? null) : null);
      const run = fell ? fallRun(fell.shape) : undefined;
      /* or «كلوش»'s, straight from where it leaves her to its hem — see `reachRun` */
      const reach = fell ? fallReach(fell.shape) : undefined;
      const ownSkirt = fell ? CUT_MODULES[garment.asset.front].skirtFor(undefined, fell) : undefined;
      /*
        Or a robe — her abaya — whose body falls straight from under the arm
        to the ankle, as an A-line does from her waist: read the same way, its
        body alone, and its sleeve hanging in front of that body. A
        butterfly's falls from her arms instead, its wings being its body.
        See `fallsOf` in its cut.
      */
      const falls = CUT_MODULES[garment.asset.front]?.fallsOf?.({ sleeve: sleeve ?? undefined, front: front ?? undefined });
      const hung =
        fell && (hangs(fell) || run !== undefined || reach !== undefined)
          ? {
              from: profile.waistY + WAIST_DROP[fell.waist ?? "natural"],
              hung: hangs(fell),
              ...(run !== undefined ? { run } : {}),
              ...(reach !== undefined ? { reach } : {}),
              /* a tiered skirt's tiers, as its own cut sews them — see `fallLine` */
              ...(ownSkirt.tiers ? { tiers: ownSkirt.tiers } : {}),
              cloth: rasterize([ownSkirt.path]),
              /* a sleeve cut to swing free, or any sleeve beside a skirt wide enough to reach it, hangs in front of the skirt */
              swings:
                LOOSE_SLEEVES.includes((sleeve ?? garment.sleeves?.default)?.type) ||
                besideArms({ shape: fell.shape, length: fell.length }),
            }
          : falls
            ? { from: falls.from, hung: false, slope: falls.slope, cloth: rasterize(CUT_MODULES[garment.asset.front].bodyFor({ front: front ?? undefined, sleeve: sleeve ?? undefined })), swings: falls.front, arms: falls.arms ?? false }
            : null;
      if (!loose) failed += checkArmGap(bodyKey, label, cloth, profile, coverage, hung);
      /* a wide trouser leg, read from the line it falls on — see `wideLines` */
      const widen = leg ? legWiden(leg) : undefined;
      const legHung =
        widen !== undefined
          ? { cloth, lines: wideLines(CUT_MODULES[garment.asset.front].legsFor(undefined, "straight").left, profile.crotchY, CUT_MODULES[garment.asset.front].HEM_Y, widen) }
          : null;
      /*
        A wide kimono — «كيمونو واسع», see `wideFlare` — hangs its inside over
        her side down to its hem: on those rows it is the sleeve that shows
        there, not the bodice standing off. So the bodice is read beside it,
        from where the sleeve leaves it, as a hung skirt is read alone.
      */
      const wide = sleeve && SLEEVE_KIT.wideFlare(sleeve, CUT_MODULES[garment.asset.front]?.SLEEVE_FINISH, bodyKey) > 0;
      const arms = wide ? rasterize(CUT_MODULES[garment.asset.front].drawnBodice({ neckline: cutId ?? undefined, sleeve, skirt: skirt ?? undefined }).armCover) : null;
      const beside = arms ? cloth.map((v, i) => (arms[i] >= 0.5 ? 0 : v)) : cloth;
      failed += checkStandOff(bodyKey, label, garment, beside, cover, profile, hung ?? legHung);
      /* a palazzo's legs meet at a centre seam below the knee — see `checkLegGap` */
      const meetsFrom = leg ? CUT_MODULES[garment.asset.front].meetsFrom?.(leg) : undefined;
      const legsCut = meetsFrom !== undefined ? CUT_MODULES[garment.asset.front].legsFor(undefined, leg) : null;
      const meets = legsCut ? { from: meetsFrom, left: rasterize([legsCut.left]), right: rasterize([legsCut.right]) } : null;
      failed += checkLegGap(bodyKey, label, cloth, profile, coverage, meets);
      failed += checkBareShoulders(bodyKey, label, cloth, profile, cutId, hung?.from);
      /* said aloud for a cut whose own band is on the arm — the off-shoulder's */
      failed += checkUnderarm(bodyKey, label, cloth, cover, profile, cutId !== null && NECKLINE_SLEEVES[cutId] === "band");
      return { cloth, failed, hung };
    };

    /*
      Every waist its skirt hangs from: the one it arrives with, then each
      other. A dropped waist moves the bodice's hem, its seams, its buttons
      and its tie down with it, and its sleeves are drafted to it, so each
      waist is held to every rule below: every cut, every length, the
      off-shoulder's hung sleeves and every sleeve.
    */
    const ownWaist = garment.skirt?.default.waist;
    const allCuts = wornCuts;
    /* and above the bust, or in one piece, where it is sewn so: on the cuts and with the sleeves that take it — see `yokeFits` */
    for (const waist of [null, ...(garment.skirt?.waists ?? []).filter((w) => w !== ownWaist), ...(garment.skirt?.yoke ? UNDERARM_WAISTS : [])]) {
      const skirt = waist ? { ...garment.skirt.default, waist } : null;
      const name = waist ? `${garment.id} · ${waist} waist` : garment.id;
      const yoke = fromUnderarm(waist);
      const wornCuts = yoke ? allCuts.filter((c) => c !== null && cutsAtWaist(waist).includes(c)) : allCuts;
      for (const cutId of wornCuts) {
        const label = cutId ? `${name} · ${cutId}` : name;
        const { cloth, failed } = checkCut(cutId, null, label, false, skirt);
        failures += failed;
        // the collar pass reuses whichever cut the garment arrives in
        if (paint === null) paint = cloth;
      }

      /*
        A pair of trousers in every other leg it is cut to: a leg changes only
        how it falls below the hip, so each is held to every rule a pair of
        trousers is — coverage, symmetry, its stand-off, and daylight between
        the legs all the way down.
      */
      for (const leg of (garment.legs?.offered ?? []).filter((l) => !waist && l !== garment.legs.default)) {
        failures += checkCut(null, null, `${name} · ${leg}`, false, null, null, leg).failed;
      }

      /*
        Every other way it is worn at the front — her abaya closed — in the cut
        and sleeve it arrives in: the front is its body, and nothing else. And
        closed, what fastens it lies on its cloth.
      */
      /* a robe, its cloth whole in every way it is worn: each front, with each sleeve */
      if (garment.fronts && CUT_MODULES[garment.asset.front]) {
        for (const front of garment.fronts.offered) {
          for (const sleeve of garment.sleeves ? sleeveChoicesOf(garment, bodyKey) : [null]) {
            const named = [
              front !== garment.fronts.default ? front : null,
              sleeve && sleeve.type !== garment.sleeves.default.type ? (garment.sleeves.names?.[sleeve.type]?.en ?? sleeve.type).toLowerCase() : null,
            ].filter(Boolean);
            const label = [name, ...named].join(" · ");
            const paths = artPaths(garment.asset.front, body, { front, sleeve });
            failures += checkRobeWhole(bodyKey, label, paths);
            /* and her arm behind it, under whatever lies over the arm */
            const mod = CUT_MODULES[garment.asset.front];
            if (mod.sleevesOf && mod.enclosesFor) {
              const choice = { front, sleeve: sleeve ?? undefined };
              failures += checkArmCovered(bodyKey, body, cover, label, rasterize(paths), mod.sleevesOf(choice), mod.enclosesFor(choice).cuff);
            }
          }
        }
      }

      for (const front of (garment.fronts?.offered ?? []).filter((f) => f !== garment.fronts.default)) {
        /* with each sleeve it is cut with */
        const sleeves = garment.sleeves && CUT_MODULES[garment.asset.front] ? sleeveChoicesOf(garment, bodyKey) : [null];
        for (const sleeve of sleeves) {
          const named =
            sleeve && sleeve.type !== garment.sleeves.default.type
              ? ` · ${(garment.sleeves.names?.[sleeve.type]?.en ?? sleeve.type).toLowerCase()}`
              : "";
          const label = `${name} · ${front}${named}`;
          const cutOn = sleeve !== null && SLEEVE_KINDS[sleeve.type].construction === "cut-on";
          failures += checkCut(wornCuts[0], sleeve, label, cutOn, skirt, front).failed;
          const fastening = CUT_MODULES[garment.asset.front]?.fasteningOf?.({ sleeve: sleeve ?? undefined });
          if (front === "closed" && fastening) failures += checkFastening(bodyKey, label, fastening);
        }
      }

      /*
        Every length its skirt is cut at, in the cut and sleeve it arrives in.
        A length moves the hem and what the skirt hides, and nothing above the
        hip, so each is measured once — and its hem must fall on its row.
      */
      if (garment.skirt) {
        const own = { ...garment.skirt.default, ...(waist ? { waist } : {}) };
        for (const length of garment.skirt.lengths) {
          const style = { ...own, length };
          const label = `${name} · ${length}`;
          if (length !== own.length) failures += checkCut(wornCuts[0], null, label, false, style).failed;
          failures += checkHem(bodyKey, label, artPaths(garment.asset.front, body, { cut: wornCuts[0], skirt: style }), style);
        }

        /*
          And every other shape it is cut to, at every length. A shape changes
          the skirt below the hip and nothing above it — not the bodice, its
          cuts or its sleeves — so each is measured once a length, in the cut
          and sleeve the garment arrives in, and its hem must fall on its row.
        */
        for (const shape of shapesAt(waist, garment.skirt.shapes).filter((sh) => sh !== own.shape)) {
          for (const length of shapeLengths(shape, garment.skirt.lengths)) {
            const style = { ...own, shape, length };
            const label = `${name} · ${shape} ${length}`;
            failures += checkCut(wornCuts[0], null, label, false, style).failed;
            failures += checkHem(bodyKey, label, artPaths(garment.asset.front, body, { cut: wornCuts[0], skirt: style }), style);
          }
        }
      }

      /*
        The sleeves, at this waist, on the skirt it arrives with — and again on
        each shape wide enough to reach her arms, an A-line, where the arm
        hangs in front of the skirt: every sleeve, and every one hung from the
        off-shoulder's band.
      */
      const ownStyle = { ...(garment.skirt?.default ?? {}), ...(waist ? { waist } : {}) };
      const sleeveStyles = [
        [skirt, name],
        ...shapesAt(waist, garment.skirt?.shapes ?? [])
          .filter((shape) => besideArms({ shape, length: ownStyle.length }))
          .map((shape) => [{ ...ownStyle, shape }, `${name} · ${shape}`]),
      ];
      for (const [skirt, name] of sleeveStyles) {
        /*
          A cut whose band is the top of its own sleeves — the off-shoulder — offers
          those sleeves at every length, and a cuff on the long one. They hang from
          that cut, not the one the garment arrives in, so the loop below never
          reaches them: each is checked here, quietly unless it fails.
        */
        for (const cutId of wornCuts.filter((c) => c !== null && NECKLINE_SLEEVES[c] === "band")) {
          let tried = 0;
          let failedCombos = 0;
          /* the cut's own fitted sleeve, and the loose ones the garment offers, each hung from the band */
          const bandTypes = SLEEVE_KIT.BAND_CUT_TYPES.filter(
            (t) =>
              SLEEVE_KINDS[t].bodies.includes(bodyKey) &&
              (SLEEVE_KINDS[t].construction === "band" || (garment.sleeves?.types ?? []).includes(t))
          );
          for (const type of bandTypes) {
            const fitted = SLEEVE_KINDS[type].construction === "band";
            for (const length of SLEEVE_KINDS[type].lengths) {
              const cuffs = SLEEVE_KIT.cuffsOffered(garment.sleeves?.cuffs, { type, length });
              for (const cuff of cuffs.length > 0 ? cuffs : [null]) {
                const sleeve = cuff ? { type, length, cuff } : { type, length };
                const label = `${name} · ${cutId} ${fitted ? "fitted" : type} ${length}${cuff ? ` ${cuff} cuff` : ""}`;
                const lines = [];
                const log = console.log;
                console.log = (...a) => lines.push(a.join(" "));
                let failed = 0;
                try {
                  /* a flutter falls open over the arm, here as on every cut: no daylight under it to keep */
                  const res = checkCut(cutId, sleeve, label, type === "flutter", skirt);
                  failed = res.failed;
                  /*
                    Below the underarm a sleeve parts from the body with the daylight
                    her sleeves keep on every other cut. The cut bares the upper arm
                    for its own band, so the arm gap is asked of the sleeve directly.
                  */
                  if (type !== "flutter" && length !== "short") failed += checkArmGap(bodyKey, label, res.cloth, profile, ["upperArm"], res.hung);
                  /* every sleeve but the band alone carries on from the band */
                  failed += checkBandArm(bodyKey, label, CUT_MODULES[garment.asset.front]?.bandArm?.(cutId, sleeve, waist ?? undefined) ?? null, profile);
                  if (fitted && length !== "short") {
                    const g = sleeveGrowth(artPaths(garment.asset.front, body, { cut: cutId, sleeve, skirt }), bodyKey, sleeve);
                    if (g && g.grows > SLEEVE_GROWTH) {
                      failed++;
                      console.log(
                        `HOLE ${bodyKey.padEnd(6)} ${label.padEnd(26)} sleeve widens ${g.grows.toFixed(1)} units ` +
                          `below its band, to ${g.width.toFixed(1)} at y ${g.y} — a sleeve hangs as a tube`
                      );
                    }
                  }
                } finally {
                  console.log = log;
                }
                tried++;
                if (failed > 0) {
                  failedCombos++;
                  failures += failed;
                  for (const line of lines) console.log(line);
                }
              }
            }
          }
          console.log(
            `${failedCombos ? "HOLE" : "ok  "} ${bodyKey.padEnd(6)} ${`${name} · ${cutId}`.padEnd(26)} ` +
              `sleeves hung from the band: ${tried} combinations, ${failedCombos} failing`
          );
        }

        /*
          Every sleeve the garment offers, at every length it comes in, in the cut
          the garment arrives in. Quiet when it passes — twenty-odd combinations a
          garment would bury every other line — and loud, in full, when it does not.
        */
        if (garment.sleeves) {
          const cutId = wornCuts[0];
          let tried = 0;
          let failedCombos = 0;
          const cuffed = garment.sleeves.cuffs?.length ? garment.sleeves.cuffs : null;
          for (const type of garment.sleeves.types) {
            if (!SLEEVE_KINDS[type].bodies.includes(bodyKey)) continue;
            for (const length of garment.sleeves.lengths ?? ["sleeveless", ...SLEEVE_KIT.typeLengths(type, garment.sleeves.more)]) {
              /*
                And a long sleeve once per cuff it is offered with: a cuff is its
                own piece of cloth, and the sleeve above it ends differently.
              */
              const cuffs = SLEEVE_KIT.cuffsOffered(garment.sleeves.cuffs, { type, length });
              for (const cuff of cuffs.length > 0 ? cuffs : [null]) {
              const sleeve = cuff ? { type, length, cuff } : { type, length };
              /* above the bust or in one piece, only a sleeve set into an armhole, or none — see `yokeFits` */
              if (yoke && !underarmFits(waist, cutId, sleeve)) continue;
              const label = `${name} · ${type} ${length}${cuff ? ` ${cuff} cuff` : ""}`;
              const lines = [];
              const log = console.log;
              console.log = (...a) => lines.push(a.join(" "));
              let failed = 0;
              try {
                failed = checkCut(cutId, sleeve, label, SLEEVE_KINDS[type].construction === "cut-on" || type === "flutter", skirt).failed;
                if (!LOOSE_SLEEVES.includes(type) && length !== "sleeveless") {
                  const own = CUT_MODULES[garment.asset.front]?.sleevesOf;
                  const g = own
                    ? sleeveGrowth(own({ sleeve }), bodyKey, sleeve, true)
                    : sleeveGrowth(artPaths(garment.asset.front, body, { cut: cutId, sleeve, skirt }), bodyKey, sleeve);
                  /* a kimono the garment cuts wide — the dress's «كيمونو واسع» — may grow by what it is cut wider at its hem, and her arm's lean it follows, no more: see `wideFlare` */
                  const flare = SLEEVE_KIT.wideFlare(sleeve, CUT_MODULES[garment.asset.front]?.SLEEVE_FINISH, bodyKey);
                  if (g && g.grows > SLEEVE_GROWTH + flare) {
                    failed++;
                    console.log(
                      `HOLE ${bodyKey.padEnd(6)} ${label.padEnd(26)} sleeve widens ${g.grows.toFixed(1)} units ` +
                        `below its underarm, to ${g.width.toFixed(1)} at y ${g.y} — a sleeve hangs as a tube` +
                        (flare ? ` but for the ${flare.toFixed(1)} it is cut to` : "")
                    );
                  }
                }
              } finally {
                console.log = log;
              }
              tried++;
              if (failed > 0) {
                failedCombos++;
                failures += failed;
                for (const line of lines) console.log(line);
              }
              }
            }
          }
          console.log(
            `${failedCombos ? "HOLE" : "ok  "} ${bodyKey.padEnd(6)} ${name.padEnd(26)} ` +
              `sleeves: ${tried} combinations, ${failedCombos} failing` +
              (cuffed ? `, cuffs ${cuffed.join(" / ")} on every long sleeve that takes one` : "")
          );
        }
      }
    }

    painted.set(garment.id, paint);

    // Draw this garment's outline into the shared sheet, so one picture shows
    // every fit at once.
    const hue = wardrobe.indexOf(garment) * 60;
    const [r, g, b] = hsl(hue, 0.62, 0.55);
    for (let i = 0; i < paint.length; i++) {
      if (paint[i] < 0.5) continue;
      const o = i * 4;
      if (rgba[o + 3] > 0) continue; // first garment to claim a pixel keeps it
      rgba[o] = r;
      rgba[o + 1] = g;
      rgba[o + 2] = b;
      rgba[o + 3] = 150;
    }
  }

  // The body underneath, so misalignment is obvious.
  for (let i = 0; i < cover.length; i++) {
    if (cover[i] <= 0) continue;
    const o = i * 4;
    const a = rgba[o + 3];
    const shade = 205;
    rgba[o] = Math.round((rgba[o] * a) / 255 + (shade * (255 - a)) / 255);
    rgba[o + 1] = Math.round((rgba[o + 1] * a) / 255 + (shade * (255 - a)) / 255);
    rgba[o + 2] = Math.round((rgba[o + 2] * a) / 255 + (shade * (255 - a)) / 255);
    rgba[o + 3] = 255;
  }

  // Holes last and opaque: a garment that fails to cover what it erases is the
  // one thing this picture exists to show.
  for (let i = 0; i < holeMap.length; i++) {
    if (!holeMap[i]) continue;
    const o = i * 4;
    rgba[o] = 220;
    rgba[o + 1] = 20;
    rgba[o + 2] = 40;
    rgba[o + 3] = 255;
  }

  times.set("coverage", (times.get("coverage") ?? 0) + Date.now() - coverageStarted);
  /* the sheets show every garment: a quick run, which measures some, leaves the last full run's in place */
  if (plan.full) {
    const file = join(OUT_DIR, `garment-${bodyKey}.png`);
    writeFileSync(file, encodePng(rgba, W, H));
    console.log(`     → ${file}\n`);
  }

  if (!plan.want("collars")) continue;
  const collarsStarted = Date.now();
  const collarCheck = checkCollars(bodyKey, cover, body, painted, rows);
  failures += collarCheck.problems;
  if (collarCheck.paints.size > 0) {
    failures += checkCollarShapes(bodyKey, collarCheck.paints);
    failures += checkCollarEdges(bodyKey, collarCheck.outlines);
    failures += checkCollarHeight(
      bodyKey,
      collarCheck.paints,
      jawline(rows, body.anchors)
    );
  }
  if (plan.full && collarCheck.paints.size > 0) {
    // Shown over the garment most of them are sewn to, so the join is visible.
    const under = wardrobe.find((g) => g.acceptsCollar && g.category === "top");
    const { png, ids } = collarSheet(
      cover,
      collarCheck.paints,
      (id) => {
        const collar = collars.find((c) => c.id === id);
        return (
          painted.get(`${under.id}:${collar.opening}`) ?? painted.get(under.id)
        );
      },
      collarCheck.backs
    );
    const file = join(OUT_DIR, `collar-${bodyKey}.png`);
    writeFileSync(file, png);
    console.log(`     → ${file}  (${ids.join(", ")}, over ${under.id})\n`);
  }
  times.set("collars", (times.get("collars") ?? 0) + Date.now() - collarsStarted);
}

/* how long it took, all told and check by check, so a quick run and a full one can be compared */
const slowest = [...times].filter(([, ms]) => ms >= 500).sort((a, b) => b[1] - a[1]);
console.log(
  `check:garments ${QUICK ? "quick" : "full"}: ${duration(Date.now() - STARTED)}` +
    (slowest.length ? ` (${slowest.map(([k, ms]) => `${k} ${duration(ms)}`).join(", ")})` : "") +
    `, ${failures} failing`
);

/**
 * A contact sheet: one tile per collar, cropped to the neck and shoulders.
 *
 * Not one figure with nine collars stacked on it, which is what this was first
 * and which showed only whichever collar was drawn first — every one of them
 * occupies the same hundred square units. Side by side they can be compared,
 * which is the only reason to draw a picture at all.
 */
function collarSheet(cover, paints, clothFor, backs) {
  const ids = [...paints.keys()];
  const rows = Math.ceil(ids.length / TILE.cols);
  const sw = TILE.w * TILE.cols;
  const sh = TILE.h * rows;
  const rgba = Buffer.alloc(sw * sh * 4, 255);

  ids.forEach((id, n) => {
    const paint = paints.get(id);
    // the garment cut to the opening *this* collar asked for, so a stand
    // collar is not shown hovering over a crew neck it is never sewn to
    const cloth = clothFor(id);
    const ox = (n % TILE.cols) * TILE.w;
    const oy = Math.floor(n / TILE.cols) * TILE.h;

    for (let y = 0; y < TILE.h; y++) {
      for (let x = 0; x < TILE.w; x++) {
        const i = (TILE.y0 + y) * W + (TILE.x0 + x);
        const o = ((oy + y) * sw + ox + x) * 4;

        // a hairline between tiles, so nine of them read as nine
        if (x === 0 || y === 0) {
          rgba[o] = rgba[o + 1] = rgba[o + 2] = 220;
          continue;
        }
        const back = backs.get(id);
        if (paint[i] >= 0.5) {
          [rgba[o], rgba[o + 1], rgba[o + 2]] = [232, 106, 44];
        } else if (back && back[i] >= 0.5) {
          // the band passing behind the neck, in a paler orange: whether a
          // collar wraps is exactly what these tiles exist to show
          [rgba[o], rgba[o + 1], rgba[o + 2]] = [246, 186, 150];
        } else if (cloth[i] >= 0.5) {
          [rgba[o], rgba[o + 1], rgba[o + 2]] = [232, 226, 218];
        } else if (cover[i] > 0.5) {
          [rgba[o], rgba[o + 1], rgba[o + 2]] = [198, 198, 198];
        }
      }
    }
  });

  return { png: encodePng(rgba, sw, sh), ids };
}

function hsl(h, s, l) {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const [r, g, b] =
    h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x]
    : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [r + m, g + m, b + m].map((v) => Math.round(v * 255));
}

process.exit(failures > 0 ? 1 : 0);

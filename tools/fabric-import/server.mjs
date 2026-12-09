/*
  The fabric import tool — a private page on this computer, not part of the
  site. Run from the project folder:

      node tools/fabric-import/server.mjs

  then open http://localhost:4500. It reads photos from fabric-photos/ and
  writes the finished tile to public/fabrics/real/ and the fabric's record to
  src/lib/data/realFabrics.json. Nothing else.
*/
import { createServer } from "node:http";
import { readFileSync, writeFileSync, readdirSync, statSync, mkdirSync, existsSync } from "node:fs";
import { join, relative, resolve, sep, extname } from "node:path";
import { createHash } from "node:crypto";
import sharp from "sharp";
import { loadPhoto, measure, measureCard, makeTile, encode, repeatTile, photoBounds, rectify, applyGains, clothCm } from "./core.mjs";

const ROOT = resolve(import.meta.dirname, "../..");
const PHOTOS = join(ROOT, "fabric-photos");
const TILES = join(ROOT, "public", "fabrics", "real");
const RECORDS = join(ROOT, "src", "lib", "data", "realFabrics.json");
const PORT = Number(process.env.PORT ?? 4500);

/* the tile's px a cm; the overlap the seams are cut in */
const TILE_PX_PER_CM = 60;
const OVERLAP_CM = 2;

const cache = new Map();
async function photo(rel) {
  const file = resolve(PHOTOS, rel);
  if (!file.startsWith(PHOTOS + sep)) throw new Error("not a photo in fabric-photos/");
  if (!cache.has(file)) {
    if (cache.size > 2) cache.clear();
    cache.set(file, await loadPhoto(file));
  }
  return cache.get(file);
}

function listPhotos(dir = PHOTOS) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return listPhotos(p);
    return /\.(jpe?g|png|webp|tiff?)$/i.test(name) ? [relative(PHOTOS, p).split(sep).join("/")] : [];
  });
}

const dataUrl = (buf, type = "png") => `data:image/${type};base64,${buf.toString("base64")}`;

/* the steps the page asks for, each from the same marks: the card's four corners when given, else the tape's two marks */
async function run(body) {
  const img = await photo(body.photo);
  const { model, report } = body.card ? measureCard(img, body) : measure(img, body);
  return { img, model, report };
}

async function straightened(body) {
  const { img, model, report } = await run(body);
  const R = body.R ?? 16;
  const b = photoBounds(img, model, body.orient);
  const w = Math.ceil((b.u1 - b.u0) * R), h = Math.ceil((b.v1 - b.v0) * R);
  const view = rectify(img, model, body.orient, b.u0, b.v0, w, h, R, 1);
  return { report, view: dataUrl(await encode(view, "jpeg"), "jpeg"), bounds: b, R };
}

async function tile(body, full = false) {
  const { img, model, report } = await run(body);
  const res = makeTile(img, model, { orient: body.orient, area: body.area, patches: body.patches ?? [], R: TILE_PX_PER_CM, overlapCm: OVERLAP_CM });
  const out = {
    report,
    N: res.N,
    cmPerPixel: res.cmPerPixel,
    tileCm: body.area.size,
    spread: res.spread,
    mismatch: res.mismatch,
    wrap: res.wrap,
    gains: res.gains,
    patches: res.patches,
    color: res.color,
    covered: res.covered,
  };
  if (full) return { out, res };
  /* what the page shows: the tile before and after its colour, the tile repeated, and the photo's own cloth beside it, at one scale */
  const shown = { ...res.region, data: applyGains(res.region, res.gains).data };
  out.images = {
    before: dataUrl(await encode(res.tileBefore, "jpeg"), "jpeg"),
    after: dataUrl(await encode(res.tile, "jpeg"), "jpeg"),
    repeated: dataUrl(await encode(repeatTile(res.tile, 3), "jpeg"), "jpeg"),
    photo: dataUrl(await encode(shown, "jpeg"), "jpeg"),
    photoBefore: dataUrl(await encode(res.region, "jpeg"), "jpeg"),
  };
  out.photoPx = res.region.w;
  return out;
}

const MATERIALS = ["cotton", "linen", "crepe", "nida", "jersey", "denim", "wool", "silk", "satin", "velvet", "chiffon", "leather"];
const FAMILIES = ["white", "cream", "beige", "brown", "grey", "black", "navy", "blue", "green", "yellow", "orange", "red", "pink", "purple"];
const PATTERNS = ["solid", "stripe", "plaid", "houndstooth", "herringbone", "dots", "floral", "paisley", "geometric", "damask"];

async function save(body) {
  const m = body.meta ?? {};
  const problems = [];
  /* every fabric id is fb-… — the share link writes ids without it and puts it back when reading */
  if (!/^fb-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(m.id ?? "")) problems.push("id: fb- then lowercase words joined by dashes");
  const sampleIds = [...readFileSync(join(ROOT, "src", "lib", "data", "fabrics.ts"), "utf8").matchAll(/id: "(fb-[^"]+)"/g)].map((x) => x[1]);
  if (sampleIds.includes(m.id)) problems.push(`id: ${m.id} is already one of the samples`);
  if (!m.name?.ar?.trim() || !m.name?.en?.trim()) problems.push("the name in Arabic and English");
  if (!MATERIALS.includes(m.material)) problems.push("the type");
  if (!FAMILIES.includes(m.colorFamily)) problems.push("the colour family");
  if (!PATTERNS.includes(m.pattern)) problems.push("the pattern");
  if (!(m.widthCm > 0)) problems.push("the width in cm");
  if (!Array.isArray(m.suits) || !m.suits.length) problems.push("at least one garment it suits");
  if (problems.length) return { error: "Missing: " + problems.join("; ") };

  const { out, res } = await tile(body, true);
  mkdirSync(TILES, { recursive: true });
  const webp = await encode(res.tile, "webp");
  const hash = createHash("sha256").update(webp).digest("hex").slice(0, 10);
  writeFileSync(join(TILES, `${m.id}.webp`), webp);
  const record = {
    id: m.id,
    name: { ar: m.name.ar.trim(), en: m.name.en.trim() },
    material: m.material,
    colorFamily: m.colorFamily,
    pattern: m.pattern,
    widthCm: Number(m.widthCm),
    suits: m.suits,
    imageUrl: `/fabrics/real/${m.id}.webp?v=${hash}`,
    tilePx: res.N,
    cmPerPixel: res.cmPerPixel,
    color: res.color,
    /* how it was made, so it can be made again or checked */
    source: {
      photo: body.photo,
      ...(body.card ? { card: out.report.card } : { tape: body.tape }),
      ruler: body.ruler ?? null,
      orient: body.orient,
      area: body.area,
      patches: body.patches ?? [],
      pxPerCm: +out.report.pxPerCm.toFixed(3),
      perspectiveDrift: out.report.perspective ? +out.report.perspective.drift.toFixed(4) : 0,
      rulerOff: out.report.ruler ? +out.report.ruler.off.toFixed(4) : null,
      lightSpread: +out.spread.toFixed(4),
      gains: out.gains.map((g) => +g.toFixed(4)),
      imported: new Date().toISOString().slice(0, 10),
    },
  };
  const all = existsSync(RECORDS) ? JSON.parse(readFileSync(RECORDS, "utf8")) : [];
  const at = all.findIndex((r) => r.id === record.id);
  if (at >= 0) all[at] = record;
  else all.push(record);
  writeFileSync(RECORDS, JSON.stringify(all, null, 2) + "\n");
  return { record, replaced: at >= 0, bytes: webp.length };
}

/* a distance on the cloth, in cm, between two photo points */
async function distance(body) {
  const { model } = await run(body);
  return { cm: clothCm(model, body.p, body.q) };
}

const routes = {
  "/api/measure": async (b) => (await run(b)).report,
  "/api/straighten": straightened,
  "/api/tile": (b) => tile(b),
  "/api/save": save,
  "/api/distance": distance,
};

createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://localhost:${PORT}`);
    if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/index.html")) {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      return res.end(readFileSync(join(import.meta.dirname, "index.html")));
    }
    if (req.method === "GET" && url.pathname === "/api/photos") {
      res.writeHead(200, { "content-type": "application/json" });
      return res.end(JSON.stringify(listPhotos()));
    }
    if (req.method === "GET" && url.pathname === "/api/photo.jpg") {
      const img = await photo(url.searchParams.get("f"));
      const buf = await sharp(img.data, { raw: { width: img.w, height: img.h, channels: 3 } }).jpeg({ quality: 90 }).toBuffer();
      res.writeHead(200, { "content-type": "image/jpeg", "x-width": img.w, "x-height": img.h });
      return res.end(buf);
    }
    if (req.method === "GET" && url.pathname === "/api/records") {
      res.writeHead(200, { "content-type": "application/json" });
      return res.end(existsSync(RECORDS) ? readFileSync(RECORDS) : "[]");
    }
    if (req.method === "POST" && routes[url.pathname]) {
      let raw = "";
      for await (const chunk of req) raw += chunk;
      const out = await routes[url.pathname](JSON.parse(raw));
      res.writeHead(200, { "content-type": "application/json" });
      return res.end(JSON.stringify(out));
    }
    res.writeHead(404);
    res.end("not found");
  } catch (e) {
    console.error(e);
    res.writeHead(500, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: String(e?.message ?? e) }));
  }
}).listen(PORT, "127.0.0.1", () => console.log(`Fabric import tool: http://localhost:${PORT}`));

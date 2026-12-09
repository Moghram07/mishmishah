/*
 * The dress check: bands of light on a dress at 1×, as the site draws it.
 * With the dev server on :3000:
 *
 *   node tools/fabric-import/dress-check.mjs [fabric id]     (default: every real fabric that suits the dress)
 *
 * For each fabric it dresses the figure (bodice and skirt) in the visualizer at
 * 1× and takes the stage three times: with the tile, with the tile swapped for
 * a flat colour in the page, and swapped for magenta. The first ÷ the second
 * cancels the dress's own shading and leaves the tile's light; the magenta
 * marks the dress (shrunk 3 px from every edge). Each screen row's mean, then
 * each column's, smoothed over 2.5 cm (the screen's px per cm from the tile's
 * own repeat on the dress); FAIL past 3% brighter or darker than the mean.
 * The tile test (src/lib/fabrics/realBands.test.ts) measures the same on the
 * tile itself. Needs Playwright (and Edge, or Playwright's Chromium).
 * SHOTS=<folder> keeps the three shots of each fabric there.
 */
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
import sharp from "sharp";

const ROOT = new URL("../../", import.meta.url);
const LIMIT = 0.03, SMOOTH_CM = 2.5, SHRINK = 3, MIN_ROW = 60;
const records = JSON.parse(readFileSync(new URL("src/lib/data/realFabrics.json", ROOT), "utf8"));
const list = process.argv[2] ? records.filter((r) => r.id === process.argv[2]) : records.filter((r) => r.suits.includes("female-dress"));
if (!list.length) { console.error("No such real fabric:", process.argv[2]); process.exit(2); }

let chromium;
for (const from of [import.meta.url, new URL(".preview/tools-backup/webkit/package.json", ROOT).href]) {
  try { ({ chromium } = createRequire(from)("playwright")); break; } catch { /* next */ }
}
if (!chromium) { console.error("Playwright not found (npm i -D playwright)."); process.exit(2); }

const lin = Float64Array.from({ length: 256 }, (_, i) => { const v = i / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
const luma = (d, i) => 0.2126 * lin[d[i * 3]] + 0.7152 * lin[d[i * 3 + 1]] + 0.0722 * lin[d[i * 3 + 2]];
const raw = async (png) => { const { data, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true }); return { data, w: info.width, h: info.height }; };
const flatUrl = async (hex) => "data:image/png;base64," + (await sharp({ create: { width: 64, height: 64, channels: 3, background: hex } }).png().toBuffer()).toString("base64");

/** The worst band on the dress, rows and columns, from the three shots. */
async function measure(tilePng, flatPng, magPng, repeatCm) {
  const [t, f, m] = await Promise.all([tilePng, flatPng, magPng].map(raw));
  const { w, h } = t;
  const near = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    let d = 0; for (let c = 0; c < 3; c++) d += Math.abs(m.data[i * 3 + c] - f.data[i * 3 + c]);
    near[i] = d > 150 ? 1 : 0;
  }
  const dress = new Uint8Array(w * h);
  for (let y = SHRINK; y < h - SHRINK; y++)
    for (let x = SHRINK; x < w - SHRINK; x++) {
      let all = 1;
      for (let dy = -SHRINK; dy <= SHRINK && all; dy++) for (let dx = -SHRINK; dx <= SHRINK; dx++) if (!near[(y + dy) * w + x + dx]) { all = 0; break; }
      dress[y * w + x] = all;
    }
  const ratio = new Float64Array(w * h);
  for (let i = 0; i < w * h; i++) if (dress[i]) ratio[i] = luma(t.data, i) / luma(f.data, i);
  const profile = (n, len, at) => { const s = new Float64Array(n), c = new Float64Array(n); for (let k = 0; k < n; k++) for (let j = 0; j < len; j++) { const i = at(k, j); if (dress[i]) { s[k] += ratio[i]; c[k]++; } } return { s, c }; };
  const rows = profile(h, w, (k, j) => k * w + j), cols = profile(w, h, (k, j) => j * w + k);
  /* the repeat in screen px: the first peak of the rows' autocorrelation (within 85% of the best), not a multiple of it */
  const p = Array.from(rows.s, (v, k) => (rows.c[k] >= MIN_ROW ? v / rows.c[k] : NaN));
  const ok = p.map((v) => !Number.isNaN(v)), mean = p.filter((_, k) => ok[k]).reduce((a, b) => a + b, 0) / ok.filter(Boolean).length;
  const cor = [];
  for (let L = 0; L < 400; L++) { let s = 0, a = 0, b = 0; for (let k = 0; k + L < h; k++) if (ok[k] && ok[k + L]) { s += (p[k] - mean) * (p[k + L] - mean); a += (p[k] - mean) ** 2; b += (p[k + L] - mean) ** 2; } cor.push(s / Math.sqrt(a * b || 1)); }
  const top = Math.max(...cor.slice(15));
  let repeatPx = 0;
  for (let L = 15; L < 399 && !repeatPx; L++) if (cor[L] >= 0.85 * top && cor[L] >= cor[L - 1] && cor[L] >= cor[L + 1]) repeatPx = L;
  const pxPerCm = repeatPx / repeatCm, r = Math.round((SMOOTH_CM * pxPerCm) / 2);
  const worst = ({ s, c }) => {
    const sm = Array.from(s, (_, k) => { let S = 0, C = 0; for (let d = -r; d <= r; d++) if (k + d >= 0 && k + d < s.length) { S += s[k + d]; C += c[k + d]; } return c[k] >= MIN_ROW && C >= MIN_ROW * (2 * r + 1) ? S / C : NaN; });
    const v = sm.filter((x) => !Number.isNaN(x)), mu = v.reduce((a, b) => a + b, 0) / v.length;
    let off = 0, at = 0; sm.forEach((x, k) => { if (!Number.isNaN(x) && Math.abs(x / mu - 1) > Math.abs(off)) [off, at] = [x / mu - 1, k]; });
    return { off, atCm: at / pxPerCm };
  };
  return { repeatPx, pxPerCm, corr: top, rows: worst(rows), cols: worst(cols) };
}

const settle = async (page) => {
  await page.evaluate(() => document.querySelectorAll("nextjs-portal").forEach((e) => e.remove()));
  await page.evaluate(() => Promise.all([...document.images].map((i) => i.decode().catch(() => {}))));
  await page.waitForTimeout(2500);
};
const browser = await chromium.launch({ channel: "msedge" }).catch(() => chromium.launch());
let failed = 0;
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, reducedMotion: "reduce" });
  await context.addInitScript(() => { localStorage.setItem("mishmishah:locale", "ar"); localStorage.setItem("mishmishah:theme", "light"); localStorage.setItem("mishmishah:beta-banner", "closed"); localStorage.setItem("mishmishah:skin-tones-seen", "1"); });
  for (const rec of list) {
    const page = await context.newPage();
    await page.goto("http://localhost:3000/", { waitUntil: "load" });
    await page.waitForTimeout(1500);
    await page.getByRole("button", { name: "ابدأ المعاينة" }).first().click();
    const d = page.locator("[role=dialog]");
    await d.waitFor();
    await page.waitForTimeout(1500);
    await d.getByRole("tab", { name: "الأقمشة" }).click();
    await settle(page);
    await d.getByRole("button", { name: rec.name.ar, exact: true }).first().click();
    await d.locator('button[aria-controls="viz-row-fabric-female-dress:bottom"]').click();
    await page.waitForTimeout(600);
    await d.getByRole("button", { name: rec.name.ar, exact: true }).first().click();
    await settle(page);
    const clip = await page.evaluate(() => { const s = [...document.querySelectorAll("[role=dialog] svg")].sort((a, b) => b.getBoundingClientRect().width * b.getBoundingClientRect().height - a.getBoundingClientRect().width * a.getBoundingClientRect().height)[0].getBoundingClientRect(); return { x: s.x, y: s.y, width: s.width, height: s.height }; });
    const file = rec.imageUrl.split("?")[0];
    /* a new <image> in place of the old, not just a new href: Chromium keeps a pattern's drawn tile until its content is replaced */
    const swap = async (url) => {
      const n = await page.evaluate(({ file, url }) => { let n = 0; document.querySelectorAll("image").forEach((im) => { const h = im.getAttribute("href") || im.getAttribute("xlink:href") || ""; if (h.includes(file) || im.dataset.dressCheck) { const c = im.cloneNode(true); c.setAttribute("href", url); c.removeAttribute("xlink:href"); c.dataset.dressCheck = "1"; im.replaceWith(c); n++; } }); return n; }, { file, url });
      await page.waitForTimeout(1500);
      return n;
    };
    const tile = await page.screenshot({ clip });
    const swapped = await swap(await flatUrl(rec.color));
    const flat = await page.screenshot({ clip });
    await swap(await flatUrl("#FF00FF"));
    const mag = await page.screenshot({ clip });
    if (process.env.SHOTS) for (const [k, b] of Object.entries({ tile, flat, mag })) writeFileSync(`${process.env.SHOTS}/${rec.id}-${k}.png`, b);
    await page.close();
    if (!swapped) { console.log(`${rec.id}: the tile was not found on the stage`); failed++; continue; }
    const b = await measure(tile, flat, mag, rec.tilePx * rec.cmPerPixel);
    const say = (x) => `${x.off > 0 ? "+" : ""}${(x.off * 100).toFixed(1)}% (${x.atCm.toFixed(0)} cm from the stage's edge)`;
    const pass = Math.abs(b.rows.off) <= LIMIT && Math.abs(b.cols.off) <= LIMIT;
    if (!pass) failed++;
    console.log(`${rec.id}: ${pass ? "PASS" : "FAIL"} | across ${say(b.rows)} | down ${say(b.cols)} | repeat ${b.repeatPx} px on screen (${b.pxPerCm.toFixed(2)} px/cm, r ${b.corr.toFixed(2)})`);
  }
} finally {
  await browser.close();
}
process.exit(failed ? 1 : 0);

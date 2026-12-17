/*
  The visualizer on desktop, a few states of it, for a before/after pixel
  comparison: desktop must not change. Edge at 1440 × 900 in each language
  and theme, and at 1024 × 768 — the first width desktop's layout shows at.

  usage: node deskviz.mjs <baseUrl> <outDir>
*/
import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [base, outDir] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const OPEN = { en: "Try the Visualizer", ar: "ابدأ المعاينة" };
const TAB = { en: ["Extras", "Fabrics"], ar: ["الإضافات", "الأقمشة"] };
const RUNS = [
  ...["en", "ar"].flatMap((lang) => ["light", "dark"].map((theme) => ({ lang, theme, w: 1440, h: 900 }))),
  { lang: "ar", theme: "light", w: 1024, h: 768 },
];

const browser = await chromium.launch({ channel: "msedge" });
for (const r of RUNS) {
  const context = await browser.newContext({ viewport: { width: r.w, height: r.h }, deviceScaleFactor: 1, reducedMotion: "reduce" });
  await context.addInitScript(({ lang, theme }) => {
    localStorage.setItem("mishmishah:locale", lang);
    localStorage.setItem("mishmishah:theme", theme);
    localStorage.setItem("mishmishah:beta-banner", "closed");
  }, r);
  const page = await context.newPage();
  await page.goto(base + "/", { waitUntil: "load" });
  await page.waitForFunction((d) => document.documentElement.dir === d, r.lang === "ar" ? "rtl" : "ltr", { timeout: 20000 });
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await page.waitForTimeout(600);
  /* the home and Discover themselves (round 2: the phone's own home and bar beside them, desktop's unchanged); VIZ_ONLY=1 skips them */
  if (!process.env.VIZ_ONLY) {
    const tag0 = `${r.w}-${r.lang}-${r.theme}`;
    const still = async () => {
      await page.evaluate(() => document.querySelectorAll("nextjs-portal").forEach((e) => e.remove()));
      await page.evaluate(() => Promise.all([...document.images].filter((i) => i.complete).map((i) => i.decode().catch(() => {}))));
      await page.waitForTimeout(1200);
    };
    await still();
    writeFileSync(join(outDir, `${tag0}-0-home.png`), await page.screenshot({ fullPage: true, animations: "disabled" }));
    await page.goto(base + "/discover", { waitUntil: "load" });
    await page.waitForFunction((d) => document.documentElement.dir === d, r.lang === "ar" ? "rtl" : "ltr", { timeout: 20000 });
    await still();
    writeFileSync(join(outDir, `${tag0}-0-discover.png`), await page.screenshot({ animations: "disabled" }));
    await page.goto(base + "/", { waitUntil: "load" });
    await page.waitForFunction((d) => document.documentElement.dir === d, r.lang === "ar" ? "rtl" : "ltr", { timeout: 20000 });
    await page.waitForTimeout(600);
  }
  await page.getByRole("button", { name: OPEN[r.lang] }).first().click();
  await page.waitForSelector("[role=dialog]");
  const d = page.locator("[role=dialog]");
  const tag = `${r.w}-${r.lang}-${r.theme}`;
  const snap = async (name) => {
    await page.evaluate(() => document.querySelectorAll("nextjs-portal").forEach((e) => e.remove()));
    await page.evaluate(() => Promise.all([...document.images].map((i) => i.decode().catch(() => {}))));
    await page.waitForTimeout(3000);
    writeFileSync(join(outDir, `${tag}-${name}.png`), await page.screenshot());
  };
  await page.waitForTimeout(1200);
  await snap("1-open");
  await d.locator('button[aria-controls="viz-row-neckline"]').click();
  await snap("2-neckline");
  await d.getByRole("tab", { name: TAB[r.lang][0] }).click();
  await d.locator('button[aria-controls="viz-row-belt"]').click();
  await snap("3-belt");
  await d.getByRole("tab", { name: TAB[r.lang][1] }).click();
  await snap("4-fabrics");
  await d.locator('input[type="range"]').fill("2.5");
  await snap("5-zoom");
  await context.close();
}
await browser.close();
console.log("done");

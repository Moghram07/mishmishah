/*
  Why «تراجع» sometimes does not take the step back in the app check: the
  same steps as appcheck.mjs up to closing the neckline's sheet, then timed —
  when the toast comes, the longest gap between drawn frames after the close
  (the main thread busy drawing the figure again), when the undo tap lands,
  and when the toast goes.

  With WAIT=1 nothing is tapped: the toast is left to go by itself, and the
  probe says how long it stayed on screen once the figure was drawn again
  (the end of that longest gap). That is the time someone has to see the
  change and take it back.

  usage: node undoprobe.mjs <baseUrl>        WAIT=1 node undoprobe.mjs <baseUrl>
*/
import { webkit, devices } from "playwright";

const [base] = process.argv.slice(2);
const WAIT = process.env.WAIT === "1";
const DEVICE = devices["iPhone 13"];
const W = {
  ar: { menu: "القائمة", viz: "المعاينة", design: "التصميم", evening: "فستان سهرة", customise: "تخصيص", neckline: "فتحة الرقبة", close: "إغلاق", undo: "تراجع", undone: "تم التراجع" },
  en: { menu: "Menu", viz: "Visualizer", design: "Design", evening: "Evening dress", customise: "Customise", neckline: "Neckline", close: "Close", undo: "Undo", undone: "Undone" },
};
const browser = await webkit.launch();
for (const [lang, theme] of [["ar", "light"], ["ar", "dark"], ["en", "light"]]) {
  const w = W[lang];
  const context = await browser.newContext({ ...DEVICE, reducedMotion: "no-preference" });
  await context.addInitScript(
    ({ lang, theme }) => {
      localStorage.setItem("mishmishah:locale", lang);
      localStorage.setItem("mishmishah:theme", theme);
      localStorage.setItem("mishmishah:beta-banner", "closed");
    },
    { lang, theme }
  );
  const page = await context.newPage();
  await page.goto(base + "/", { waitUntil: "load" });
  await page.waitForFunction((dir) => document.documentElement.dir === dir, lang === "ar" ? "rtl" : "ltr", { timeout: 20000 }).catch(() => {});
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await page.waitForTimeout(1500);
  await page.getByRole("button", { name: w.menu, exact: true }).tap();
  await page.waitForTimeout(400);
  await page.getByRole("button", { name: w.viz, exact: true }).tap();
  await page.waitForTimeout(1500);
  const dialog = page.locator("[role=dialog]");
  const bar = (name) => dialog.locator("nav").getByRole("button", { name, exact: true });
  const sheet = dialog.locator("section");
  await bar(w.design).tap();
  await page.waitForTimeout(800);
  await page.waitForFunction(() => { const imgs = [...document.querySelectorAll("[role=dialog] section [role=group] img")]; return imgs.length >= 3 && imgs.every((i) => i.complete && i.naturalWidth > 0); }, null, { timeout: 30000 }).catch(() => {});
  await sheet.getByRole("button", { name: w.evening, exact: true }).tap();
  await page.waitForTimeout(1500);
  await bar(w.design).tap();
  await page.waitForTimeout(800);
  await sheet.getByRole("button", { name: w.customise }).tap();
  await page.waitForTimeout(500);
  await sheet.getByRole("button", { name: new RegExp(`^${w.neckline}`) }).tap();
  await page.waitForFunction(() => { const cards = [...document.querySelectorAll("[role=dialog] section .grid button")]; return cards.length > 0 && cards.every((c) => { const i = c.querySelector("img"); return i && i.complete && i.naturalWidth > 0; }); }, null, { timeout: 90000 }).catch(() => {});
  await sheet.locator(".grid button[aria-pressed=false]").first().tap();
  await page.waitForTimeout(1500);

  /* the clock in the page: every frame drawn, and the toast's coming and going */
  await page.evaluate(() => {
    const log = (window.__probe = { frames: [], status: [] });
    const tick = (t) => { log.frames.push(performance.now()); requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
    let had = false;
    new MutationObserver(() => {
      const s = document.querySelector("[role=dialog] [role=status]");
      if (!!s !== had) { had = !!s; log.status.push([performance.now(), s ? s.textContent.replace(/\s+/g, " ").trim() : "(gone)"]); }
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
  });
  const t0 = await page.evaluate(() => performance.now());
  const wall0 = Date.now();
  await sheet.getByRole("button", { name: w.close, exact: true }).tap();
  const wallClosed = Date.now();
  await dialog.locator("[role=status]").waitFor({ timeout: 5000 }).catch(() => {});
  const wallStatus = Date.now();
  if (WAIT) {
    /* left alone: the toast goes by itself */
    await page.waitForFunction(() => !document.querySelector("[role=dialog] [role=status]"), null, { timeout: 20000, polling: 50 }).catch(() => {});
    await page.waitForTimeout(300);
    const log = await page.evaluate(() => window.__probe);
    const came = log.status.find(([, s]) => s !== "(gone)")?.[0];
    const gone = log.status.find(([t, s]) => t > came && s === "(gone)")?.[0];
    const frames = log.frames.filter((t) => t >= t0 && (gone === undefined || t <= gone));
    let gap = 0, drawnAt = came;
    for (let i = 1; i < frames.length; i++) if (frames[i] - frames[i - 1] > gap) { gap = frames[i] - frames[i - 1]; drawnAt = frames[i]; }
    const s = (ms) => (ms / 1000).toFixed(2);
    console.log(
      `${lang}-${theme}: toast came +${s(came - t0)} s; figure drawn again +${s(drawnAt - t0)} s (a ${Math.round(gap)} ms frame); ` +
        (gone === undefined ? "toast still there after 20 s" : `toast gone +${s(gone - t0)} s; on screen ${s(gone - came)} s in all, ${s(gone - drawnAt)} s once the figure was drawn`)
    );
    await context.close();
    continue;
  }
  let tapErr = "";
  const wallTap = Date.now();
  await dialog.locator("[role=status]").getByRole("button", { name: w.undo, exact: true }).tap({ timeout: 3000 }).catch((e) => { tapErr = String(e).split("\n")[0].slice(0, 120); });
  const wallTapped = Date.now();
  await page.waitForTimeout(6000);
  const log = await page.evaluate(() => window.__probe);
  const after = log.frames.filter((t) => t >= t0);
  let gap = 0, gapAt = 0;
  for (let i = 1; i < after.length; i++) if (after[i] - after[i - 1] > gap) { gap = after[i] - after[i - 1]; gapAt = after[i - 1] - t0; }
  const firstFrame = after.length ? after[0] - t0 : -1;
  console.log(
    `${lang}-${theme}: close tap ${wallClosed - wall0} ms; toast found +${wallStatus - wall0} ms; undo tap ${wallTap - wall0}→${wallTapped - wall0} ms ${tapErr ? `FAILED (${tapErr})` : "ok"}; ` +
      `longest frame gap ${Math.round(gap)} ms from +${Math.round(gapAt)} ms; first frame +${Math.round(firstFrame)} ms; ` +
      `toast: ${log.status.map(([t, s]) => `+${Math.round(t - t0)} «${s}»`).join(", ")}`
  );
  await context.close();
}
await browser.close();

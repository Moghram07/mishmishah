/*
  The app check in WebKit — Safari's engine — on an iPhone profile: every
  page, Arabic and English, light and dark. Part of every round's app check
  from 2026-11-19 (the user's rule), since Chrome's phone view is not Safari.

  For each page: no script errors, nothing wider than the screen, no black
  box (pure black is never drawn anywhere on the site, so any patch of it is
  a layer Safari failed to paint), no CSS blur filter on any element (under
  one, Safari on an iPhone painted the first tile black — 2026-11-19), and
  the page's own check (the hero's words, Discover's fabrics, the
  visualizer's figure and fabrics). Shots of each page's top, and the whole
  home page.

  usage: node appcheck.mjs <baseUrl> <outDir>      e.g. http://localhost:3000
*/
import { webkit, devices } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PNG } from "./png.mjs";
import { checkDesigns } from "./designs.mjs";

const [base, outDir] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const DEVICE = devices["iPhone 13"];
const WORDS = {
  en: { hero: "See the fabric", discover: "Discover", open: "Try the Visualizer", fabrics: "Fabrics", promise: "See the fabric as a dress or a thobe before you buy it", drawn: "Drawn samples", patterns: "Patterns to try", plains: "Plain colours", notFound: "Page not found", home: "Back to home", neckline: "Neckline", whole: "Whole figure", skin: "Skin tone", evening: "Evening dress", reset: "Start over", confirm: "Confirm", cancel: "Cancel", save: "Share", wholeDress: "Whole dress", looks: "Looks", more: "More", full: "Full screen", fabric: "Fabric", design: "Design", back: "Back", close: "Close", customise: "Customise", done: "Done", undo: "Undo", undone: "Undone", filter: "Filter", type: "Type", realFabrics: "Real fabrics", saveImage: "Save image", menu: "Menu", viz: "Visualizer", seeIt: "See it on a design", realSize: "Real size", width: "Width", real: "Real fabric", floral: "Yellow Floral Cotton", pinch: "Pinch to zoom", opened: "We opened the design you were sent", tapHint: "Tap any part to change it", sleeve: "Sleeve", skirt: "Skirt", jacket: "Jacket", pieces: "Garments", top: "Top", topCloth: "Top fabric", bottomCloth: "Bottom fabric", skinPart: "Skin", body: "Mannequin", female: "Female", male: "Male", waist: "Waist" },
  ar: { hero: "جرّب القماش", discover: "اكتشف", open: "ابدأ المعاينة", fabrics: "الأقمشة", promise: "شوف القماش على فستان أو ثوب قبل ما تشتريه", drawn: "عيّنات مرسومة", patterns: "نقشات للتجربة", plains: "ألوان سادة", notFound: "الصفحة غير موجودة", home: "العودة إلى الرئيسية", neckline: "فتحة الرقبة", whole: "المجسّم كاملًا", skin: "لون البشرة", evening: "فستان سهرة", reset: "البدء من جديد", confirm: "تأكيد", cancel: "إلغاء", save: "مشاركة", wholeDress: "الفستان كله", looks: "تصاميم جاهزة", more: "المزيد", full: "ملء الشاشة", fabric: "القماش", design: "التصميم", back: "رجوع", close: "إغلاق", customise: "تخصيص", done: "تم", undo: "تراجع", undone: "تم التراجع", filter: "تصفية", type: "النوع", realFabrics: "أقمشة حقيقية", saveImage: "حفظ الصورة", menu: "القائمة", viz: "المعاينة", seeIt: "شوفه على تصميم", realSize: "بالحجم الحقيقي", width: "العرض", real: "قماش حقيقي", floral: "", pinch: "قرّب بإصبعين", opened: "فتحنا التصميم المرسل", tapHint: "اضغط على أي جزء لتغييره", sleeve: "الكم", skirt: "التنورة", jacket: "جاكيت", pieces: "القطع", top: "الأعلى", topCloth: "قماش الأعلى", bottomCloth: "قماش الأسفل", skinPart: "البشرة", body: "المجسم", female: "نسائي", male: "رجالي", waist: "الخصر" },
};

const results = [];
const expect = (ok, what) => results.push(`${ok ? "PASS" : "FAIL"} ${what}`);
/*
  A timed word's clock (2026-12-17): every frame drawn, and when its words
  show and go. Its time should start once the figure is drawn, which WebKit
  here can take seconds over: the end of the longest gap between frames
  while it shows, the frame that first carried it counted. Self-contained:
  run in the page, as a script before its own or on a page already open.
  And every change to the figure (2026-12-31): anything inside the stage's
  own svg, or an svg put into the stage — for a word that comes once the
  figure is drawn (`lifeOf`'s `afterFigure`).
*/
const lifeClock = ({ key, sel, words, exact }) => {
  const log = (window[key] = { frames: [], seen: [], figure: [], stop: false });
  const tick = () => {
    log.frames.push(performance.now());
    if (!log.stop) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  let was = null;
  const read = () => {
    const on = [...document.querySelectorAll(sel)].some((e) => (exact ? e.textContent.trim() === words : e.textContent.includes(words)));
    if (on !== was) log.seen.push([performance.now(), (was = on)]);
  };
  log.observer = new MutationObserver(read);
  log.observer.observe(document, { subtree: true, childList: true, characterData: true });
  /* the figure's own svg — the one with the garments in it — not the hint's icon or a button's */
  const figureSvg = (s) => {
    while (s && s.parentElement?.closest("svg")) s = s.parentElement.closest("svg");
    return !!s && !!s.querySelector("[data-garment]");
  };
  const figureChange = (r) => {
    const el = r.target.nodeType === 1 ? r.target : r.target.parentElement;
    if (!el || !el.closest("[role=dialog]")) return false;
    if (el.closest("svg")) return figureSvg(el.closest("svg"));
    return [...r.addedNodes].some((n) => n.nodeType === 1 && (n.matches("svg") ? figureSvg(n) : !!n.querySelector("svg [data-garment]")));
  };
  log.figureObserver = new MutationObserver((rs) => {
    if (rs.some(figureChange)) log.figure.push(performance.now());
  });
  log.figureObserver.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
  read();
};
const cameAndWent = (key) => {
  const seen = window[key]?.seen ?? [];
  const i = seen.findIndex(([, on]) => on);
  return i >= 0 && seen.slice(i + 1).some(([, on]) => !on);
};
/*
  `afterFigure` (2026-12-31): a word that comes once the figure is drawn — the pinch hint, after the tap
  hint — and goes before the figure changes counts from the second frame after it came, as the app's own
  `afterShown` does. Its longest frame was other work then (a look picture drawn in a quiet moment, ~0.27 s):
  counted from it, the pinch hint read 2.7 and 2.3 s, while it showed 3.6 s in all, 3.2 s of them after its
  frame. The figure changed while it showed, the longest gap as before.
*/
const lifeOf = (arg) => {
  const { key, afterFigure = false } = typeof arg === "string" ? { key: arg } : arg;
  const log = window[key];
  log.stop = true;
  log.observer.disconnect();
  log.figureObserver.disconnect();
  const came = log.seen.find(([, on]) => on)?.[0];
  const gone = log.seen.find(([t, on]) => came !== undefined && t > came && !on)?.[0];
  if (came === undefined || gone === undefined) return null;
  const frames = [log.frames.filter((t) => t <= came).pop() ?? came, ...log.frames.filter((t) => t > came && t <= gone)];
  let gap = 0, drawnAt = came;
  for (let i = 1; i < frames.length; i++) if (frames[i] - frames[i - 1] > gap) { gap = frames[i] - frames[i - 1]; drawnAt = frames[i]; }
  const drawnBefore = afterFigure && !log.figure.some((t) => t > came && t <= gone);
  if (drawnBefore) drawnAt = log.frames.filter((t) => t > came)[1] ?? gone;
  return { shown: gone - drawnAt, gap, total: gone - came, drawnBefore };
};
const lifeSays = (life, tag, what, least) =>
  expect(
    life !== null && life.shown >= least,
    life === null
      ? `${tag} ${what} shows and goes by itself (it never came, or never went)`
      : life.drawnBefore
        ? `${tag} ${what} stays ${(life.shown / 1000).toFixed(1)} s from its frame, the figure drawn before it came and not changed while it showed (longest frame ${Math.round(life.gap)} ms; ${(life.total / 1000).toFixed(1)} s in all)`
        : `${tag} ${what} stays ${(life.shown / 1000).toFixed(1)} s once the figure is drawn (a ${Math.round(life.gap)} ms frame; ${(life.total / 1000).toFixed(1)} s in all)`
  );
const browser = await webkit.launch();
for (const lang of ["ar", "en"]) {
  for (const theme of ["light", "dark"]) {
    const w = WORDS[lang];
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
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e).slice(0, 160)));
    const tag = `${lang}-${theme}`;
    const settle = async () => {
      /* the page is served in English and turns to the chosen language once it starts */
      await page.waitForFunction((dir) => document.documentElement.dir === dir, lang === "ar" ? "rtl" : "ltr", { timeout: 20000 }).catch(() => {});
      await page.evaluate(() => document.fonts.ready.then(() => true));
      await page.waitForTimeout(1500);
      await page.evaluate(() => Promise.all([...document.images].map((i) => (i.complete ? i.decode().catch(() => {}) : new Promise((r) => i.addEventListener("load", r, { once: true }))))));
      await page.waitForTimeout(400);
    };
    /* the dev server's own button is not the site's */
    const noDevButton = (p) => p.evaluate(() => document.querySelectorAll("nextjs-portal").forEach((e) => e.remove()));
    const blackCheck = (png, name) => {
      const blocks = PNG.blackBlocks(png);
      expect(blocks.count === 0, `${tag} ${name}: no black box (${blocks.count ? `solid black in ${blocks.box.join(",")}` : "none"}; ${PNG.blackBox(png).count} pure-black px in all)`);
    };
    const shoot = async (name, fullPage = false) => {
      await noDevButton(page);
      await page.waitForTimeout(200);
      const png = await page.screenshot({ fullPage });
      writeFileSync(join(outDir, `${tag}-${name}.png`), png);
      blackCheck(png, name);
    };
    const common = async (path, p = page) => {
      const wide = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(wide <= 0, `${tag} ${path}: nothing wider than the screen (${wide} px over)`);
      const bar = await p.evaluate(() => {
        const h = document.querySelector("header");
        if (!h) return null;
        const s = getComputedStyle(h);
        const glass = h.firstElementChild;
        const g = glass && getComputedStyle(glass);
        return { bar: s.backdropFilter || s.webkitBackdropFilter || "none", glass: g ? g.backdropFilter || g.webkitBackdropFilter || "none" : "none" };
      });
      /* no CSS blur filter anywhere (2026-11-19: under one, Safari on an iPhone painted the first tile black) */
      const blurred = await p.evaluate(() => [...document.querySelectorAll("*")].filter((e) => /blur\(/.test(getComputedStyle(e).filter)).map((e) => e.tagName.toLowerCase() + "." + String(e.className).split(" ").slice(0, 3).join(".")));
      expect(blurred.length === 0, `${tag} ${path}: no blur filter on any element${blurred.length ? ` — ${blurred.slice(0, 3).join(", ")}` : ""}`);
    };

    /*
      The phone's home (2026-12-13): its own header and menu, no site bar; one line on what Mishmishah
      does; the real fabric beside its dress, drawn in it, with one button; then the drawn samples, said
      once in each heading — the patterns in a row, the plain colours in rounds; no colour filter.
    */
    await page.goto(base + "/", { waitUntil: "load" });
    await settle();
    expect((await page.locator("h1:visible").first().textContent())?.trim() === w.promise, `${tag} /: the phone's home says what Mishmishah does: «${w.promise}»`);
    const siteBar = await page.evaluate(() => [...document.querySelectorAll("header")].filter((h) => h.getBoundingClientRect().height > 0 && h.querySelector('a[href="/discover"]')).length);
    expect(siteBar === 0, `${tag} /: the site's bar steps aside on the phone's home`);
    const dressDrawn = await page.waitForFunction(() => document.querySelector("[data-dress-tile] img")?.complete, null, { timeout: 15000 }).then(() => true).catch(() => false);
    expect(dressDrawn, `${tag} /: the first tile's dress is drawn in its fabric`);
    const firstTile = await page.evaluate(() => document.querySelector('a[href^="/fabrics/"]:not([hidden])')?.hasAttribute("data-dress-tile"));
    expect(firstTile === true, `${tag} /: the dress is the first tile`);
    const homeBits = await page.evaluate((w) => {
      const seen = (e) => e.getBoundingClientRect().height > 0;
      const heads = [...document.querySelectorAll("h2")].filter(seen).map((h) => h.textContent.trim());
      const notes = [...document.querySelectorAll("span")].filter((e) => seen(e) && e.textContent.trim() === w.drawn).length;
      const pressed = [...document.querySelectorAll("[aria-pressed]")].filter(seen).length;
      const buttons = [...document.querySelectorAll("button")].filter((b) => seen(b) && b.textContent.trim() === w.seeIt);
      const b = buttons[0]?.getBoundingClientRect();
      return { heads, notes, pressed, buttons: buttons.length, buttonBottom: b ? Math.round(b.bottom) : null, screen: innerHeight };
    }, w);
    expect(homeBits.pressed === 0, `${tag} /: no colour filter on the home (${homeBits.pressed} pressable)`);
    expect(homeBits.heads.includes(w.patterns) && homeBits.heads.includes(w.plains) && homeBits.notes === 2, `${tag} /: «${w.patterns}» and «${w.plains}», each said once to be «${w.drawn}» (${homeBits.notes})`);
    expect(homeBits.buttons === 1 && homeBits.buttonBottom !== null && homeBits.buttonBottom <= homeBits.screen, `${tag} /: one «${w.seeIt}», whole on the first screen (bottom ${homeBits.buttonBottom} of ${homeBits.screen})`);
    await common("/");
    await shoot("home");
    await shoot("home-full", true);
    await page.getByRole("button", { name: w.menu, exact: true }).tap();
    await page.waitForTimeout(500);
    const menuRows = await page.locator("[role=dialog] li").count();
    expect(menuRows === 6, `${tag} /: the menu holds the pages, the language, the theme, selling and the beta (${menuRows} rows)`);
    await shoot("home-menu");
    await page.getByRole("button", { name: w.close, exact: true }).tap();
    await page.waitForTimeout(300);

    /* a fabric's page: the fabric big, its real size with the 5 cm bar, what it is, one button */
    await page.goto(base + "/fabrics/fb-yellow-floral-cotton", { waitUntil: "load" });
    await settle();
    const fabricRows = await page.locator("dl dt").allTextContents();
    expect(fabricRows.length === 3 && fabricRows.includes(w.width), `${tag} /fabrics: the type, the width, the source (${fabricRows.join(" · ")})`);
    expect((await page.getByRole("button", { name: w.seeIt }).count()) === 1, `${tag} /fabrics: one button «${w.seeIt}»`);
    await common("/fabrics");
    await shoot("fabric");
    await page.getByRole("button", { name: w.realSize }).tap();
    await page.waitForTimeout(800);
    const fiveCm = await page.evaluate(() => [...document.querySelectorAll("div.fixed div.h-2")].map((d) => d.getBoundingClientRect().width)[0] ?? 0);
    expect(fiveCm > 250 && fiveCm < 350, `${tag} /fabrics: a 5 cm bar at the real size (${Math.round(fiveCm)} px)`);
    await shoot("fabric-real");
    await page.getByRole("button", { name: w.close, exact: true }).tap();
    await page.waitForTimeout(300);
    /*
      The visualizer's first opening on this phone says «قرّب بإصبعين», Pinch to zoom (2026-12-17): its 3.2 s start once
      the figure is drawn, so a first visit on a slow phone still sees it. Before, its time ran while
      the figure was drawn. Waited out before the shot: a screenshot here can hold frames back too.
    */
    /* and first, «اضغط على أي جزء لتغييره», Tap any part to change it (2026-12-25): its own 3.2 s, the same way */
    await page.evaluate(lifeClock, { key: "__tapHintLife", sel: "[role=dialog] div", words: w.tapHint, exact: true });
    await page.evaluate(lifeClock, { key: "__hintLife", sel: "[role=dialog] div", words: w.pinch, exact: true });
    await page.getByRole("button", { name: w.seeIt }).tap();
    await page.waitForFunction(cameAndWent, "__tapHintLife", { timeout: 20000, polling: 50 }).catch(() => {});
    await page.waitForFunction(cameAndWent, "__hintLife", { timeout: 20000, polling: 50 }).catch(() => {});
    lifeSays(await page.evaluate(lifeOf, "__tapHintLife"), tag, `/fabrics → visualizer: «${w.tapHint}»`, 3100);
    lifeSays(await page.evaluate(lifeOf, { key: "__hintLife", afterFigure: true }), tag, `/fabrics → visualizer: «${w.pinch}», after it`, 3100);
    await page.waitForTimeout(300);
    const opened = await page.locator("[role=dialog] svg").count();
    expect(opened > 0, `${tag} /fabrics: «${w.seeIt}» opens the visualizer on it`);
    await shoot("fabric-visualizer");

    /* Discover */
    await page.goto(base + "/discover", { waitUntil: "load" });
    await settle();
    const cards = await page.locator("article").count();
    expect(cards === 68, `${tag} /discover: ${cards} fabrics`);
    await common("/discover");
    await shoot("discover");

    /* the visualizer page, then the visualizer itself */
    await page.goto(base + "/visualizer", { waitUntil: "load" });
    await settle();
    await common("/visualizer");
    await shoot("visualizer-page");
    await page.goto(base + "/", { waitUntil: "load" });
    await settle();
    /* the phone's home opens it from its menu */
    await page.getByRole("button", { name: w.menu, exact: true }).tap();
    await page.waitForTimeout(400);
    await page.getByRole("button", { name: w.viz, exact: true }).tap();
    await page.waitForTimeout(1500);
    const dialog = page.locator("[role=dialog]");
    /* the dev server's own button sits over the fabrics tab in Arabic: not the site's */
    await noDevButton(page);
    const figure = await dialog.locator("svg").count();
    expect(figure > 0, `${tag} visualizer: the figure is drawn`);

    /*
      The phone's visualizer, rebuilt from the journey (2026-12-11, mobile-new): on the figure only «رجوع»,
      one bar «القماش · التصميم · مشاركة» at the bottom; each opens a sheet. Fabrics, a part's options and
      the skin tone go on as they are tapped and the sheet stays; a look goes on and the sheet goes; whatever
      one opening of a sheet changed is one step, «تم · تراجع» as it closes.
    */
    const layout = await dialog.evaluate((d) => {
      const nav = d.querySelector("nav");
      const r = nav && nav.getBoundingClientRect();
      // the figure as it is on screen: the phone's stage is drawn smaller and scaled up (2× pixels)
      const svg = [...d.querySelectorAll("svg")].sort((a, b) => b.getBoundingClientRect().height - a.getBoundingClientRect().height)[0];
      /* the frame shown: the pictures' (data-frame, 2027-01-01) — the drawing itself stays at the whole figure, hidden */
      const vh = Number((d.querySelector("[data-frame]")?.getAttribute("data-frame") || svg.getAttribute("viewBox")).split(" ")[3]);
      const shown = [...d.querySelectorAll("button, a, input")].filter((e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0; });
      const small = shown.filter((e) => { const b = e.getBoundingClientRect(); return Math.min(b.width, b.height) < 44; }).map((e) => (e.getAttribute("aria-label") || e.textContent || "").trim().slice(0, 20));
      return {
        bar: nav ? [...nav.querySelectorAll("button")].map((b) => b.textContent.trim()) : [],
        atBottom: r ? Math.abs(r.bottom - innerHeight) < 2 : false,
        figurePx: Math.round((910 * svg.getBoundingClientRect().height) / vh),
        controls: shown.map((e) => (e.getAttribute("aria-label") || e.textContent || "").trim().slice(0, 20)),
        small,
      };
    });
    expect(layout.atBottom && layout.bar.join(" · ") === [w.fabric, w.design, w.save].join(" · "), `${tag} visualizer: one bar at the bottom, «${layout.bar.join(" · ")}»`);
    /* «رجوع», the figure's pill (2026-12-26), and the bar's three */
    expect(layout.controls.length === 5 && layout.controls.includes(w.back) && layout.controls.includes(`${w.body}: ${w.female}`), `${tag} visualizer: five controls on the figure's screen — «${w.back}», the figure's pill and the bar (${layout.controls.join(" | ")})`);
    expect(layout.figurePx >= 280, `${tag} visualizer: the figure is drawn ${layout.figurePx} px tall`);
    expect(layout.small.length === 0, `${tag} visualizer: every control at least 44 px${layout.small.length ? ` — ${layout.small.slice(0, 4).join(", ")}` : ""}`);
    await common("visualizer");

    const bar = (name) => dialog.locator("nav").getByRole("button", { name, exact: true });
    const sheet = dialog.locator("section");
    /* the figure's height as shown on screen, crown to floor: framing a part shows it bigger — the frame the pictures show (data-frame) */
    const viewWidth = () => dialog.evaluate((d) => { const svg = [...d.querySelectorAll("svg")].sort((a, b) => b.getBoundingClientRect().height - a.getBoundingClientRect().height)[0]; return Math.round((910 * svg.getBoundingClientRect().height) / Number((d.querySelector("[data-frame]")?.getAttribute("data-frame") || svg.getAttribute("viewBox")).split(" ")[3])); });
    const toastText = () => dialog.evaluate((d) => d.querySelector("[role=status]")?.textContent.replace(/\s+/g, " ").trim() ?? "");
    const whole = await viewWidth();

    /*
      «التصميم»: a look on, the looks drawn in the fabric; one tap puts a look on and the sheet goes, «تم · تراجع».
      The pressed look counted with its picture, or with its place in the fabric's colour while it is drawn
      (2026-12-31): the looks are drawn one at a time in quiet moments, and a sheet opened as the figure is
      first drawn can be up before its picture is — the shimmer this looked for went on 2026-12-12. The
      pressed look's own picture is then waited for with the rest.
    */
    /*
      How long the pressed look's picture really took (2026-12-31, the user's ask: so a slowdown can't hide):
      from the tap on «التصميم» to the frame it is first drawn in, timed in the page, and printed with the check.
    */
    await page.evaluate(() => {
      const clock = (window.__pressedLook = { tap: null, drawn: null, stop: false });
      /* the tap's own moment, whichever of its events comes first */
      for (const type of ["pointerup", "touchend", "click"]) addEventListener(type, () => (clock.tap ??= performance.now()), { capture: true, once: true });
      const tick = () => {
        const img = document.querySelector("[role=dialog] section [role=group] button[aria-pressed=true] img");
        if (clock.tap !== null && clock.drawn === null && img && img.complete && img.naturalWidth > 0) clock.drawn = performance.now();
        if (!clock.stop && clock.drawn === null) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    await bar(w.design).tap();
    await page.waitForTimeout(800);
    const lookOn = await sheet.evaluate((s) => [...s.querySelectorAll("[role=group] button[aria-pressed=true] img, [role=group] button[aria-pressed=true] span[style*=background-color]")].length);
    expect(lookOn === 1, `${tag} visualizer: it opens on a look, pressed in «${w.design}»`);
    const drawn = await page
      .waitForFunction(() => { const imgs = [...document.querySelectorAll("[role=dialog] section [role=group] img")]; return imgs.length >= 3 && imgs.every((i) => i.complete && i.naturalWidth > 0) && !!document.querySelector("[role=dialog] section [role=group] button[aria-pressed=true] img"); }, null, { timeout: 30000 })
      .then(() => true, () => false);
    const pressedMs = await page.evaluate(() => {
      const c = window.__pressedLook;
      c.stop = true;
      return c.tap !== null && c.drawn !== null ? Math.round(c.drawn - c.tap) : null;
    });
    const pics = await sheet.evaluate((s) => [...s.querySelectorAll("[role=group] img")].map((i) => i.src.slice(0, 5)));
    expect(drawn && pics.every((s) => s === "blob:"), `${tag} visualizer: the looks drawn in the fabric (${pics.length} pictures, ${pics.filter((s) => s === "blob:").length} made here; the pressed look's picture ${pressedMs === null ? "never drawn" : `in ${(pressedMs / 1000).toFixed(2)} s after the tap`})`);
    await sheet.getByRole("button", { name: w.evening, exact: true }).tap();
    await page.waitForTimeout(1500);
    const afterLook = await toastText();
    expect((await sheet.count()) === 0 && afterLook.includes(w.done) && afterLook.includes(w.undo), `${tag} visualizer: a look goes on in one tap, the sheet goes, «${afterLook}»`);
    await bar(w.design).tap();
    await page.waitForTimeout(800);
    expect((await sheet.getByRole("button", { name: w.evening, exact: true }).getAttribute("aria-pressed")) === "true", `${tag} visualizer: the evening dress is on`);

    /* «تخصيص» → the neckline: framed, tried and kept open; closed, the whole figure and one step back */
    await sheet.getByRole("button", { name: w.customise }).tap();
    await page.waitForTimeout(500);
    /* the whole figure in the stage the sheet leaves: what the close-up is measured against */
    const listed = await viewWidth();
    await sheet.getByRole("button", { name: new RegExp(`^${w.neckline}`) }).tap();
    /* the close-up comes once the figure is drawn again, which WebKit here can take seconds over */
    await page.waitForFunction((least) => { const d = document.querySelector("[role=dialog]"); const svg = [...d.querySelectorAll("svg")].sort((a, b) => b.getBoundingClientRect().height - a.getBoundingClientRect().height)[0]; return (910 * svg.getBoundingClientRect().height) / Number((d.querySelector("[data-frame]")?.getAttribute("data-frame") || svg.getAttribute("viewBox")).split(" ")[3]) > least; }, listed * 1.5, { timeout: 20000 }).catch(() => {});
    const framed = await viewWidth();
    expect(framed > listed * 1.5, `${tag} visualizer: choosing the neckline frames it (the figure drawn ${framed} px tall, ${listed} whole above the sheet)`);
    /* its options drawn in the dress's own cloth (round 2): every card a picture once drawn — waited for, so what follows is not kept behind them */
    const optionPictures = await page.waitForFunction(() => { const cards = [...document.querySelectorAll("[role=dialog] section .grid button")]; return cards.length > 0 && cards.every((c) => { const i = c.querySelector("img"); return i && i.complete && i.naturalWidth > 0; }) ? cards.length : 0; }, null, { timeout: 90000 }).then((h) => h.jsonValue()).catch(() => 0);
    expect(optionPictures > 3, `${tag} visualizer: the neckline's options drawn in the dress's cloth (${optionPictures} pictures)`);
    const option = sheet.locator(".grid button[aria-pressed=false]").first();
    const optionName = (await option.textContent()).trim();
    await option.tap();
    await page.waitForTimeout(1500);
    expect((await sheet.count()) === 1 && (await sheet.getByRole("button", { name: optionName, exact: true }).getAttribute("aria-pressed")) === "true", `${tag} visualizer: «${optionName}» goes on and the sheet stays to try the next`);
    await sheet.getByRole("button", { name: w.close, exact: true }).tap();
    /*
      the toast lives 4 s: read it and take the step back at once. Just after
      it comes, WebKit here draws the whole figure again with no frame for
      about 1.9 s, and the tap waits that out: it landed 2.5 s after the toast
      came (undoprobe.mjs, 2026-12-17, every theme), so the 3 s limit it had
      failed it now and then — ar-dark on 0e47d70, ar-light on b7b6b05, the
      app's undo working each time. 6 s waits out a slower draw; a tap that
      still misses means the toast went before it could be tapped.
    */
    await dialog.locator("[role=status]").waitFor({ timeout: 5000 }).catch(() => {});
    const closed = await toastText();
    /* the clock for «تم التراجع» below: every frame drawn, and the toast's words as they change */
    await page.evaluate(() => {
      const log = (window.__toastLife = { frames: [], status: [], pictures: [], stop: false });
      const tick = () => {
        log.frames.push(performance.now());
        if (!log.stop) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
      let was = null;
      const read = () => {
        const s = document.querySelector("[role=dialog] [role=status]");
        const text = s ? s.textContent.replace(/\s+/g, " ").trim() : "";
        if (text !== was) log.status.push([performance.now(), (was = text)]);
      };
      /* and each soft picture of the figure as it comes on screen */
      log.observer = new MutationObserver((records) => {
        for (const r of records) for (const n of r.addedNodes) if (n.nodeType === 1 && n.matches("canvas[data-picture=soft]")) log.pictures.push(performance.now());
        read();
      });
      log.observer.observe(document.body, { subtree: true, childList: true, characterData: true });
    });
    await dialog.locator("[role=status]").getByRole("button", { name: w.undo, exact: true }).tap({ timeout: 6000 }).catch(() => {});
    await page.waitForFunction((whole) => { const d = document.querySelector("[role=dialog]"); const svg = [...d.querySelectorAll("svg")].sort((a, b) => b.getBoundingClientRect().height - a.getBoundingClientRect().height)[0]; return Math.abs((910 * svg.getBoundingClientRect().height) / Number((d.querySelector("[data-frame]")?.getAttribute("data-frame") || svg.getAttribute("viewBox")).split(" ")[3]) - whole) <= 2; }, whole, { timeout: 20000 }).catch(() => {});
    expect(Math.abs((await viewWidth()) - whole) <= 2 && closed.includes(w.done), `${tag} visualizer: closed, the whole figure again and «${closed}»`);
    const undone = await toastText();
    expect(undone.includes(w.undone), `${tag} visualizer: «${w.undo}» takes the sheet's change back — «${undone}»`);
    /*
      The toast's 4 s start once the figure is drawn again (2026-12-17): the
      undo draws the figure again, and «تم التراجع» stays its full time
      after that frame, the longest gap between frames after it came. Before
      the fix, its time ran while the figure was drawn: about 1.5 s of the
      4 s were gone by the time WebKit here had drawn it.
      On the phone the figure is pictures (2027-01-01): drawn again once the
      undone design's soft picture comes on screen, counted from the second
      frame after it, as the app's afterShown does. Its longest frame can be
      other work then, such as a look picture drawn after it (an 886 ms frame
      made it read 3.2 s once, en-dark).
    */
    await page.waitForFunction(() => !document.querySelector("[role=dialog] [role=status]"), null, { timeout: 20000, polling: 50 }).catch(() => {});
    const life = await page.evaluate((undoneWord) => {
      const log = window.__toastLife;
      log.stop = true;
      log.observer.disconnect();
      const came = log.status.find(([, s]) => s.includes(undoneWord))?.[0];
      const gone = log.status.find(([t, s]) => came !== undefined && t > came && s === "")?.[0];
      if (came === undefined || gone === undefined) return null;
      const frames = log.frames.filter((t) => t >= came && t <= gone);
      let gap = 0, drawnAt = came;
      for (let i = 1; i < frames.length; i++) if (frames[i] - frames[i - 1] > gap) { gap = frames[i] - frames[i - 1]; drawnAt = frames[i]; }
      const picture = log.pictures.filter((t) => t >= came && t <= gone).pop();
      if (picture !== undefined) drawnAt = log.frames.filter((t) => t > picture)[1] ?? gone;
      return { shown: gone - drawnAt, gap, total: gone - came, picture: picture !== undefined };
    }, w.undone);
    expect(
      life !== null && life.shown >= 3900,
      life === null
        ? `${tag} visualizer: «${w.undone}» goes by itself (it came, or went, unseen)`
        : life.picture
          ? `${tag} visualizer: «${w.undone}» stays ${(life.shown / 1000).toFixed(1)} s once the figure's picture is on screen again (longest frame ${Math.round(life.gap)} ms; ${(life.total / 1000).toFixed(1)} s in all)`
          : `${tag} visualizer: «${w.undone}» stays ${(life.shown / 1000).toFixed(1)} s once the figure is drawn again (a ${Math.round(life.gap)} ms frame; ${(life.total / 1000).toFixed(1)} s in all)`
    );

    /* the skin tone, starting again asking first, Escape putting the sheet away alone */
    await bar(w.design).tap();
    await page.waitForTimeout(600);
    await sheet.getByRole("button", { name: new RegExp(`^${w.skin}`) }).tap();
    await page.waitForTimeout(400);
    expect((await sheet.locator(".grid button[aria-label]").count()) === 10, `${tag} visualizer: «${w.skin}» offers all ten tones`);
    await sheet.getByRole("button", { name: w.back, exact: true }).tap();
    await page.waitForTimeout(400);
    await sheet.getByRole("button", { name: w.reset }).tap();
    await page.waitForTimeout(300);
    const asks = (await sheet.getByRole("button", { name: w.confirm }).count()) === 1;
    await sheet.getByRole("button", { name: w.cancel, exact: true }).tap();
    await page.waitForTimeout(300);
    expect(asks && (await sheet.getByRole("button", { name: w.evening, exact: true }).getAttribute("aria-pressed")) === "true", `${tag} visualizer: starting again asks «${w.confirm}» first, and «${w.cancel}» keeps the design`);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(400);
    expect((await sheet.count()) === 0 && (await page.locator("[role=dialog]").count()) === 1, `${tag} visualizer: Escape puts the sheet away alone — the visualizer stays open`);

    /* «القماش»: big pictures two to a row, the filters behind one button, a fabric on with the sheet staying */
    await bar(w.fabric).tap();
    await page.waitForTimeout(1200);
    const fabricsSheet = await dialog.evaluate((d) => {
      const s = d.querySelector("section");
      const small = [...s.querySelectorAll("button")]
        .filter((e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 && b.bottom > 0 && b.top < innerHeight && Math.min(b.width, b.height) < 44; })
        .map((e) => (e.getAttribute("aria-label") || e.textContent || "").trim().slice(0, 20));
      return { tiles: s.querySelectorAll("div.grid.grid-cols-2 > button").length, small };
    });
    expect(fabricsSheet.tiles === 68, `${tag} visualizer: ${fabricsSheet.tiles} fabrics to pick, two to a row`);
    expect(fabricsSheet.small.length === 0, `${tag} visualizer: every fabrics control at least 44 px${fabricsSheet.small.length ? ` — ${fabricsSheet.small.slice(0, 4).join(", ")}` : ""}`);
    await sheet.getByRole("button", { name: new RegExp(`^${w.filter}`) }).tap();
    await page.waitForTimeout(500);
    const groups = await sheet.evaluate((s) => [...s.querySelectorAll("[role=group]")].map((g) => g.getAttribute("aria-label")));
    expect(groups.includes(w.type) && (await sheet.getByRole("button", { name: new RegExp(w.realFabrics) }).count()) === 1, `${tag} visualizer: «${w.filter}» holds the type, the pattern and «${w.realFabrics}» (${groups.join(", ")})`);
    await sheet.getByRole("button", { name: w.back, exact: true }).tap();
    await page.waitForTimeout(500);
    await sheet.locator("div.grid.grid-cols-2 > button").nth(10).tap();
    await page.waitForTimeout(1500);
    expect((await sheet.count()) === 1 && (await sheet.locator("div.grid.grid-cols-2 > button").nth(10).getAttribute("aria-pressed")) === "true", `${tag} visualizer: a fabric goes on and the sheet stays to try the next`);
    await shoot("visualizer");
    await sheet.getByRole("button", { name: w.close, exact: true }).tap();
    await page.waitForTimeout(800);

    /* «مشاركة»: the picture that will be sent, and one button */
    await bar(w.save).tap();
    const card = await page
      .waitForFunction(() => { const i = document.querySelector("[role=dialog] section img"); return !!i && i.complete && i.naturalWidth > 0; }, null, { timeout: 45000 })
      .then(() => true, () => false);
    expect(card && (await sheet.getByRole("button", { name: new RegExp(`^(${w.save}|${w.saveImage})$`) }).count()) === 1, `${tag} visualizer: «${w.save}» shows the picture to send, and one button`);
    await sheet.getByRole("button", { name: w.close, exact: true }).tap();
    await page.waitForTimeout(400);

    /*
      A tap on a part of the figure points at it (2026-12-26): the part lights up at once — within 0.3 s,
      or not at all (round 4) — and a bubble beside it names it, with «التصميم» and its cloth — «قماش الأعلى» for a sleeve — or, for the skin,
      «لون البشرة»; nothing opens until one is tapped, and each opens its sheet. With a sheet open a tap on
      another part switches the sheet to it. The empty background, a pinch and a drag do nothing. Then the
      figure's pill: «رجالي» puts him on, «تم · تراجع» says so, «نسائي» brings her back as she was.
      On the plain look in the yellow floral, from its page, in a tab of its own. Each part is found on
      the figure as drawn — its `data-` names, under each point — and its bubble shot. The bubble's 4 s
      are held on this page (its 4 s timers wait): a shot here can take longer than that.
    */
    const tp = await context.newPage();
    tp.on("pageerror", (e) => errors.push(String(e).slice(0, 160)));
    await tp.addInitScript(() => {
      const real = window.setTimeout.bind(window);
      window.setTimeout = (fn, ms, ...rest) => (ms === 4000 ? 0 : real(fn, ms, ...rest));
      /* the glows as the diagnostic mode hears of them: drawn, failed, or skipped — not ready 0.3 s after the tap */
      window.__glows = [];
      window.__diagStage = (r) => r.kind === "glow" && window.__glows.push({ ...r, t: performance.now() });
    });
    await tp.goto(base + "/fabrics/fb-yellow-floral-cotton", { waitUntil: "load" });
    await tp.waitForFunction((dir) => document.documentElement.dir === dir, lang === "ar" ? "rtl" : "ltr", { timeout: 20000 }).catch(() => {});
    await tp.waitForTimeout(1500);
    await tp.getByRole("button", { name: w.seeIt }).tap();
    await tp.waitForFunction(() => document.querySelectorAll("[role=dialog] [data-garment]").length > 0, null, { timeout: 30000 }).catch(() => {});
    await tp.waitForTimeout(3000);
    const tapSheet = tp.locator("[role=dialog] section");
    const sheetTitle = () => tp.evaluate(() => document.querySelector("[role=dialog] section h2")?.textContent ?? null);
    const closeSheet = async () => {
      if (await tapSheet.count()) await tapSheet.getByRole("button", { name: w.close, exact: true }).tap();
      await tp.waitForTimeout(1500);
    };
    /*
      where each part is: every 4 px over the stage as it shows, the top garment region whose silhouette —
      the shapes of the mask it is drawn through — holds the point, as the app asks; else the skin. The
      stage shows pictures (2027-01-01): a point on screen goes through the frame they show (data-frame)
      to the figure's own units, and the skin is asked of the drawing — hidden, at the whole figure — where
      that point lies in it, made visible for the asking, as the app does
    */
    const spots = () =>
      tp.evaluate(() => {
        const d = document.querySelector("[role=dialog]");
        const svg = [...d.querySelectorAll("svg")].sort((a, b) => b.getBoundingClientRect().height - a.getBoundingClientRect().height)[0];
        const r = svg.getBoundingClientRect();
        const s = d.querySelector(".touch-none").getBoundingClientRect();
        const [left, top, right, bottom] = [Math.max(r.left, s.left), Math.max(r.top, s.top), Math.min(r.right, s.right), Math.min(r.bottom, s.bottom)];
        const frame = d.querySelector("[data-frame]")?.getAttribute("data-frame");
        const toCanvas = (() => {
          if (!frame) return svg.getScreenCTM().inverse();
          const [vx, vy, vw, vh] = frame.split(/[\s,]+/).map(Number);
          const k = Math.min(r.width / vw, r.height / vh);
          const [x0, y0] = [r.left + (r.width - vw * k) / 2, r.top + (r.height - vh * k) / 2];
          return new DOMMatrix([1 / k, 0, 0, 1 / k, vx - x0 / k, vy - y0 / k]);
        })();
        const toDrawing = svg.getScreenCTM();
        const was = svg.style.visibility;
        svg.style.visibility = "visible";
        const inMask = (id, p) => {
          const m = document.getElementById(id);
          return !!m && [...m.querySelectorAll("path, rect, ellipse, circle, polygon")].some((el) => {
            let t = new DOMMatrix();
            for (let n = el; n && n !== m; n = n.parentElement) {
              const c = n.transform?.baseVal?.consolidate();
              if (c) t = c.matrix.multiply(t);
            }
            return el.isPointInFill(p.matrixTransform(t.inverse()));
          });
        };
        const regions = [...svg.querySelectorAll("[data-garment] [data-mask]")].reverse();
        const at = {};
        for (let y = top + 2; y < bottom; y += 4)
          for (let x = left + 2; x < right; x += 4) {
            const p = new DOMPoint(x, y).matrixTransform(toCanvas);
            const reg = regions.find((g) => inMask(g.dataset.mask, p));
            const q = p.matrixTransform(toDrawing);
            const what = reg
              ? `${reg.closest("[data-garment]").dataset.garment}|${reg.dataset.region}`
              : document.elementsFromPoint(q.x, q.y).some((el) => svg.contains(el) && el.closest("[data-skin]"))
                ? "skin"
                : null;
            if (what) (at[what] ??= []).push([x, y]);
          }
        svg.style.visibility = was;
        return { at, box: [left, top, right, bottom] };
      });
    const bubbleNow = () =>
      tp.evaluate(() => {
        const b = document.querySelector("[data-bubble]");
        if (!b || getComputedStyle(b).visibility === "hidden") return null;
        const r = b.getBoundingClientRect();
        const glow = document.querySelector("[data-tap-glow]");
        return {
          name: b.querySelector("p")?.textContent ?? "",
          buttons: [...b.querySelectorAll("button")].map((x) => ({ text: x.textContent.trim(), h: x.getBoundingClientRect().height })),
          box: [r.left, r.top, r.right, r.bottom],
          screen: [innerWidth, innerHeight],
          lit: !!glow && Number(getComputedStyle(glow).opacity) > 0.2,
          sheet: !!document.querySelector("[role=dialog] section"),
        };
      });
    /*
      A tap that points: the bubble beside the part with its buttons, nothing opened; and lit in time or
      not at all (round 4, the user's ask): the glow shows within 0.3 s of the tap — the bubble's frame, a
      frame or so after the tap is answered — or is skipped, said to the diagnostic mode, and never shows
      late. On this WebKit a glow's picture was ready 0.44-0.94 s after the finger lifted (bubbletime.mjs):
      skipped every time.
    */
    let lastGlow = null;
    const point = async (name, [x, y], wantName, wantButtons, { shot = false, part = [] } = {}) => {
      await tp.evaluate(() => {
        const c = (window.__glowClock = { bubble: null, glow: null, n0: window.__glows.length, stop: false });
        const tick = () => {
          const b = document.querySelector("[data-bubble]");
          if (c.bubble === null && b && getComputedStyle(b).visibility !== "hidden") c.bubble = performance.now();
          const g = document.querySelector("[data-tap-glow]");
          if (c.glow === null && g && Number(getComputedStyle(g).opacity) > 0.05) c.glow = performance.now();
          if (!c.stop) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
      await tp.touchscreen.tap(x, y);
      await tp.waitForFunction(() => { const b = document.querySelector("[data-bubble]"); return !!b && getComputedStyle(b).visibility !== "hidden"; }, null, { timeout: 15000, polling: 50 }).catch(() => {});
      /* lit, or said to be skipped — then a second more, in which no glow may come */
      await tp.waitForFunction(() => window.__glowClock.glow !== null || window.__glows.slice(window.__glowClock.n0).some((r) => r.skipped), null, { timeout: 10000, polling: 50 }).catch(() => {});
      await tp.waitForTimeout(1000);
      const glow = await tp.evaluate(() => {
        const c = window.__glowClock;
        c.stop = true;
        const skip = window.__glows.slice(c.n0).find((r) => r.skipped);
        return { after: c.glow !== null && c.bubble !== null ? Math.round(c.glow - c.bubble) : null, skipped: !!skip, skipMs: skip ? skip.ms : null };
      });
      lastGlow = glow;
      const glowOk = glow.after !== null ? glow.after <= 350 : glow.skipped;
      const glowSaid = glow.after !== null ? `lit ${glow.after} ms after the bubble${glow.after > 350 ? " — late" : ""}` : glow.skipped ? `its glow skipped, not ready 0.3 s after the tap (${glow.skipMs} ms)` : "no glow, and none said to be skipped";
      const b = await bubbleNow();
      if (shot) {
        const png = await tp.screenshot({ timeout: 90000 }).catch(() => null);
        if (png) {
          writeFileSync(join(outDir, `${tag}-tap-${name}.png`), png);
          blackCheck(png, `tap-${name}`);
        }
      }
      const over = b ? [[x, y], ...part].filter(([px, py]) => px >= b.box[0] && px <= b.box[2] && py >= b.box[1] && py <= b.box[3]).length : 0;
      const onScreen = !!b && b.box[0] >= 0 && b.box[1] >= 0 && b.box[2] <= b.screen[0] && b.box[3] <= b.screen[1];
      const texts = b ? b.buttons.map((x) => x.text) : [];
      const buttonsOk = texts.length === wantButtons.length && wantButtons.every((want, i) => (want instanceof RegExp ? want.test(texts[i]) : texts[i] === want));
      const ok = !!b && !b.sheet && glowOk && b.name === wantName && buttonsOk && b.buttons.every((x) => x.h >= 44) && onScreen && over <= 2;
      expect(
        ok,
        `${tag} tap: the ${name} (${Math.round(x)}, ${Math.round(y)}) points — «${wantName}» with ${wantButtons.map((x) => `«${x instanceof RegExp ? x.source : x}»`).join(" · ")}, on screen, off the part, nothing opened; lit within 0.3 s or not at all (${
          b ? `${glowSaid}, «${b.name}», ${b.buttons.map((x) => `«${x.text}» ${Math.round(x.h)} px`).join(" · ")}${b.sheet ? ", a sheet open" : ""}${onScreen ? "" : ", off screen"}${over > 2 ? `, over ${over} points of it` : ""}` : "no bubble"
        })`
      );
      return b;
    };
    /* a button of the bubble: the sheet it opens */
    const press = async (name, label, want, pressed) => {
      const button = tp.locator("[data-bubble] button").filter({ hasText: label instanceof RegExp ? label : new RegExp(`^${label}$`) });
      if (!(await button.count())) return expect(false, `${tag} tap: the ${name}'s bubble has «${label}»`);
      await button.first().tap();
      await tp.waitForFunction(() => !!document.querySelector("[role=dialog] section h2"), null, { timeout: 15000 }).catch(() => {});
      await tp.waitForTimeout(800);
      const title = await sheetTitle();
      const on = await tp.evaluate(() => [...document.querySelectorAll("[role=dialog] section [role=group] button[aria-pressed=true]")].map((b) => b.textContent.trim()));
      const bubbleGone = !(await tp.locator("[data-bubble]").count());
      const titleOk = want instanceof RegExp ? want.test(title ?? "") : title === want;
      expect(titleOk && bubbleGone && (!pressed || on.includes(pressed)), `${tag} tap: the ${name}'s «${label instanceof RegExp ? label.source : label}» opens «${want instanceof RegExp ? want.source : want}»${pressed ? ` on «${pressed}»` : ""} (${title === null ? "no sheet" : `«${title}»`}${pressed ? `, «${on.join(" · ")}» pressed` : ""}${bubbleGone ? "" : ", the bubble still up"})`);
      return title;
    };
    const clothWord = lang === "ar" ? /^قماش / : / fabric$/;
    const found = await spots();
    const at = (k) => found.at[k] ?? [];
    const middle = (pts) => pts[Math.floor(pts.length / 2)];
    const cx = (found.box[0] + found.box[2]) / 2;
    const skin = at("skin");
    const crown = Math.min(...skin.map(([, y]) => y));
    const face = skin.filter(([, y]) => Math.abs(y - (crown + 20)) <= 2).sort((a, b) => Math.abs(a[0] - cx) - Math.abs(b[0] - cx))[0];
    const top = at("female-dress|top");
    const topY = [Math.min(...top.map(([, y]) => y)), Math.max(...top.map(([, y]) => y))];
    const chest = top.filter(([, y]) => Math.abs(y - (topY[0] + 0.35 * (topY[1] - topY[0]))) <= 2).sort((a, b) => Math.abs(a[0] - cx) - Math.abs(b[0] - cx))[0];
    /* the sleeve: the top's farthest out in its upper half, a few px in */
    const out = top.filter(([, y]) => y < topY[0] + 0.5 * (topY[1] - topY[0])).sort((a, b) => Math.abs(b[0] - cx) - Math.abs(a[0] - cx))[0];
    const sleeveAt = out && [out[0] + Math.sign(cx - out[0]) * 6, out[1]];
    const bottom = at("female-dress|bottom");
    const skirt = middle(bottom);
    const spotsFound = [face, chest, sleeveAt, skirt].every(Boolean);
    expect(spotsFound, `${tag} tap: the face, the top, a sleeve and the skirt found on the figure (${Object.keys(found.at).join(", ")})`);
    if (spotsFound) {
      await point("face", face, w.skinPart, [w.skin], { shot: true, part: skin });
      await press("face", w.skin, w.skin);
      await closeSheet();
      await point("top", chest, w.top, [w.design, w.topCloth], { shot: true });
      await press("top", w.design, w.neckline);
      await closeSheet();
      await point("sleeve", sleeveAt, w.sleeve, [w.design, w.topCloth], { shot: true });
      await press("sleeve", w.design, w.sleeve);
      await closeSheet();
      await point("skirt", skirt, w.skirt, [w.design, w.bottomCloth], { shot: true, part: bottom });
      await press("skirt", w.design, w.skirt);
      await closeSheet();
      /* the sleeve's cloth is the top's: «قماش الأعلى», that part chosen */
      await point("sleeve again", sleeveAt, w.sleeve, [w.design, w.topCloth]);
      await press("sleeve", w.topCloth, w.topCloth, w.top);
      const clothPng = await tp.screenshot({ timeout: 90000 }).catch(() => null);
      if (clothPng) writeFileSync(join(outDir, `${tag}-tap-sleeve-cloth.png`), clothPng);
      /* a sheet open: a tap on another part switches it there, no bubble — the skirt's cloth, then the skin */
      const open1 = await spots();
      const skirtNow = middle(open1.at["female-dress|bottom"] ?? []);
      if (skirtNow) {
        await tp.touchscreen.tap(...skirtNow);
        await tp.waitForTimeout(1500);
        const title = await sheetTitle();
        const bubbled = await tp.locator("[data-bubble]").count();
        expect(title === w.bottomCloth && !bubbled, `${tag} tap: with «${w.topCloth}» open, a tap on the skirt switches it to «${w.bottomCloth}» (${title === null ? "no sheet" : `«${title}»`}${bubbled ? ", a bubble" : ""})`);
      } else expect(false, `${tag} tap: the skirt found with a sheet open`);
      const open2 = await spots();
      const skinNow = open2.at.skin ?? [];
      const crown2 = Math.min(...skinNow.map(([, y]) => y));
      const face2 = skinNow.filter(([, y]) => Math.abs(y - (crown2 + 16)) <= 2)[0];
      if (face2) {
        await tp.touchscreen.tap(...face2);
        await tp.waitForTimeout(1500);
        const title = await sheetTitle();
        const bubbled = await tp.locator("[data-bubble]").count();
        expect(title === w.skin && !bubbled, `${tag} tap: with a sheet open, a tap on the face switches it to «${w.skin}» (${title === null ? "no sheet" : `«${title}»`}${bubbled ? ", a bubble" : ""})`);
        const switchPng = await tp.screenshot({ timeout: 90000 }).catch(() => null);
        if (switchPng) writeFileSync(join(outDir, `${tag}-tap-switched.png`), switchPng);
      } else expect(false, `${tag} tap: the face found with a sheet open`);
      await closeSheet();
    }
    /* a bubble up, then a tap on the empty background beside the figure: the bubble goes, nothing opens */
    if (face) await point("face once more", face, w.skinPart, [w.skin]);
    await tp.touchscreen.tap(found.box[0] + 14, (found.box[1] + found.box[3]) / 2);
    await tp.waitForTimeout(1500);
    const afterBackground = { sheet: await tapSheet.count(), bubble: await tp.locator("[data-bubble]").count() };
    expect(!afterBackground.sheet && !afterBackground.bubble, `${tag} tap: the empty background puts the bubble away and opens nothing (${afterBackground.sheet ? "a sheet" : "no sheet"}, ${afterBackground.bubble ? "a bubble" : "no bubble"})`);
    /* a pinch and a drag, as two scripted fingers and one: neither is a tap, however they end */
    const gestures = await tp.evaluate(async () => {
      const stage = document.querySelector("[role=dialog] .touch-none");
      const r = stage.getBoundingClientRect();
      const [x, y] = [r.left + r.width / 2, r.top + r.height / 2];
      const ev = (type, id, px, py) => stage.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: id, pointerType: "touch", isPrimary: id === 21 || id === 31, clientX: px, clientY: py, buttons: type === "pointerup" ? 0 : 1 }));
      const wait = (ms) => new Promise((done) => setTimeout(done, ms));
      const something = () => !!document.querySelector("[role=dialog] section") || !!document.querySelector("[data-bubble]");
      /* fingers 60 px apart, spread to 90: a gentle pinch, 1.5× — a bigger one leaves WebKit here drawing the close-up for half a minute */
      ev("pointerdown", 21, x - 30, y);
      await wait(20);
      ev("pointerdown", 22, x + 30, y);
      for (let i = 1; i <= 6; i++) {
        await wait(16);
        ev("pointermove", 22, x + 30 + i * 5, y);
      }
      ev("pointerup", 22, x + 60, y);
      await wait(20);
      ev("pointerup", 21, x - 30, y);
      await wait(800);
      const pinch = something();
      ev("pointerdown", 31, x, y);
      for (let i = 1; i <= 5; i++) {
        await wait(16);
        ev("pointermove", 31, x + i * 8, y);
      }
      ev("pointerup", 31, x + 40, y);
      await wait(800);
      return { pinch, drag: something() };
    });
    expect(!gestures.pinch, `${tag} tap: a pinch opens no sheet and no bubble`);
    expect(!gestures.drag, `${tag} tap: a drag opens no sheet and no bubble`);
    /* back to the whole figure, then a jacket over the dress, from «تخصيص» → «القطع» */
    await tp.evaluate(() => {
      const stage = document.querySelector("[role=dialog] .touch-none");
      const r = stage.getBoundingClientRect();
      const [x, y] = [r.left + 14, r.top + r.height / 2];
      for (const t of [0, 1]) setTimeout(() => {
        stage.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerId: 41 + t, pointerType: "touch", isPrimary: true, clientX: x, clientY: y, buttons: 1 }));
        stage.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, pointerId: 41 + t, pointerType: "touch", isPrimary: true, clientX: x, clientY: y, buttons: 0 }));
      }, t * 120);
    });
    await tp.waitForTimeout(2500);
    await tp.getByRole("button", { name: w.design, exact: true }).tap();
    await tp.waitForTimeout(800);
    await tapSheet.getByRole("button", { name: w.customise }).tap();
    await tp.waitForTimeout(500);
    await tapSheet.getByRole("button", { name: new RegExp(`^${w.pieces}`) }).tap();
    await tp.waitForTimeout(800);
    await tapSheet.getByRole("button", { name: w.jacket, exact: true }).tap();
    await tp.waitForTimeout(1500);
    await tapSheet.getByRole("button", { name: w.close, exact: true }).tap();
    await tp.waitForFunction(() => document.querySelectorAll("[role=dialog] [data-garment=female-jacket]").length > 0, null, { timeout: 30000 }).catch(() => {});
    await tp.waitForTimeout(3000);
    const withJacket = await spots();
    const jacket = middle(withJacket.at["female-jacket|body"] ?? []);
    if (jacket) {
      await point("jacket", jacket, w.jacket, [w.design, clothWord], { shot: true, part: withJacket.at["female-jacket|body"] });
      await press("jacket", w.design, w.customise, w.jacket);
      await closeSheet();
    } else expect(false, `${tag} tap: the jacket found on the figure`);
    /* the dress inside the open jacket: its glow kept to what shows — none of it over the jacket */
    const inner = (withJacket.at["female-dress|top"] ?? []).filter(([x]) => Math.abs(x - cx) < 12)[0];
    if (inner) {
      await point("dress under the jacket", inner, w.top, [w.design, w.topCloth], { shot: true });
      const leak = await tp.evaluate((pts) => {
        const g = document.querySelector("[data-tap-glow]");
        /* a picture now (2027-01-01): whether its drawing had the cut masks, said on it */
        return g ? g.getAttribute("data-glow-over") === "cut" || g.outerHTML.includes("-over") : false;
      }, []);
      /* skipped (round 4): nothing lit, so nothing over the jacket */
      const skipped = !!lastGlow && lastGlow.after === null && lastGlow.skipped;
      expect(leak || skipped, `${tag} tap: the dress's glow inside the jacket has the jacket cut out of it (${leak ? "cut" : skipped ? "skipped, not ready in 0.3 s: nothing lit over the jacket" : "not cut"})`);
      await tp.touchscreen.tap(found.box[0] + 14, (found.box[1] + found.box[3]) / 2);
      await tp.waitForTimeout(1500);
    }

    /*
      The figure's pill, in the corner across from «رجوع» (2026-12-26): «رجالي» puts him on, said with
      «تم · تراجع»; «نسائي» brings her back as she was left — her jacket still on.
    */
    const pill = tp.getByRole("button", { name: new RegExp(`^${w.body}: `) });
    const pillBox = await pill.boundingBox().catch(() => null);
    const backBox = await tp.getByRole("button", { name: w.back, exact: true }).boundingBox().catch(() => null);
    const across = !!pillBox && !!backBox && Math.abs(pillBox.y - backBox.y) < 4 && (lang === "ar" ? pillBox.x < backBox.x : pillBox.x > backBox.x);
    expect(across && (await pill.getAttribute("aria-label")) === `${w.body}: ${w.female}`, `${tag} figure: the pill says «${w.female}», in the top corner across from «${w.back}»`);
    await pill.tap();
    await tp.waitForTimeout(500);
    await tp.getByRole("menuitemradio", { name: w.male, exact: true }).tap();
    await tp.waitForFunction(() => document.querySelectorAll("[role=dialog] [data-garment^=male-]").length > 0, null, { timeout: 30000 }).catch(() => {});
    await tp.waitForTimeout(1500);
    const him = await tp.evaluate(() => [...document.querySelectorAll("[role=dialog] [data-garment]")].map((g) => g.dataset.garment));
    const toast = await tp.evaluate(() => [...document.querySelectorAll("[role=status]")].map((s) => s.textContent).join(" | "));
    const malePng = await tp.screenshot({ timeout: 90000 }).catch(() => null);
    if (malePng) writeFileSync(join(outDir, `${tag}-figure-male.png`), malePng);
    expect(him.length > 0 && him.every((g) => g.startsWith("male-")) && toast.includes(w.done) && toast.includes(w.undo), `${tag} figure: «${w.male}» puts him on, with «${w.done} · ${w.undo}» (${him.join(", ") || "nothing"}; «${toast}»)`);
    await pill.tap();
    await tp.waitForTimeout(500);
    await tp.getByRole("menuitemradio", { name: w.female, exact: true }).tap();
    await tp.waitForFunction(() => document.querySelectorAll("[role=dialog] [data-garment^=female-]").length > 0, null, { timeout: 30000 }).catch(() => {});
    await tp.waitForTimeout(1500);
    const her = await tp.evaluate(() => [...document.querySelectorAll("[role=dialog] [data-garment]")].map((g) => g.dataset.garment));
    expect(her.includes("female-dress") && her.includes("female-jacket") && her.every((g) => g.startsWith("female-")), `${tag} figure: «${w.female}» brings her back as she was, her jacket on (${her.join(", ")})`);
    await tp.close();

    /* a page that is not there — in a tab of its own, away from the open visualizer */
    const lost = await context.newPage();
    lost.on("pageerror", (e) => errors.push(String(e).slice(0, 160)));
    const missing = await lost.goto(base + "/nope", { waitUntil: "load" });
    await lost.waitForFunction((dir) => document.documentElement.dir === dir, lang === "ar" ? "rtl" : "ltr", { timeout: 20000 }).catch(() => {});
    await lost.evaluate(() => document.fonts.ready.then(() => true));
    await lost.waitForTimeout(1200);
    expect(missing?.status() === 404, `${tag} /nope: 404 (${missing?.status()})`);
    /* our own page, in the visitor's language: its heading, a way home, the tab's title */
    const heading = (await lost.textContent("main h1").catch(() => null))?.trim();
    expect(heading === w.notFound, `${tag} /nope: the heading says «${w.notFound}» (${heading})`);
    const home = await lost.locator('main a[href="/"]').first().textContent().catch(() => null);
    expect(home?.trim() === w.home, `${tag} /nope: a link home, «${w.home}» (${home?.trim()})`);
    const title = await lost.title();
    expect(/Page not found/.test(title) && /الصفحة غير موجودة/.test(title), `${tag} /nope: the tab's title (${title})`);
    await common("/nope", lost);
    await noDevButton(lost);
    await lost.waitForTimeout(200);
    const lostPng = await lost.screenshot();
    writeFileSync(join(outDir, `${tag}-not-found.png`), lostPng);
    blackCheck(lostPng, "not-found");
    /* its words readable: each one's colour against the page behind it (4.5:1 for text) */
    const contrasts = await lost.evaluate(() => {
      const lum = (c) => {
        const [r, g, b] = (c.match(/[\d.]+/g) || []).slice(0, 3).map(Number).map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const ratio = (el) => {
        let bgEl = el;
        let bg = "rgba(0, 0, 0, 0)";
        while (bgEl && /rgba\(0, 0, 0, 0\)|transparent/.test(bg)) {
          bg = getComputedStyle(bgEl).backgroundColor;
          bgEl = bgEl.parentElement;
        }
        const [a, b] = [lum(getComputedStyle(el).color), lum(bg)].sort((x, y) => y - x);
        return +((a + 0.05) / (b + 0.05)).toFixed(1);
      };
      return [...document.querySelectorAll("main h1, main p:not([aria-hidden])")].map((el) => [el.tagName.toLowerCase(), ratio(el)]);
    });
    expect(contrasts.length >= 2 && contrasts.every(([, r]) => r >= 4.5), `${tag} /nope: its words readable (${contrasts.map(([t, r]) => `${t} ${r}:1`).join(", ")})`);

    /*
      The figure while it moves (2026-12-31, the user's ask): a design zoomed in on, then dragged and zoomed
      out, its frames taken while the fingers are still down — each block of 16 CSS px against the frame
      drawn sharp once they have lifted, and against the figure drawn whole before any of it, at the same
      point of the figure (`wholeOff`). A block off by over 48 levels is
      print missing, white cloth, the body uncovered or nothing drawn: Safari showed each while it moved,
      past the edge of the picture drawn last. One design a run, her and him: plaid, white, print, a suit.
      Since 2027-01-01 the phone's stage shows only finished pictures (`stagePictures.ts`, the user's XR): the
      zoom stops at 3×; the sharp picture comes once zoomed in, over the soft one for two frames or more
      before that is hidden; a drag and a zoom out move it as it is, nothing drawn again; and never a frame
      with the live drawing on screen, nor one with no picture.
    */
    const [movingWhat, movingLink] = {
      "ar-light": ["her plaid maxi dress", "1.f.0~dress_k.flared.maxi.natural_f.red-tartan"],
      "ar-dark": ["his white thobe", "1.m.0~thobe_f.snow-white"],
      "en-light": ["her sailor dress in paisley", "1.f.0~dress_n.boat_c.sailor_s.set-in.sleeveless_k.pleated.midi.natural_f.burgundy-paisley.trim.white"],
      "en-dark": ["his suit, a tartan jacket over a pinstripe shirt", "1.m.0~shirt_f.blue-pinstripe~trousers_f.grey-herringbone~jacket_f.green-tartan"],
    }[tag];
    const dp = await context.newPage();
    dp.on("pageerror", (e) => errors.push(String(e).slice(0, 160)));
    await dp.addInitScript(() => {
      window.__lastMut = performance.now();
      new MutationObserver(() => (window.__lastMut = performance.now())).observe(document, { subtree: true, childList: true, attributes: true });
      /* each frame: whether the live drawing (L), the soft picture (S) and the sharp one (H) show — kept as it changes */
      window.__vis = [];
      const shows = (c) => !!c && c.isConnected && c.width > 0 && getComputedStyle(c).visibility === "visible";
      const tick = () => {
        const d = document.querySelector("[role=dialog]");
        const svg = d && [...d.querySelectorAll("svg[viewBox]")].sort((a, b) => b.getBoundingClientRect().height - a.getBoundingClientRect().height)[0];
        if (svg) {
          const key = (getComputedStyle(svg).visibility === "visible" ? "L" : "-") + (shows(d.querySelector("[data-picture=soft]")) ? "S" : "-") + (shows(d.querySelector("[data-picture=sharp]")) ? "H" : "-");
          const last = window.__vis[window.__vis.length - 1];
          if (last && last.key === key) last.n++;
          else window.__vis.push({ key, n: 1 });
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    await dp.goto(`${base}/#d=${movingLink}`, { waitUntil: "load" });
    await dp.waitForFunction(() => document.querySelectorAll("[role=dialog] [data-garment]").length > 0, null, { timeout: 45000 }).catch(() => {});
    await noDevButton(dp);
    /* stillNow: nothing changed on the page for a while — the figure's picture shown — and two frames */
    const stillNow = (ms = 1500) =>
      dp
        .waitForFunction((q) => performance.now() - window.__lastMut > q, ms, { timeout: 120000, polling: 100 })
        .catch(() => {})
        .then(() => dp.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))));
    await stillNow(2500);
    const wornNow = await dp.evaluate(() => [...new Set([...document.querySelectorAll("[role=dialog] [data-garment]")].map((g) => g.dataset.garment))]);
    const stageAt = await dp.evaluate(() => {
      const r = document.querySelector("[role=dialog] .touch-none").getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height };
    });
    const dprNow = DEVICE.deviceScaleFactor;
    /* the buttons over the stage — «رجوع», the figure's pill: they stay put while the figure moves under them, so their blocks are left out */
    const controls = await dp.evaluate(() => [...document.querySelectorAll("[role=dialog] .touch-none button")].map((b) => { const r = b.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }).filter(([l, t, r, b]) => r > l && b > t));
    const underControl = (x, y) => controls.some(([l, t, r, b]) => x < r && x + 16 > l && y < b && y + 16 > t);
    const touchAt = (type, pts) =>
      dp.evaluate(
        ({ type, pts }) => {
          const el = document.querySelector("[role=dialog] .touch-none");
          for (const [id, x, y] of pts) el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: id, pointerType: "touch", isPrimary: id === 51, clientX: x, clientY: y, buttons: type === "pointerup" ? 0 : 1 }));
        },
        { type, pts }
      );
    const glide = (from, to, steps) =>
      dp.evaluate(
        async ({ from, to, steps }) => {
          const el = document.querySelector("[role=dialog] .touch-none");
          for (let i = 1; i <= steps; i++) {
            await new Promise((r) => requestAnimationFrame(r));
            from.forEach(([id, x0, y0], k) => {
              const [, x1, y1] = to[k];
              el.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, cancelable: true, pointerId: id, pointerType: "touch", isPrimary: id === 51, clientX: x0 + ((x1 - x0) * i) / steps, clientY: y0 + ((y1 - y0) * i) / steps, buttons: 1 }));
            });
          }
        },
        { from, to, steps }
      );
    const movingFrame = async (name) => {
      const png = await dp.screenshot({ timeout: 180000 });
      writeFileSync(join(outDir, `${tag}-moving-${name}.png`), png);
      return PNG.decode(png);
    };
    /* the frame shown: the pictures' (data-frame) — the drawing itself stays at the whole figure, hidden */
    const viewBoxNow = () => dp.evaluate(() => (document.querySelector("[role=dialog] [data-frame]")?.getAttribute("data-frame") || [...document.querySelectorAll("[role=dialog] svg[viewBox]")].sort((a, b) => b.getBoundingClientRect().height - a.getBoundingClientRect().height)[0].getAttribute("viewBox")).split(" ").map(Number));
    /* where the stage puts the figure's own units on screen as shown now: its box and the frame shown in it, fitted whole */
    const placeNow = () =>
      dp.evaluate(() => {
        const svg = [...document.querySelectorAll("[role=dialog] svg[viewBox]")].sort((a, b) => b.getBoundingClientRect().height - a.getBoundingClientRect().height)[0];
        const r = svg.getBoundingClientRect();
        const frame = document.querySelector("[role=dialog] [data-frame]")?.getAttribute("data-frame");
        return { box: [r.x, r.y, r.width, r.height], vb: (frame || svg.getAttribute("viewBox")).split(/[\s,]+/).map(Number) };
      });
    const fitOf = ({ box: [rx, ry, rw, rh], vb: [vx, vy, vw, vh] }) => {
      const s = Math.min(rw / vw, rh / vh);
      const [x0, y0] = [rx + (rw - vw * s) / 2, ry + (rh - vh * s) / 2];
      return { toScreen: ([ux, uy]) => [x0 + (ux - vx) * s, y0 + (uy - vy) * s], toUser: ([cx, cy]) => [vx + (cx - x0) / s, vy + (cy - y0) / s] };
    };
    const meanIn = (img, x0, y0, x1, y1, step) => {
      let r = 0, g = 0, b = 0, n = 0;
      for (let y = Math.round(y0); y < Math.round(y1); y += step)
        for (let x = Math.round(x0); x < Math.round(x1); x += step) {
          const i = (y * img.width + x) * img.ch;
          r += img.data[i];
          g += img.data[i + 1];
          b += img.data[i + 2];
          n++;
        }
      return n ? [r / n, g / n, b / n] : null;
    };
    const overControl = (l, t, r, b) => controls.some(([L, T, R, B]) => l < R && r > L && t < B && b > T);
    /*
      The frame against the figure drawn whole before zooming in (2026-12-31): each block of 16 CSS px carried by
      `toDrawn` to the still view drawn as `drawnAt`, then through the figure's own units to the same point of the
      whole figure — a smaller patch there, its average the same. Not only against the frame drawn after the move:
      on 8c5b872 that one was still the cut picture the drag had moved, so it matched it, and the drag passed.
    */
    const wholeOff = (img, toDrawn, drawnAt, ref) => {
      const [D, W] = [fitOf(drawnAt), fitOf(ref.at)];
      const [sx0, sy0, sx1, sy1] = [stageAt.x, stageAt.y, stageAt.x + stageAt.w, stageAt.y + stageAt.h];
      let blocks = 0, off = 0, worst = 0;
      for (let y = Math.ceil(sy0); y + 16 <= sy1; y += 16)
        for (let x = Math.ceil(sx0); x + 16 <= sx1; x += 16) {
          if (overControl(x, y, x + 16, y + 16)) continue;
          const [a0, b0] = W.toScreen(D.toUser(toDrawn(x, y)));
          const [a1, b1] = W.toScreen(D.toUser(toDrawn(x + 16, y + 16)));
          const [l, t, r, b] = [Math.min(a0, a1), Math.min(b0, b1), Math.max(a0, a1), Math.max(b0, b1)];
          if (l < sx0 || t < sy0 || r > sx1 || b > sy1 || overControl(l, t, r, b)) continue;
          const p = meanIn(img, x * dprNow, y * dprNow, (x + 16) * dprNow, (y + 16) * dprNow, 3);
          const q = meanIn(ref.img, l * dprNow, t * dprNow, r * dprNow, b * dprNow, 1);
          if (!p || !q) continue;
          const d = (Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) + Math.abs(p[2] - q[2])) / 3;
          blocks++;
          worst = Math.max(worst, d);
          if (d > 48) off++;
        }
      return { blocks, off, worst: Math.round(worst) };
    };
    const fewOff = (...cs) => cs.every((c) => c.blocks > 100 && c.off <= c.blocks * 0.01);
    /* the frame's block at stage point p against the drawn frame's at map(p): how many are off, of how many */
    const offBlocks = (moving, drawnF, map) => {
      const B = 16 * dprNow;
      const mean = (img, x0, y0) => {
        let r = 0, g = 0, b = 0, n = 0;
        for (let y = y0; y < y0 + B; y += 3)
          for (let x = x0; x < x0 + B; x += 3) {
            const i = (y * img.width + x) * img.ch;
            r += img.data[i];
            g += img.data[i + 1];
            b += img.data[i + 2];
            n++;
          }
        return [r / n, g / n, b / n];
      };
      const [x0, y0, x1, y1] = [Math.ceil(stageAt.x * dprNow), Math.ceil(stageAt.y * dprNow), Math.floor((stageAt.x + stageAt.w) * dprNow), Math.floor((stageAt.y + stageAt.h) * dprNow)];
      let blocks = 0, off = 0, worst = 0;
      for (let y = y0; y + B <= y1; y += B)
        for (let x = x0; x + B <= x1; x += B) {
          const [mx, my] = map(x / dprNow, y / dprNow).map((v) => Math.round(v * dprNow));
          if (mx < x0 || my < y0 || mx + B > x1 || my + B > y1) continue;
          if (underControl(x / dprNow, y / dprNow) || underControl(mx / dprNow, my / dprNow)) continue;
          const [p, q] = [mean(moving, x, y), mean(drawnF, mx, my)];
          const d = (Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) + Math.abs(p[2] - q[2])) / 3;
          blocks++;
          worst = Math.max(worst, d);
          if (d > 48) off++;
        }
      return { blocks, off, worst: Math.round(worst) };
    };
    const swapLog = () =>
      dp.evaluate(() => {
        const v = window.__vis;
        window.__vis = v.slice(-1);
        return v;
      });
    /*
      a frame log read: frames with the live drawing on screen, frames with no picture, frames with the sharp
      one; and each time the sharp one came, how many frames it showed over the soft one before that was hidden
    */
    const frames = (v) => {
      const count = (f) => v.filter((x) => f(x.key)).reduce((n, x) => n + x.n, 0);
      const over = [];
      for (let i = 1; i < v.length; i++) if (v[i].key === "--H" && v[i - 1].key === "-SH") over.push(v[i - 1].n);
      return { live: count((k) => k[0] === "L"), none: count((k) => k.slice(1) === "--"), sharp: count((k) => k[2] === "H"), all: count(() => true), over };
    };
    /* the sharp picture on screen now: the same canvas as the one marked when it came — nothing drawn again */
    const sameSharp = () => dp.evaluate(() => { const c = document.querySelector("[role=dialog] [data-picture=sharp]"); return !!c && c.__seen === 1 && c.isConnected && getComputedStyle(c).visibility === "visible"; });
    const [ox, oy] = [stageAt.x + stageAt.w / 2, stageAt.y + stageAt.h * 0.45];
    /* zoomed in, 3×, about the stage's middle: the notes on the stage gone first */
    await dp.waitForFunction(() => !document.querySelector("[role=dialog] [role=status]"), null, { timeout: 30000 }).catch(() => {});
    await stillNow();
    /* the figure drawn whole, before anything moves: every frame is checked against it too, at the same point of the figure */
    const wholeFig = { img: await movingFrame("whole"), at: await placeNow() };
    await swapLog();
    await touchAt("pointerdown", [[51, ox - 20, oy], [52, ox + 20, oy]]);
    await glide([[51, ox - 20, oy], [52, ox + 20, oy]], [[51, ox - 60, oy], [52, ox + 60, oy]], 10);
    await touchAt("pointerup", [[51, ox - 60, oy], [52, ox + 60, oy]]);
    await stillNow();
    /* the zoom stops at 3× (2027-01-01, the phone's sharp picture is 2× its pixels): a second pinch as big leaves the view as it was */
    const zoom3 = (await viewBoxNow())[2];
    await touchAt("pointerdown", [[51, ox - 20, oy], [52, ox + 20, oy]]);
    await glide([[51, ox - 20, oy], [52, ox + 20, oy]], [[51, ox - 60, oy], [52, ox + 60, oy]], 10);
    await touchAt("pointerup", [[51, ox - 60, oy], [52, ox + 60, oy]]);
    await stillNow();
    const zoomCap = (await viewBoxNow())[2];
    const zoomNow = wholeFig.at.vb[2] / zoomCap;
    expect(Math.abs(zoomCap - zoom3) < 0.5 && zoomNow <= 3.01, `${tag} moving: the zoom stops at 3× — a second pinch as big leaves the view as it was (zoomed ${zoomNow.toFixed(2)}×)`);
    /* the sharp picture: drawn once zoomed in with no finger down for a second, in pieces — up to two minutes on this slow WebKit */
    const sharpReady = await dp
      .waitForFunction(() => { const c = document.querySelector("[role=dialog] [data-picture=sharp]"); return !!c && c.isConnected && getComputedStyle(c).visibility === "visible"; }, null, { timeout: 120000, polling: 100 })
      .then(() => true, () => false);
    await dp.evaluate(() => { const c = document.querySelector("[role=dialog] [data-picture=sharp]"); if (c) c.__seen = 1; });
    await stillNow();
    const zoomLog = frames(await swapLog());
    expect(sharpReady && zoomLog.live === 0 && zoomLog.none === 0 && zoomLog.over.length > 0 && zoomLog.over.every((n) => n >= 2), `${tag} moving: zoomed in, the sharp picture comes over the soft one — ${sharpReady ? `over it ${zoomLog.over.join("/") || "–"} frames before it was hidden` : "not drawn within two minutes"}; ${zoomLog.live} frames with the live drawing, ${zoomLog.none} with no picture, of ${zoomLog.all}`);
    const zoomedIn = wholeOff(await movingFrame("zoomed-in"), (x, y) => [x, y], await placeNow(), wholeFig);
    const vb0 = await viewBoxNow();
    /* dragged up and aside, as on the phone: frames half way and at the end, the finger still down */
    const [dx, dy] = [-120, -240];
    await touchAt("pointerdown", [[51, ox, oy]]);
    await glide([[51, ox, oy]], [[51, ox + dx / 2, oy + dy / 2]], 12);
    const dragHalf = await movingFrame("drag-half");
    await glide([[51, ox + dx / 2, oy + dy / 2]], [[51, ox + dx, oy + dy]], 12);
    const dragEnd = await movingFrame("drag-end");
    await touchAt("pointerup", [[51, ox + dx, oy + dy]]);
    await stillNow();
    const dragDrawn = await movingFrame("drag-drawn");
    const dragAt = await placeNow();
    const dragLog = frames(await swapLog());
    const dragSame = await sameSharp();
    const vb1 = await viewBoxNow();
    /* the view the drag left: moved by the finger, not stopped at an edge — or the frames could not be compared */
    const s0 = stageAt.w / vb0[2];
    const dragFree = Math.abs(vb1[0] - (vb0[0] - dx / s0)) < 0.5 && Math.abs(vb1[1] - (vb0[1] - dy / s0)) < 0.5;
    const dHalf = offBlocks(dragHalf, dragDrawn, (x, y) => [x + dx / 2, y + dy / 2]);
    const dEnd = offBlocks(dragEnd, dragDrawn, (x, y) => [x, y]);
    const [wHalf, wEnd, wDrawn] = [
      wholeOff(dragHalf, (x, y) => [x + dx / 2, y + dy / 2], dragAt, wholeFig),
      wholeOff(dragEnd, (x, y) => [x, y], dragAt, wholeFig),
      wholeOff(dragDrawn, (x, y) => [x, y], dragAt, wholeFig),
    ];
    const dragOk = dragFree && fewOff(dHalf, dEnd, zoomedIn, wHalf, wEnd, wDrawn);
    expect(dragOk, `${tag} moving: dragging ${movingWhat} (${wornNow.join(", ")}), the figure whole in every frame — no print missing, no white cloth, no body uncovered (half way ${dHalf.off} of ${dHalf.blocks} blocks off, at the end ${dEnd.off} of ${dEnd.blocks}, worst ${Math.max(dHalf.worst, dEnd.worst)} levels; against the figure drawn whole before zooming in: zoomed in ${zoomedIn.off}, half way ${wHalf.off}, at the end ${wEnd.off}, drawn ${wDrawn.off} of ${wDrawn.blocks}, worst ${Math.max(zoomedIn.worst, wHalf.worst, wEnd.worst, wDrawn.worst)}${dragFree ? "" : "; the view stopped at an edge"})`);
    /* zoomed out, 3× to 1.8×, about the stage's middle: frames at 0.8 and at 0.6, the fingers still down */
    await touchAt("pointerdown", [[51, ox - 90, oy], [52, ox + 90, oy]]);
    await glide([[51, ox - 90, oy], [52, ox + 90, oy]], [[51, ox - 72, oy], [52, ox + 72, oy]], 8);
    const outHalf = await movingFrame("zoom-out-half");
    await glide([[51, ox - 72, oy], [52, ox + 72, oy]], [[51, ox - 54, oy], [52, ox + 54, oy]], 8);
    const outEnd = await movingFrame("zoom-out-end");
    await touchAt("pointerup", [[51, ox - 54, oy], [52, ox + 54, oy]]);
    await stillNow();
    const outDrawn = await movingFrame("zoom-out-drawn");
    const outAt = await placeNow();
    const outLog = frames(await swapLog());
    const outSame = await sameSharp();
    const vb2 = await viewBoxNow();
    const outFree = Math.abs(vb2[2] - vb1[2] / 0.6) < 0.5;
    const oHalf = offBlocks(outHalf, outDrawn, (x, y) => [ox + (x - ox) * 0.75, oy + (y - oy) * 0.75]);
    const oEnd = offBlocks(outEnd, outDrawn, (x, y) => [x, y]);
    const [wOutHalf, wOutEnd, wOutDrawn] = [
      wholeOff(outHalf, (x, y) => [ox + (x - ox) * 0.75, oy + (y - oy) * 0.75], outAt, wholeFig),
      wholeOff(outEnd, (x, y) => [x, y], outAt, wholeFig),
      wholeOff(outDrawn, (x, y) => [x, y], outAt, wholeFig),
    ];
    const outOk = outFree && fewOff(oHalf, oEnd, wOutHalf, wOutEnd, wOutDrawn);
    expect(outOk, `${tag} moving: zooming out on ${movingWhat}, the figure whole in every frame (at 0.8 ${oHalf.off} of ${oHalf.blocks} blocks off, at 0.6 ${oEnd.off} of ${oEnd.blocks}, worst ${Math.max(oHalf.worst, oEnd.worst)} levels; against the figure drawn whole before zooming in: at 0.8 ${wOutHalf.off}, at 0.6 ${wOutEnd.off}, drawn ${wOutDrawn.off} of ${wOutDrawn.blocks}, worst ${Math.max(wOutHalf.worst, wOutEnd.worst, wOutDrawn.worst)}${outFree ? "" : "; the zoom stopped at the whole figure"})`);
    const movedOk = sharpReady && dragSame && outSame && [dragLog, outLog].every((l) => l.live === 0 && l.none === 0 && l.sharp === l.all);
    expect(movedOk, `${tag} moving: the sharp picture moved as it is, nothing drawn again, and only pictures on screen — ${[["drag", dragLog, dragSame], ["zoom out", outLog, outSame]].map(([k, l, same]) => `${k}: ${same ? "the same sharp picture" : "not the same sharp picture"}, sharp in ${l.sharp} of ${l.all} frames, ${l.live} with the live drawing, ${l.none} with no picture`).join("; ")}`);
    await dp.close();

    /* every design on the phone, tapped (round 4): a part of them each run — designs.mjs */
    await checkDesigns({ context, base, tag, w, expect, errors, outDir, dpr: DEVICE.deviceScaleFactor });

    /*
      A shared design opened (2026-12-17): the note's 12 s start once the figure is drawn with the
      design, as the toast's and the pinch hint's do.
    */
    const linked = await context.newPage();
    linked.on("pageerror", (e) => errors.push(String(e).slice(0, 160)));
    await linked.addInitScript(lifeClock, { key: "__noteLife", sel: "[role=dialog] [role=status]", words: w.opened, exact: false });
    await linked.goto(base + "/#d=1.f.0~dress", { waitUntil: "load" });
    await linked.waitForFunction(cameAndWent, "__noteLife", { timeout: 45000, polling: 100 }).catch(() => {});
    lifeSays(await linked.evaluate(lifeOf, "__noteLife"), tag, `a shared design: «${w.opened}»`, 11900);
    await linked.close();

    expect(errors.length === 0, `${tag}: no script errors${errors.length ? ` — ${errors.join(" | ")}` : ""}`);
    await context.close();
  }
}
await browser.close();
for (const r of results) console.log(r);
const fails = results.filter((r) => r.startsWith("FAIL")).length;
console.log(`${results.filter((r) => r.startsWith("PASS")).length} passed, ${fails} failed`);
process.exitCode = fails ? 1 : 0;

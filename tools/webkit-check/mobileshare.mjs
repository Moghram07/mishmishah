/*
  Sharing on the phone's rebuilt visualizer (mobile-new, round 1), in WebKit
  on the iPhone 13 and SE, Arabic and English — the share sheet stood in for
  by a stub that records what it is handed (WebKit on Windows has none):

  - «مشاركة» opens a sheet with the picture; its one button hands over one
    PNG card and the line with the link — that tap is the share, so Safari's
    "tap again" never comes up;
  - the link, opened by a new visitor, opens the visualizer on that design
    with the note and «تراجع» beside it, which takes it back in one step;
  - a link that cannot be read says so, with nothing to take back;
  - with no share sheet, the button reads «حفظ الصورة» and saves the card.

  usage: node mobileshare.mjs <baseUrl> <outDir>
*/
import { webkit, devices } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [base, outDir] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const WORDS = {
  ar: { evening: "فستان سهرة", design: "التصميم", open: "المعاينة", menu: "القائمة", share: "مشاركة", save: "حفظ الصورة", undo: "تراجع", close: "إغلاق", line: "شوف تصميمي على مشمشة:", opened: "فتحنا التصميم المرسل", unread: "تعذّر فتح التصميم المرسل." },
  en: { evening: "Evening dress", design: "Design", open: "Visualizer", menu: "Menu", share: "Share", save: "Save image", undo: "Undo", close: "Close", line: "See my design on Mishmishah:", opened: "We opened the design you were sent", unread: "We couldn't open the design you were sent." },
};
const PHONES = [
  ["iPhone 13", devices["iPhone 13"]],
  ["iPhone SE", devices["iPhone SE"]],
];

const results = [];
const expect = (ok, what) => results.push(`${ok ? "PASS" : "FAIL"} ${what}`);
const browser = await webkit.launch();

const stub = ({ none }) => {
  window.__shares = [];
  if (none) {
    Object.defineProperty(navigator, "share", { value: undefined, configurable: true });
    Object.defineProperty(navigator, "canShare", { value: undefined, configurable: true });
    return;
  }
  Object.defineProperty(navigator, "canShare", { value: (d) => !!(d && d.files && d.files.length), configurable: true });
  Object.defineProperty(navigator, "share", {
    configurable: true,
    value: (d) =>
      Promise.all(d.files.map(async (f) => ({ name: f.name, type: f.type, size: f.size, head: [...new Uint8Array(await f.slice(0, 8).arrayBuffer())] }))).then(
        (files) => void window.__shares.push({ text: d.text, files })
      ),
  });
};

async function visit(device, lang, { url = "/", none = false, open = true } = {}) {
  const context = await browser.newContext({ ...device, reducedMotion: "no-preference", acceptDownloads: true });
  await context.addInitScript((lang) => {
    localStorage.setItem("mishmishah:locale", lang);
    localStorage.setItem("mishmishah:beta-banner", "closed");
    localStorage.setItem("mishmishah:m-pinch-seen", "1");
  }, lang);
  await context.addInitScript(stub, { none });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e).slice(0, 160)));
  await page.goto(base + url, { waitUntil: "load" });
  await page.waitForFunction((dir) => document.documentElement.dir === dir, lang === "ar" ? "rtl" : "ltr", { timeout: 20000 }).catch(() => {});
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await page.waitForTimeout(1500);
  /* the phone's home opens it from its menu (round 2, 2026-12-12) */
  if (open && (await page.locator("[role=dialog]").count()) === 0) {
    await page.getByRole("button", { name: WORDS[lang].menu, exact: true }).tap();
    await page.waitForTimeout(400);
    await page.getByRole("button", { name: WORDS[lang].open, exact: true }).tap();
  }
  await page.waitForSelector("[role=dialog]", { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(2500);
  await page.evaluate(() => document.querySelectorAll("nextjs-portal").forEach((e) => e.remove()));
  return { context, page, errors, dialog: page.locator("[role=dialog]") };
}
const sheetButton = (page, name) => page.locator("[role=dialog] section").getByRole("button", { name, exact: true });
const openShare = async (page, w) => {
  await page.locator("[role=dialog] nav").getByRole("button", { name: w.share, exact: true }).tap();
  return page
    .waitForFunction(() => { const i = document.querySelector("[role=dialog] section img"); return !!i && i.complete && i.naturalWidth > 0; }, null, { timeout: 60000 })
    .then(() => true, () => false);
};
const note = (page) => page.evaluate(() => [...document.querySelectorAll("[role=dialog] [role=status]")].map((e) => e.textContent.trim()).join(" | "));

for (const [phone, device] of PHONES) {
  for (const lang of ["ar", "en"]) {
    const w = WORDS[lang];
    const tag = `${phone} ${lang}`;

    /* 1. the sheet's one button shares the card and the line with its link */
    const a = await visit(device, lang);
    /* a design of their own first — a new visitor opening the link must see something other than the plain look they would get anyway */
    await a.page.locator("[role=dialog] nav").getByRole("button", { name: w.design, exact: true }).tap();
    await a.page.waitForTimeout(800);
    await sheetButton(a.page, w.evening).tap();
    await a.page.waitForTimeout(1500);
    const pictured = await openShare(a.page, w);
    expect(pictured, `${tag}: «${w.share}» opens the picture that will be sent`);
    await sheetButton(a.page, w.share).tap();
    const got = await a.page.waitForFunction(() => window.__shares.length >= 1, null, { timeout: 20000 }).then(() => true, () => false);
    const shared = await a.page.evaluate(() => window.__shares);
    const s = shared[0];
    const png = s && s.files.length === 1 && s.files[0].type === "image/png" && s.files[0].head.join(",") === "137,80,78,71,13,10,26,10";
    const link = s ? (s.text.match(/https?:\/\/\S+/) ?? [""])[0] : "";
    expect(got && png && /#d=/.test(link) && (!w.line || s.text.startsWith(w.line)), `${tag}: its button hands over one PNG card and the line with the link (${s ? s.text.slice(0, 60) : "nothing"})`);
    await a.page.screenshot({ path: join(outDir, `${phone.replace(/ /g, "")}-${lang}-share.png`) });
    expect(a.errors.length === 0, `${tag}: no script errors while sharing${a.errors.length ? ` — ${a.errors[0]}` : ""}`);
    await a.context.close();

    /* 2. a new visitor opens the link: the design, the note, and «تراجع» taking it back in one step */
    if (link) {
      const b = await visit(device, lang, { url: link.replace(/^https?:\/\/[^/]+/, ""), open: false });
      const said = await note(b.page);
      expect(said.includes(w.opened), `${tag} link: opens the visualizer on the design with the note («${said.slice(0, 50)}»)`);
      const undoBtn = b.dialog.locator("[role=status]").getByRole("button", { name: w.undo, exact: true });
      const offered = (await undoBtn.count()) === 1;
      const before = await b.page.evaluate(() => document.querySelector("[role=dialog] svg")?.outerHTML.length ?? 0);
      if (offered) await undoBtn.tap();
      await b.page.waitForTimeout(1500);
      const after = await b.page.evaluate(() => document.querySelector("[role=dialog] svg")?.outerHTML.length ?? 0);
      expect(offered && (await note(b.page)) === "" && before !== after, `${tag} link: «${w.undo}» beside the note takes the sent design back, the note goes`);
      expect(!(await b.page.evaluate(() => location.hash.includes("d="))), `${tag} link: the address is left without the design`);
      expect(b.errors.length === 0, `${tag} link: no script errors${b.errors.length ? ` — ${b.errors[0]}` : ""}`);
      await b.context.close();
    }

    /* 3. a link that cannot be read says so, with nothing to take back */
    const c = await visit(device, lang, { url: "/#d=zz9", open: false });
    const bad = await note(c.page);
    expect(bad.includes(w.unread) && (await c.dialog.locator("[role=status]").getByRole("button").count()) === 0, `${tag} unreadable link: says so, nothing to take back («${bad}»)`);
    await c.context.close();

    /* 4. with no share sheet: «حفظ الصورة», and it saves the card */
    const e = await visit(device, lang, { none: true });
    await openShare(e.page, w);
    const saveBtn = sheetButton(e.page, w.save);
    const labelled = (await saveBtn.count()) === 1;
    const dl = labelled ? await Promise.all([e.page.waitForEvent("download", { timeout: 20000 }).catch(() => null), saveBtn.tap()]).then(([x]) => x) : null;
    expect(labelled && dl?.suggestedFilename() === "mishmishah-outfit.png", `${tag} no share sheet: «${w.save}» saves the card (${dl?.suggestedFilename() ?? "nothing"})`);
    await e.context.close();
  }
}

const fails = results.filter((r) => r.startsWith("FAIL")).length;
writeFileSync(join(outDir, "report.txt"), results.join("\n"));
console.log(results.join("\n"));
console.log(`${results.filter((r) => r.startsWith("PASS")).length} passed, ${fails} failed`);
await browser.close();
process.exit(fails ? 1 : 0);

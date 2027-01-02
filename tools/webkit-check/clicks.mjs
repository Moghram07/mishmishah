/*
  Desktop's figure, clicked (2027-01-02, the user's ask): any part of it
  changes that part, as on the phone. Over a part the pointer is a hand and
  a small label names it, as the phone's bubble does; a click opens that
  part's row in the panel — always open on desktop — and lights it a moment:
  on «القصّة» or «الإضافات» the part's own row, in whichever of the two it
  is; on «الأقمشة» the part's cloth, chosen, and said («قماش الأعلى»); the
  skin lights the skin tone under the figure; the empty background does
  nothing; a drag while zoomed in never clicks, and a click zoomed in still
  works. «اضغط على أي جزء لتغييره» shows once on a first visit. For her and
  for him, at 1440 × 900, in the run's language and theme.

  Each part is found on the figure as drawn: every 6 px over the stage, the
  top garment region whose silhouette — the shapes of the mask it is drawn
  through — holds the point, as the app asks; else the skin.
*/
import { writeFileSync } from "node:fs";
import { join } from "node:path";

const MORE = {
  en: { clickHint: "Click any part to change it", thobe: "Thobe", collar: "Collar", cut: "Cut", extras: "Extras", fabrics: "Fabrics", body: "Mannequin", male: "Male", jacket: "Jacket", abaya: "Abaya" },
  ar: { clickHint: "اضغط على أي جزء لتغييره", thobe: "ثوب", collar: "الياقة", cut: "القصّة", extras: "الإضافات", fabrics: "الأقمشة", body: "المجسم", male: "رجالي", jacket: "جاكيت", abaya: "عباية" },
};

export async function checkClicks({ browser, base, lang, theme, tag, w, expect, errors, outDir }) {
  const m = MORE[lang];
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, reducedMotion: "no-preference" });
  await context.addInitScript(
    ({ lang, theme }) => {
      localStorage.setItem("mishmishah:locale", lang);
      localStorage.setItem("mishmishah:theme", theme);
      localStorage.setItem("mishmishah:beta-banner", "closed");
      /* every ring a click lights, as it comes */
      window.__lit = [];
      new MutationObserver((list) => {
        for (const r of list) {
          const el = r.target;
          if (!(el instanceof HTMLElement)) continue;
          const was = (r.oldValue ?? "").split(/\s+/);
          for (const k of ["viz-lit", "viz-lit-still"])
            if (el.classList.contains(k) && !was.includes(k))
              window.__lit.push({ k, row: el.dataset.row ?? null, skin: el.hasAttribute("data-skin-bar"), editing: el.hasAttribute("data-editing"), rows: el.hasAttribute("data-rows") });
        }
      }).observe(document, { subtree: true, attributes: true, attributeFilter: ["class"], attributeOldValue: true });
    },
    { lang, theme }
  );
  const page = await context.newPage();
  page.on("pageerror", (e) => errors.push(String(e).slice(0, 160)));
  const shot = async (name) => {
    const png = await page.screenshot({ timeout: 90000 }).catch(() => null);
    if (png) writeFileSync(join(outDir, `${tag}-click-${name}.png`), png);
  };
  const open = async () => {
    await page.goto(base + "/fabrics/fb-yellow-floral-cotton", { waitUntil: "load" });
    await page.waitForFunction((dir) => document.documentElement.dir === dir, lang === "ar" ? "rtl" : "ltr", { timeout: 20000 }).catch(() => {});
    await page.waitForTimeout(1500);
    await page.getByRole("button", { name: w.seeIt }).first().click();
    await page.waitForFunction(() => document.querySelectorAll("[data-viz-desktop] [data-garment]").length > 0, null, { timeout: 30000 }).catch(() => {});
  };

  /* the hint, on the first visit: shown, then gone by itself — and not on the next */
  await open();
  const hint = await page
    .waitForSelector("[data-viz-desktop] [data-hint=click]", { timeout: 20000 })
    .then((h) => h.textContent())
    .catch(() => null);
  const shownAt = Date.now();
  const gone = await page
    .waitForSelector("[data-viz-desktop] [data-hint=click]", { state: "detached", timeout: 30000 })
    .then(() => true)
    .catch(() => false);
  const shownFor = (Date.now() - shownAt) / 1000;
  expect(hint?.trim() === m.clickHint && gone && shownFor >= 2.5, `${tag} desktop: «${m.clickHint}» on the first visit, gone by itself (${hint === null ? "never shown" : `«${hint.trim()}», ${gone ? `gone after ${shownFor.toFixed(1)} s` : "still there after 30 s"}`})`);
  await open();
  await page.waitForTimeout(5000);
  const again = await page.locator("[data-viz-desktop] [data-hint=click]").count();
  expect(again === 0, `${tag} desktop: the hint not again on the next visit${again ? " — shown again" : ""}`);
  await page.waitForTimeout(1500);

  const stageSvg = `(() => { let s = document.querySelector("[data-viz-desktop] [data-garment]")?.closest("svg"); while (s?.parentElement?.closest("svg")) s = s.parentElement.closest("svg"); return s; })()`;
  const spots = () =>
    page.evaluate((find) => {
      const svg = eval(find);
      const stage = svg.parentElement.getBoundingClientRect();
      /* the figure's box — its garments and its skin — on the stage: a point every `step` px, some 8000 of them at most */
      const fig = [...svg.querySelectorAll("[data-garment], [data-skin]")].map((g) => g.getBoundingClientRect()).filter((b) => b.width > 0);
      const r = fig.length
        ? { left: Math.min(...fig.map((b) => b.left)), top: Math.min(...fig.map((b) => b.top)), right: Math.max(...fig.map((b) => b.right)), bottom: Math.max(...fig.map((b) => b.bottom)) }
        : svg.getBoundingClientRect();
      const [left, top, right, bottom] = [Math.max(r.left, stage.left), Math.max(r.top, stage.top), Math.min(r.right, stage.right), Math.min(r.bottom, stage.bottom)];
      const step = Math.max(6, Math.ceil(Math.sqrt(((right - left) * (bottom - top)) / 8000)));
      const toCanvas = svg.getScreenCTM().inverse();
      const inMask = (id, p) => {
        const mk = document.getElementById(id);
        return !!mk && [...mk.querySelectorAll("path, rect, ellipse, circle, polygon")].some((el) => {
          let t = new DOMMatrix();
          for (let n = el; n && n !== mk; n = n.parentElement) {
            const c = n.transform?.baseVal?.consolidate();
            if (c) t = c.matrix.multiply(t);
          }
          return el.isPointInFill(p.matrixTransform(t.inverse()));
        });
      };
      /* what the panel's and the dock's buttons cover can't be clicked through */
      const covered = (x, y) => !!document.elementFromPoint(x, y)?.closest("button, input, [data-skin-bar], [role=menu]");
      const regions = [...svg.querySelectorAll("[data-garment] [data-mask]")].reverse();
      const at = {};
      for (let y = top + 3; y < bottom; y += step)
        for (let x = left + 3; x < right; x += step) {
          if (covered(x, y)) continue;
          const p = new DOMPoint(x, y).matrixTransform(toCanvas);
          const reg = regions.find((g) => inMask(g.dataset.mask, p));
          const what = reg
            ? `${reg.closest("[data-garment]").dataset.garment}|${reg.dataset.region}`
            : document.elementsFromPoint(x, y).some((el) => svg.contains(el) && el.closest("[data-skin]"))
              ? "skin"
              : null;
          if (what) (at[what] ??= []).push([x, y]);
        }
      return { at, box: [left, top, right, bottom], stage: [stage.left, stage.top, stage.right, stage.bottom] };
    }, stageSvg);
  const state = () =>
    page.evaluate((find) => {
      const svg = eval(find);
      const l = document.querySelector("[data-part-label]");
      const panel = document.querySelector("[data-viz-desktop] aside");
      const head = panel?.querySelector(":scope > .sticky")?.getBoundingClientRect().bottom ?? 0;
      const pb = panel?.getBoundingClientRect();
      const open = [...document.querySelectorAll("[data-viz-desktop] [data-row] > button[aria-expanded=true]")].map((b) => {
        const r = b.getBoundingClientRect();
        return { row: b.parentElement.dataset.row, seen: !!pb && r.top >= head - 1 && r.bottom <= pb.bottom + 1 };
      });
      return {
        tab: document.querySelector("[data-viz-desktop] [role=tab][aria-selected=true]")?.textContent?.trim() ?? null,
        open,
        lit: window.__lit.slice(),
        label: l && l.style.display !== "none" ? l.textContent : null,
        /* the hand: on the bare layer over the figure, which takes its presses */
        cursor: document.querySelector("[data-viz-desktop] [data-stage-cover]")?.style.cursor ?? "",
        view: svg.getAttribute("viewBox"),
      };
    }, stageSvg);
  const hoverAt = async ([x, y]) => {
    await page.mouse.move(x - 4, y - 4);
    await page.mouse.move(x, y, { steps: 2 });
    await page.waitForTimeout(300);
    return state();
  };
  const clickAt = async ([x, y]) => {
    await page.evaluate(() => (window.__lit.length = 0));
    await page.mouse.click(x, y);
    await page.waitForTimeout(900);
    return state();
  };
  const said = (s) => `tab «${s.tab}», open ${s.open.map((o) => `${o.row}${o.seen ? "" : " (out of view)"}`).join(", ") || "none"}, lit ${s.lit.map((l) => l.row ?? (l.skin ? "the skin tone" : l.editing ? "the garment picker" : l.rows ? "the rows" : "?")).join(", ") || "nothing"}${s.label ? `, label «${s.label}»` : ""}`;
  const pickTab = async (name) => {
    await page.getByRole("tab", { name, exact: true }).click();
    await page.waitForTimeout(500);
  };
  const rowsOn = () => page.evaluate(() => [...document.querySelectorAll("[data-viz-desktop] [data-rows] > [data-row]")].map((r) => r.dataset.row));

  /* a part: hovered — the hand and its name — then clicked: its row open, in view, and lit */
  const part = async (name, at, { label, row, tab, skin = false, own = false }) => {
    const h = await hoverAt(at);
    const s = await clickAt(at);
    const litRow = skin ? s.lit.some((l) => l.skin && l.k === "viz-lit-still") : own ? s.lit.some((l) => l.rows || l.editing) : s.lit.some((l) => l.row === row);
    const opened = skin || own || s.open.some((o) => o.row === row && o.seen);
    const ok = h.label === label && h.cursor === "pointer" && litRow && opened && (!tab || s.tab === tab);
    expect(ok, `${tag} desktop: the ${name} (${Math.round(at[0])}, ${Math.round(at[1])}) — a hand and «${label}» over it, and a click ${skin ? "lights the skin tone" : own ? "lights the garment's own rows" : `opens «${row}»${tab ? ` on «${tab}»` : ""}, in view, lit`} (hover: ${h.label === null ? "no label" : `«${h.label}»`}, cursor ${h.cursor || "plain"}; click: ${said(s)})`);
    return s;
  };

  /* her, on the plain look */
  const found = await spots();
  const at = (k) => found.at[k] ?? [];
  const cx = (found.box[0] + found.box[2]) / 2;
  const middle = (pts) => pts[Math.floor(pts.length / 2)];
  const skin = at("skin");
  const crown = Math.min(...skin.map(([, y]) => y));
  const face = skin.filter(([, y]) => Math.abs(y - (crown + 24)) <= 3).sort((a, b) => Math.abs(a[0] - cx) - Math.abs(b[0] - cx))[0];
  const top = at("female-dress|top");
  const topY = [Math.min(...top.map(([, y]) => y)), Math.max(...top.map(([, y]) => y))];
  const chest = top.filter(([, y]) => Math.abs(y - (topY[0] + 0.4 * (topY[1] - topY[0]))) <= 3).sort((a, b) => Math.abs(a[0] - cx) - Math.abs(b[0] - cx))[0];
  const out = top.filter(([, y]) => y < topY[0] + 0.5 * (topY[1] - topY[0])).sort((a, b) => Math.abs(b[0] - cx) - Math.abs(a[0] - cx))[0];
  const sleeveAt = out && [out[0] + Math.sign(cx - out[0]) * 6, out[1]];
  const skirt = middle(at("female-dress|bottom"));
  const herFound = [face, chest, sleeveAt, skirt].every(Boolean);
  expect(herFound, `${tag} desktop: her face, top, a sleeve and the skirt found on the figure (${Object.keys(found.at).join(", ")})`);
  if (herFound) {
    await part("face", face, { label: w.skinPart, skin: true });
    await part("top", chest, { label: w.top, row: "neckline", tab: m.cut });
    await part("sleeve", sleeveAt, { label: w.sleeve, row: "sleeve", tab: m.cut });
    await shot("sleeve");
    await part("skirt", skirt, { label: w.skirt, row: "skirt", tab: m.cut });

    /* «الأقمشة»: the part's cloth chosen, and said */
    await pickTab(m.fabrics);
    for (const [name, spot, region, words] of [
      ["sleeve", sleeveAt, "top", w.topCloth],
      ["skirt", skirt, "bottom", w.bottomCloth],
    ]) {
      await hoverAt(spot);
      const s = await clickAt(spot);
      const row = `fabric-female-dress:${region}`;
      const ok = s.tab === m.fabrics && s.open.some((o) => o.row === row && o.seen) && s.lit.some((l) => l.row === row) && s.label === words;
      expect(ok, `${tag} desktop: on «${m.fabrics}» a click on the ${name} chooses its cloth, lit, and says «${words}» (${said(s)})`);
      if (name === "sleeve") await shot("sleeve-cloth");
    }

    /* the empty background: nothing */
    await pickTab(m.cut);
    const before = await state();
    const empty = [(found.stage[0] + found.box[0]) / 2, (found.box[1] + found.box[3]) / 2];
    const sEmpty = await clickAt(empty);
    const same = JSON.stringify(sEmpty.open) === JSON.stringify(before.open) && sEmpty.tab === before.tab && sEmpty.lit.length === 0;
    expect(same, `${tag} desktop: a click on the empty background does nothing (${said(sEmpty)})`);

    /* zoomed in: a drag moves the close-up and clicks nothing; a click still clicks */
    const slider = page.locator("[data-viz-desktop] input[type=range]");
    await slider.focus();
    for (let i = 0; i < 4; i++) await slider.press("ArrowUp");
    await page.waitForTimeout(2500);
    const zoomed = await spots();
    const zTop = zoomed.at["female-dress|top"] ?? zoomed.at["female-dress|bottom"] ?? [];
    const zAt = middle(zTop);
    if (zAt) {
      const z0 = await state();
      await page.evaluate(() => (window.__lit.length = 0));
      await page.mouse.move(...zAt);
      await page.mouse.down();
      for (let i = 1; i <= 8; i++) await page.mouse.move(zAt[0] + 5 * i, zAt[1] + 3 * i);
      await page.mouse.up();
      await page.waitForTimeout(900);
      const z1 = await state();
      const moved = z1.view !== z0.view;
      expect(moved && z1.lit.length === 0 && JSON.stringify(z1.open) === JSON.stringify(z0.open), `${tag} desktop: zoomed in, a drag moves the close-up and clicks nothing (${moved ? "moved" : "did not move"}; ${said(z1)})`);
      const zBack = await spots();
      const zPart = middle(zBack.at["female-dress|top"] ?? zBack.at["female-dress|bottom"] ?? []);
      const z2 = zPart ? await clickAt(zPart) : null;
      expect(!!z2 && z2.lit.some((l) => l.row), `${tag} desktop: zoomed in, a click on a part still opens its row (${z2 ? said(z2) : "no part found"})`);
    } else expect(false, `${tag} desktop: a part found zoomed in (${Object.keys(zoomed.at).join(", ")})`);
    await slider.focus();
    for (let i = 0; i < 4; i++) await slider.press("ArrowDown");
    await page.waitForTimeout(2000);

    /*
      A jacket and an abaya, put on her from «القصّة»: a click on either, its own options — the
      phone's «تخصيص»: it is the one edited, the picker ringed, and the panel on the group its rows
      are in (a jacket has none in «القصّة»: «الإضافات»).
    */
    const chip = (name) => page.locator("[data-viz-desktop] aside button", { hasText: new RegExp(`^${name}$`) }).first();
    for (const [name, id] of [[m.jacket, "female-jacket"], [m.abaya, "female-abaya"]]) {
      await pickTab(m.cut);
      await chip(name).click();
      await page.waitForSelector(`[data-viz-desktop] [data-garment="${id}"]`, { timeout: 20000 }).catch(() => {});
      await page.waitForTimeout(2500);
      /* a point on it, where it is the garment on top */
      const spot = await page.evaluate((id) => {
        const g = document.querySelector(`[data-viz-desktop] [data-garment="${id}"]`);
        if (!g) return null;
        const b = g.getBoundingClientRect();
        for (const fy of [0.4, 0.5, 0.3, 0.6])
          for (const fx of [0.3, 0.7, 0.2, 0.8]) {
            const [x, y] = [b.left + b.width * fx, b.top + b.height * fy];
            const top = document.elementsFromPoint(x, y).find((el) => el.closest("[data-garment]"));
            if (top?.closest("[data-garment]").dataset.garment === id) return [x, y];
          }
        return null;
      }, id);
      if (!spot) {
        expect(false, `${tag} desktop: her ${name} found on the figure`);
      } else {
        const h = await hoverAt(spot);
        const s = await clickAt(spot);
        const own = await page.evaluate(() => ({
          picked: [...document.querySelectorAll("[data-viz-desktop] [data-editing] button[aria-pressed=true]")].map((b) => b.textContent.trim()),
          picker: !!document.querySelector("[data-viz-desktop] [data-editing]"),
          rows: [...document.querySelectorAll("[data-viz-desktop] [data-rows] > [data-row]")].map((r) => r.dataset.row),
        }));
        const edited = own.picker ? own.picked.includes(name) && s.lit.some((l) => l.editing) : s.lit.some((l) => l.rows);
        const ok = h.label === name && h.cursor === "pointer" && edited && own.rows.length > 0;
        expect(ok, `${tag} desktop: her ${name} clicked opens its own options — the one edited, ${own.picker ? "the picker ringed" : "its rows ringed"}, its rows on «${s.tab}» (hover: «${h.label}», cursor ${h.cursor || "plain"}; picked ${own.picked.join(", ") || "-"}; rows ${own.rows.join(", ") || "none"}; ${said(s)})`);
        if (id === "female-jacket") await shot("jacket");
      }
      await pickTab(m.cut);
      await chip(name).click();
      await page.waitForTimeout(1500);
    }
  }

  /* him, in the thobe */
  await page.getByRole("button", { name: new RegExp(`^${m.body}`) }).first().click();
  await page.getByRole("menuitemradio", { name: m.male, exact: true }).click();
  await page.waitForFunction(() => !!document.querySelector('[data-viz-desktop] [data-garment="male-thobe"]'), null, { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(2500);
  await pickTab(m.extras);
  const extras = await rowsOn();
  await pickTab(m.cut);
  const cut = await rowsOn();
  /* the row a part opens: the first of its parts the thobe has a row for, as the phone's sheet opens */
  const first = (ids) => {
    for (const id of ids) {
      if (cut.includes(id)) return { row: id, tab: m.cut };
      if (extras.includes(id)) return { row: id, tab: m.extras };
    }
    return null;
  };
  const his = await spots();
  const hat = (k) => his.at[k] ?? [];
  const hcx = (his.box[0] + his.box[2]) / 2;
  const hskin = hat("skin");
  const hcrown = Math.min(...hskin.map(([, y]) => y));
  const hface = hskin.filter(([, y]) => Math.abs(y - (hcrown + 24)) <= 3).sort((a, b) => Math.abs(a[0] - hcx) - Math.abs(b[0] - hcx))[0];
  const body = hat("male-thobe|body");
  const bodyY = [Math.min(...body.map(([, y]) => y)), Math.max(...body.map(([, y]) => y))];
  const near = (f) => body.filter(([, y]) => Math.abs(y - (bodyY[0] + f * (bodyY[1] - bodyY[0]))) <= 3).sort((a, b) => Math.abs(a[0] - hcx) - Math.abs(b[0] - hcx))[0];
  /* the chest beside the placket, not on it */
  const hchest = (() => {
    const row = body.filter(([, y]) => Math.abs(y - (bodyY[0] + 0.22 * (bodyY[1] - bodyY[0]))) <= 3).sort((a, b) => Math.abs(a[0] - hcx) - Math.abs(b[0] - hcx));
    return row.find(([x]) => Math.abs(x - hcx) >= 30);
  })();
  const legs = near(0.8);
  const hout = body.filter(([, y]) => y < bodyY[0] + 0.35 * (bodyY[1] - bodyY[0])).sort((a, b) => Math.abs(b[0] - hcx) - Math.abs(a[0] - hcx))[0];
  const hsleeve = hout && [hout[0] + Math.sign(hcx - hout[0]) * 6, hout[1]];
  const collar = middle(hat("male-thobe|collar"));
  const himFound = [hface, hchest, legs, hsleeve, collar].every(Boolean);
  expect(himFound, `${tag} desktop: his face, chest, legs, a sleeve and the collar found on the figure (${Object.keys(his.at).join(", ")}; rows: «${m.cut}» ${cut.join(", ")}; «${m.extras}» ${extras.join(", ")})`);
  if (himFound) {
    await part("face (him)", hface, { label: w.skinPart, skin: true });
    const chestRow = first(["neckline", "collar"]);
    await part("thobe's chest", hchest, chestRow ? { label: m.thobe, ...chestRow } : { label: m.thobe, own: true });
    await part("sleeve (him)", hsleeve, { label: w.sleeve, ...first(["sleeve"]) });
    const legsRow = first(["skirt", "leg"]);
    await part("thobe below the waist", legs, legsRow ? { label: m.thobe, ...legsRow } : { label: m.thobe, own: true });
    await part("collar (him)", collar, { label: m.collar, ...first(["collar", "neckline"]) });
    await shot("collar-him");
  }
  await context.close();
}

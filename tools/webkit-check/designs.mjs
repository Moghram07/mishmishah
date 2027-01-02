/*
  Every design on the phone, tapped (round 4, 2027-01-01, the user's ask): every ready-made look, for her
  and for him, and every skirt shape, waist and neckline — each must come on screen after its tap,
  complete, and turn sharp once zoomed in; and a neckline changed and changed back must give the very
  picture it had. On the XR, four looks with the gathered skirt never came: the picture's check turned
  them away and kept the last good one, and the tap seemed to do nothing. Split over the four runs, a
  part each — every design takes most of a minute on this WebKit: ar-light her looks; ar-dark his looks
  and her skirt shapes; en-light her waists and necklines; en-dark the neckline round trips. The phone
  offers the looks the fabric suits: hers in the yellow floral, then her abaya in black crepe satin;
  his in winter navy, which suits all four. Her skirts in a tartan, her waists and necklines in the
  plain dress's own plain cloth.

  A design has come when the stage says its picture is on screen: the diagnostic mode's line for it (its
  hook set here, as ?diag=1 sets it), which also says how many tries it took and why any failed.
  Complete: each block of 16 CSS px of the picture, read from the canvas itself, against the drawing it
  was made from — the stage's own svg, made visible for a moment with the pictures hidden — at the same
  point of the figure. A block the picture covers whole is held against the drawing's colour there; a
  block it leaves empty, against the stage with nothing drawn: the drawing must leave it empty too. A
  block off by over 48 levels is print missing, white cloth, the body uncovered, a part not drawn, or
  another design — and not one may be: on whole pictures every block came within 5 levels, and a patch
  of 45 by 35 CSS px painted white on one failed it (9 blocks off, 131 levels). The sharp picture is
  checked the same way, once zoomed in — by a pinch, or by the stage framing the part a sheet is open
  on. And through every change, no frame with the live drawing on screen, nor one with no picture.

  The «coming» sign (2027-01-01, the user's ask): a design that takes over about a second after its tap
  shows a small sign in the stage's corner until its picture is on screen. Watched every frame: from
  1.2 s after the tap until the picture, frames drawn without it for no more than 0.1 s — not counting
  while the drawing holds the page (over 50 ms between two frames), when no frame is drawn at all and
  the sign can only come at the first free moment: WebKit here can draw a frame or two before a timer
  that is due, and then a drawing step of up to 0.6 s (2027-01-02); the line gives the longest hold;
  on no tap whose picture took under 0.9 s; gone within 0.5 s of the picture; and over
  none of the figure — the soft picture on screen read under it as it comes. The sign waits on the
  change itself: never sooner than 0.2 s after the design is on the page — the stage's line for it,
  "trying" — so where that came late (on battery the page took up to 2.8 s over a tap, 2027-01-02),
  the frames are counted from 0.25 s after it.
*/
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { PNG } from "./png.mjs";

/* her plain dress in its own plain fabric; in the yellow floral, the user's — a print, where one missing shows; in a tartan */
const HER = "1.f.0~dress";
const HER_PRINT = "1.f.0~dress_f.yellow-floral-cotton";
const HER_TARTAN = "1.f.0~dress_f.red-tartan";
/* the looks the phone offers are those the fabric suits: the winter navy suits all four of his, the black crepe satin her abaya */
const HIM = "1.m.0~thobe_f.winter-navy";
const ABAYA_CLOTH = "1.f.0~dress_f.black-crepe-satin";
/* the sailor look in the yellow floral, as the user had it (IMG_2663): its collar, braid and scarf */
const SAILOR = "1.f.0~dress_n.boat_c.sailor_s.set-in.sleeveless_k.pleated.midi.natural_b.none_u.waist.two_x.three.collar.hem_t.scarf.neck_f.yellow-floral-cotton.trim.white.tie.red";
const OFF = 48;

/* `most`: at most that many of each list, for trying this section alone */
export async function checkDesigns({ context, base, tag, w, expect, errors, outDir, dpr, most = Infinity }) {
  const part = { "ar-light": "her looks", "ar-dark": "his looks, her skirts", "en-light": "her waists and necklines", "en-dark": "neckline round trips" }[tag];
  const page = await context.newPage();
  page.on("pageerror", (e) => errors.push(String(e).slice(0, 160)));
  await page.addInitScript(() => {
    window.__lastMut = performance.now();
    new MutationObserver(() => (window.__lastMut = performance.now())).observe(document, { subtree: true, childList: true, attributes: true });
    /* the diagnostic mode's hooks, as ?diag=1 sets them: each design asked for, each picture drawn */
    window.__designs = [];
    window.__diagDesign = (r) => window.__designs.push({ ...r, t: performance.now() });
    window.__stages = [];
    window.__diagStage = (r) => window.__stages.push({ ...r, t: performance.now() });
    /* each frame while `on`: the live drawing on screen, or no picture */
    const vis = (window.__vis = { on: false, all: 0, live: 0, none: 0 });
    const shows = (c) => !!c && c.isConnected && c.width > 0 && getComputedStyle(c).visibility === "visible";
    const tick = () => {
      for (const c of document.querySelectorAll("[role=dialog] canvas[data-picture=sharp]")) if (c.__shownAt === undefined && c.isConnected && getComputedStyle(c).visibility === "visible") c.__shownAt = performance.now();
      const d = vis.on && document.querySelector("[role=dialog]");
      const svg = d && [...d.querySelectorAll("svg[viewBox]")].sort((a, b) => b.getBoundingClientRect().height - a.getBoundingClientRect().height)[0];
      if (svg) {
        vis.all++;
        if (getComputedStyle(svg).visibility === "visible") vis.live++;
        if (![...d.querySelectorAll("canvas[data-picture]")].some(shows)) vis.none++;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    /* the «coming» sign: when it comes and goes, and how many of the figure's pixels lie under it as it comes */
    const coming = (window.__coming = []);
    window.__bare = [];
    const watch = () => {
      const s = document.querySelector("[role=dialog] [data-coming]");
      const last = coming[coming.length - 1];
      if (s && (!last || last.off !== null)) {
        const r = s.getBoundingClientRect();
        let over = -1;
        const c = [...document.querySelectorAll("[role=dialog] canvas[data-picture=soft]")].filter((c) => c.isConnected && c.width > 0 && getComputedStyle(c).visibility === "visible").pop();
        if (c) {
          const b = c.getBoundingClientRect();
          const k = c.width / b.width;
          const [x0, y0] = [Math.max(0, Math.floor((r.left - b.left) * k)), Math.max(0, Math.floor((r.top - b.top) * k))];
          const [x1, y1] = [Math.min(c.width, Math.ceil((r.right - b.left) * k)), Math.min(c.height, Math.ceil((r.bottom - b.top) * k))];
          over = 0;
          if (x1 > x0 && y1 > y0) {
            const d = c.getContext("2d").getImageData(x0, y0, x1 - x0, y1 - y0).data;
            for (let i = 3; i < d.length; i += 4) if (d[i] > 16) over++;
          }
        }
        coming.push({ on: performance.now(), off: null, over });
      }
      if (!s && last && last.off === null) last.off = performance.now();
      if (!s) window.__bare.push(performance.now());
      requestAnimationFrame(watch);
    };
    requestAnimationFrame(watch);
  });
  const dialog = page.locator("[role=dialog]");
  const sheet = dialog.locator("section");
  const bar = (name) => dialog.locator("nav").getByRole("button", { name, exact: true });
  const frames2 = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const lastN = () => page.evaluate(() => window.__designs.reduce((m, r) => Math.max(m, r.n), 0));
  /* the pictures on screen now are the old ones: the one to check is the one that comes after */
  const markOld = () => page.evaluate(() => document.querySelectorAll("[role=dialog] canvas[data-picture]").forEach((c) => (c.__old = true)));
  const seen = { all: 0, live: 0, none: 0 };
  const signs = [];
  let loads = 0;
  const tally = async () => {
    const v = await page.evaluate(() => window.__vis ?? null).catch(() => null);
    if (v) for (const k of ["all", "live", "none"]) seen[k] += v[k];
  };
  const open = async (link) => {
    await tally();
    /* a page of its own each time: from one link to the next is only a new hash, and the page would stay (about:blank first: the context's own script can't reach its storage, an error) */
    await page.goto(`${base}/?load=${++loads}#d=${link}`, { waitUntil: "load" });
    await page.waitForFunction(() => window.__designs.some((r) => r.state === "shown"), null, { timeout: 60000, polling: 100 }).catch(() => {});
    await page.evaluate(() => document.querySelectorAll("nextjs-portal").forEach((e) => e.remove()));
    /* the notes on the stage gone, the first visit's hints among them */
    await page.waitForFunction(() => !document.querySelector("[role=dialog] [role=status]") && !document.querySelector("[role=dialog] [data-hint]"), null, { timeout: 30000 }).catch(() => {});
    await page.evaluate(() => (window.__vis.on = true));
    const first = await page.evaluate(() => window.__designs.find((r) => r.state === "shown")?.what ?? "none shown");
    console.log(`${tag} designs: opened ${link} — on screen: ${first}`);
  };
  /* a tap that asks for a new design: until its picture is on screen, 60 s at most; its line in the diagnostic mode */
  const tapFor = async (button) => {
    const n0 = await lastN();
    await markOld();
    const t0 = Date.now();
    const tapAt = await page.evaluate(() => performance.now());
    await button.tap();
    const came = await page
      .waitForFunction((n0) => window.__designs.some((r) => r.n > n0 && r.state === "shown"), n0, { timeout: 60000, polling: 100 })
      .then(() => true, () => false);
    const lines = await page.evaluate((n0) => window.__designs.filter((r) => r.n > n0), n0);
    const shownAt = lines.filter((r) => r.state === "shown").pop()?.t ?? null;
    const last = lines[lines.length - 1];
    const asked = new Set(lines.map((r) => r.n)).size;
    await frames2();
    await page.waitForTimeout(300);
    /* the design on the page: its first line, as the stage is asked for its picture */
    const askedAt = lines[0]?.t ?? tapAt;
    if (came && shownAt !== null)
      signs.push({
        took: shownAt - tapAt,
        shows: await page.evaluate((t) => window.__coming.filter((c) => c.on >= t), tapAt),
        /* frames drawn without the sign from 1.2 s after the tap — and 0.25 s after the design is on the page — until the picture */
        bare: await page.evaluate(([a, b]) => {
          const f = window.__bare.filter((t) => t > a && t < b);
          /* the frames drawn one after another without it, and the longest the drawing held the page between two */
          let [ms, held] = [0, 0];
          for (let i = 1; i < f.length; i++) {
            const gap = f[i] - f[i - 1];
            if (gap > 50) held = Math.max(held, gap);
            else ms += gap;
          }
          return { n: f.length, ms, held };
        }, [Math.max(tapAt + 1200, askedAt + 250), shownAt - 50]),
        shownAt,
        tapAt,
        askedAt,
      });
    return { came, asked, last, wall: Date.now() - t0, shownAt };
  };
  const said = ({ came, asked, last, wall }) =>
    came
      ? `shown ${(last.ms / 1000).toFixed(1)} s after the tap${last.tries > 1 ? ` — ${last.tries} tries (${last.why ?? "?"})` : ", first try"}${asked > 1 ? `, ${asked} designs asked for` : ""}`
      : last
        ? `not shown in ${(wall / 1000).toFixed(0)} s — ${last.state}, ${last.tries} tries${last.why ? ` (${last.why})` : ""}`
        : `no design asked for in ${(wall / 1000).toFixed(0)} s`;

  /* the picture of `which` on screen — the newest — against the drawing it was made from */
  const complete = async (which, name) => {
    const pic = await page.evaluate((which) => {
      const c = [...document.querySelectorAll(`[role=dialog] canvas[data-picture=${which}]`)].filter((c) => !c.__old && c.isConnected && c.width > 0).pop();
      if (!c) return null;
      const css = { w: parseFloat(c.style.width), h: parseFloat(c.style.height) };
      const [vx, vy, vw, vh] = c.dataset.pictureFrame.split(/[\s,]+/).map(Number);
      const k = Math.min(css.w / vw, css.h / vh);
      const [x0, y0] = [(css.w - vw * k) / 2, (css.h - vh * k) / 2];
      const ppc = c.width / css.w;
      const data = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
      const B = Math.round(16 * ppc);
      const toUser = (px, py) => [vx + (px / ppc - x0) / k, vy + (py / ppc - y0) / k];
      const blocks = [];
      for (let by = 0; by + B <= c.height; by += B)
        for (let bx = 0; bx + B <= c.width; bx += B) {
          let r = 0, g = 0, b = 0, n = 0, low = 255, high = 0;
          for (let y = by; y < by + B; y += 2)
            for (let x = bx; x < bx + B; x += 2) {
              const i = (y * c.width + x) * 4;
              low = Math.min(low, data[i + 3]);
              high = Math.max(high, data[i + 3]);
              r += data[i];
              g += data[i + 1];
              b += data[i + 2];
              n++;
            }
          if (low >= 250) blocks.push([...toUser(bx, by), ...toUser(bx + B, by + B), 1, r / n, g / n, b / n]);
          else if (high <= 8) blocks.push([...toUser(bx, by), ...toUser(bx + B, by + B), 0]);
        }
      return { size: `${c.width}×${c.height}`, blocks, url: null };
    }, which);
    if (!pic) return { ok: false, text: `no ${which} picture on screen` };
    /* the drawing itself, made visible at the whole figure with the pictures and the notes hidden; and the stage with nothing drawn */
    const at = await page.evaluate(() => {
      window.__vis.on = false;
      const d = document.querySelector("[role=dialog]");
      const stage = d.querySelector(".touch-none");
      const svg = [...d.querySelectorAll("svg[viewBox]")].sort((a, b) => b.getBoundingClientRect().height - a.getBoundingClientRect().height)[0];
      stage.querySelector(":scope > .will-change-transform").style.opacity = "0";
      stage.querySelector(":scope > .z-20").style.visibility = "hidden";
      const s = stage.getBoundingClientRect();
      const sh = d.querySelector("section");
      const bottom = sh ? Math.min(s.bottom, sh.getBoundingClientRect().top) : s.bottom;
      const r = svg.getBoundingClientRect();
      return { clip: { x: s.left, y: s.top, width: s.width, height: Math.floor(bottom - s.top) }, box: [r.x, r.y, r.width, r.height], vb: svg.getAttribute("viewBox").split(/[\s,]+/).map(Number) };
    });
    await frames2();
    const emptyPng = await page.screenshot({ clip: at.clip, timeout: 90000 });
    await page.evaluate(() => ([...document.querySelectorAll("[role=dialog] svg[viewBox]")].sort((a, b) => b.getBoundingClientRect().height - a.getBoundingClientRect().height)[0].style.visibility = "visible"));
    await frames2();
    await page.waitForTimeout(1200);
    const drawnPng = await page.screenshot({ clip: at.clip, timeout: 90000 });
    await page.evaluate(() => {
      const d = document.querySelector("[role=dialog]");
      const stage = d.querySelector(".touch-none");
      [...d.querySelectorAll("svg[viewBox]")].sort((a, b) => b.getBoundingClientRect().height - a.getBoundingClientRect().height)[0].style.visibility = "";
      stage.querySelector(":scope > .will-change-transform").style.opacity = "";
      stage.querySelector(":scope > .z-20").style.visibility = "";
    });
    await frames2();
    await page.evaluate(() => (window.__vis.on = true));
    const [E, D] = [PNG.decode(emptyPng), PNG.decode(drawnPng)];
    const [vx, vy, vw, vh] = at.vb;
    const k = Math.min(at.box[2] / vw, at.box[3] / vh);
    const [ox, oy] = [at.box[0] + (at.box[2] - vw * k) / 2, at.box[1] + (at.box[3] - vh * k) / 2];
    const toShot = ([ux, uy]) => [(ox + (ux - vx) * k - at.clip.x) * dpr, (oy + (uy - vy) * k - at.clip.y) * dpr];
    const mean = (img, x0, y0, x1, y1) => {
      let r = 0, g = 0, b = 0, n = 0;
      for (let y = Math.round(y0); y < Math.round(y1); y++)
        for (let x = Math.round(x0); x < Math.round(x1); x++) {
          const i = (y * img.width + x) * img.ch;
          r += img.data[i];
          g += img.data[i + 1];
          b += img.data[i + 2];
          n++;
        }
      return n ? [r / n, g / n, b / n] : null;
    };
    const apart = (p, q) => (Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) + Math.abs(p[2] - q[2])) / 3;
    let solid = 0, clear = 0, off = 0, worst = 0;
    for (const [ux0, uy0, ux1, uy1, whole, r, g, b] of pic.blocks) {
      const [x0, y0] = toShot([ux0, uy0]);
      const [x1, y1] = toShot([ux1, uy1]);
      /* inside what shows of the stage, a CSS px in from its edges */
      if (x0 < dpr || y0 < dpr || x1 > D.width - dpr || y1 > D.height - dpr || x1 - x0 < 1 || y1 - y0 < 1) continue;
      const q = mean(D, x0, y0, x1, y1);
      const d = whole ? apart([r, g, b], q) : apart(mean(E, x0, y0, x1, y1), q);
      if (whole) solid++;
      else clear++;
      worst = Math.max(worst, d);
      if (d > OFF) off++;
    }
    /* on pictures that were whole, the blocks came within 5 levels of the drawing: not one may be off — and enough covered to say so (her mermaid skirt's figure covers 98) */
    const ok = solid >= 40 && off === 0;
    if (!ok) {
      writeFileSync(join(outDir, `${tag}-design-${name}-drawn.png`), drawnPng);
      const url = await page.evaluate((which) => [...document.querySelectorAll(`[role=dialog] canvas[data-picture=${which}]`)].filter((c) => !c.__old && c.isConnected && c.width > 0).pop()?.toDataURL("image/png") ?? null, which);
      if (url) writeFileSync(join(outDir, `${tag}-design-${name}-${which}.png`), Buffer.from(url.split(",")[1], "base64"));
    }
    return { ok, text: `${which} ${pic.size} ${ok ? "complete" : "NOT complete"} (${off} of ${solid + clear} blocks off — ${solid} covered, ${clear} empty; worst ${Math.round(worst)} levels)` };
  };

  /* zoomed in, 3×, by a pinch about the stage's middle */
  const stageNow = () => page.evaluate(() => { const r = document.querySelector("[role=dialog] .touch-none").getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  const touch = (type, pts) =>
    page.evaluate(({ type, pts }) => {
      const el = document.querySelector("[role=dialog] .touch-none");
      for (const [id, x, y] of pts) el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: id, pointerType: "touch", isPrimary: id === 61, clientX: x, clientY: y, buttons: type === "pointerup" ? 0 : 1 }));
    }, { type, pts });
  const glide = (from, to, steps) =>
    page.evaluate(async ({ from, to, steps }) => {
      const el = document.querySelector("[role=dialog] .touch-none");
      for (let i = 1; i <= steps; i++) {
        await new Promise((r) => requestAnimationFrame(r));
        from.forEach(([id, x0, y0], k) => {
          const [, x1, y1] = to[k];
          el.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, cancelable: true, pointerId: id, pointerType: "touch", isPrimary: id === 61, clientX: x0 + ((x1 - x0) * i) / steps, clientY: y0 + ((y1 - y0) * i) / steps, buttons: 1 }));
        });
      }
    }, { from, to, steps });
  const zoomIn = async () => {
    const s = await stageNow();
    const [x, y] = [s.x + s.w / 2, s.y + s.h * 0.45];
    await touch("pointerdown", [[61, x - 20, y], [62, x + 20, y]]);
    await glide([[61, x - 20, y], [62, x + 20, y]], [[61, x - 60, y], [62, x + 60, y]], 10);
    await touch("pointerup", [[61, x - 60, y], [62, x + 60, y]]);
  };
  /* the whole figure again: a double tap on the stage beside it */
  /* how far in the stage is: the whole figure on it — the drawing's own frame — against the frame shown */
  const zoomedNow = () =>
    page.evaluate(() => {
      const d = document.querySelector("[role=dialog]");
      const svg = [...d.querySelectorAll("svg[viewBox]")].sort((a, b) => b.getBoundingClientRect().height - a.getBoundingClientRect().height)[0];
      const f = d.querySelector("[data-frame]")?.getAttribute("data-frame");
      return svg && f ? Number(svg.getAttribute("viewBox").split(/[\s,]+/)[2]) / Number(f.split(/[\s,]+/)[2]) : 1;
    });
  const wholeAgain = async () => {
    await page.evaluate(() => {
      const stage = document.querySelector("[role=dialog] .touch-none");
      const r = stage.getBoundingClientRect();
      const [x, y] = [r.left + 14, r.top + r.height / 2];
      for (const t of [0, 1])
        setTimeout(() => {
          stage.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerId: 71 + t, pointerType: "touch", isPrimary: true, clientX: x, clientY: y, buttons: 1 }));
          stage.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, pointerId: 71 + t, pointerType: "touch", isPrimary: true, clientX: x, clientY: y, buttons: 0 }));
        }, t * 120);
    });
    const t0 = Date.now();
    while ((await zoomedNow()) > 1.001 && Date.now() - t0 < 20000) await page.waitForTimeout(200);
    await page.waitForTimeout(600);
  };
  /* zoomed in — by a pinch, unless the stage is already framed on a part — the sharp picture: up to 150 s on this WebKit */
  const sharpens = async (name, shownAt) => {
    const pinched = (await zoomedNow()) <= 1.001;
    if (pinched) await zoomIn();
    const from = pinched ? await page.evaluate(() => performance.now()) : shownAt;
    const t0 = Date.now();
    const came = await page
      .waitForFunction(() => [...document.querySelectorAll("[role=dialog] canvas[data-picture=sharp]")].some((c) => !c.__old && c.isConnected && getComputedStyle(c).visibility === "visible"), null, { timeout: 150000, polling: 100 })
      .then(() => true, () => false);
    const took = Date.now() - t0;
    if (!came) {
      const fails = await page.evaluate(() => window.__stages.filter((r) => r.kind === "sharp" && !r.ok).map((r) => r.why).slice(-2));
      return { ok: false, text: `no sharp picture in ${Math.round(took / 1000)} s${fails.length ? ` (failed: ${fails.join("; ")})` : ""}` };
    }
    await frames2();
    const at = await page.evaluate(() => [...document.querySelectorAll("[role=dialog] canvas[data-picture=sharp]")].find((c) => !c.__old && c.isConnected && getComputedStyle(c).visibility === "visible")?.__shownAt ?? null);
    const c = await complete("sharp", name);
    const when = at === null || from === null ? "" : `, on screen ${((at - from) / 1000).toFixed(1)} s ${pinched ? "after zooming in" : "after the soft one, the stage framed on the part"}`;
    return { ok: c.ok, text: `${c.text}${when}` };
  };
  /* one design: tapped, on screen, complete; zoomed in, sharp and complete; `out`, the whole figure again after */
  const oneDesign = async (what, button, { out = false } = {}) => {
    const name = `${what.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}`;
    const shown = await tapFor(button);
    const soft = shown.came ? await complete("soft", name) : { ok: false, text: "" };
    const sharp = shown.came && soft.ok ? await sharpens(name, shown.shownAt) : { ok: false, text: "" };
    if (out) await wholeAgain();
    expect(shown.came && soft.ok && sharp.ok, `${tag} designs: ${what} — ${said(shown)}${soft.text ? `; ${soft.text}` : ""}${sharp.text ? `; ${sharp.text}` : ""}`);
  };
  /* the buttons of a list, in turn: the one pressed last, so every tap is a change */
  const inTurn = async (list, outside = null, upTo = most) => {
    const names = await list.evaluateAll(
      (bs, outside) =>
        bs
          .filter((b) => !outside || !b.closest(outside))
          .map((b) => ({ name: (b.getAttribute("aria-label") || b.textContent || "").trim(), on: b.getAttribute("aria-pressed") === "true", off: b.disabled || b.getAttribute("aria-disabled") === "true" })),
      outside
    );
    const closed = names.filter((n) => n.off && !n.on).map((n) => n.name);
    if (closed.length) console.log(`${tag} designs: not offered with this design — ${closed.join(", ")}`);
    const open = names.filter((n) => !n.off);
    const order = [...open.filter((n) => !n.on).map((n) => n.name), ...open.filter((n) => n.on).map((n) => n.name)];
    return order.slice(0, upTo);
  };
  /* the looks of the list the fabric offers that are not tried yet (`done`), every tap a change: the one on last — or, the only one left, after another put on */
  const looks = async (who, done) => {
    const group = () => sheet.locator("[role=group]").first();
    await bar(w.design).tap();
    await page.waitForTimeout(800);
    const order = (await inTurn(group().locator("button"), null, Infinity)).filter((n) => !done.has(n)).slice(0, most);
    const all = await inTurn(group().locator("button"), null, Infinity);
    await sheet.getByRole("button", { name: w.close, exact: true }).tap();
    await page.waitForTimeout(600);
    for (const look of order) {
      await bar(w.design).tap();
      await page.waitForTimeout(800);
      if ((await group().getByRole("button", { name: look, exact: true }).getAttribute("aria-pressed")) === "true") {
        await tapFor(group().getByRole("button", { name: all.find((n) => n !== look), exact: true }));
        await bar(w.design).tap();
        await page.waitForTimeout(800);
      }
      await oneDesign(`${who} look «${look}»`, group().getByRole("button", { name: look, exact: true }), { out: true });
      done.add(look);
    }
    return order.length;
  };
  /* a category of «تخصيص», its sheet left open: each option in turn, framed as the stage frames it */
  const category = async (word, what, pick, outside = null) => {
    await bar(w.design).tap();
    await page.waitForTimeout(800);
    await sheet.getByRole("button", { name: w.customise }).tap();
    await page.waitForTimeout(600);
    await sheet.getByRole("button", { name: new RegExp(`^${word}`) }).first().tap();
    await page.waitForTimeout(1200);
    const order = await inTurn(sheet.locator(pick), outside);
    for (const option of order) await oneDesign(`her ${what} «${option}»`, sheet.locator(pick).filter({ hasText: new RegExp(`^${option.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`) }).first());
    await sheet.getByRole("button", { name: w.close, exact: true }).tap();
    await page.waitForTimeout(1500);
    return order.length;
  };
  /* the soft picture on screen, kept in the page to compare with */
  const keep = () =>
    page.evaluate(() => {
      const c = [...document.querySelectorAll("[role=dialog] canvas[data-picture=soft]")].filter((c) => !c.__old && c.isConnected && c.width > 0).pop();
      if (!c) return null;
      window.__kept = { w: c.width, h: c.height, data: c.getContext("2d").getImageData(0, 0, c.width, c.height).data };
      return `${c.width}×${c.height}`;
    });
  const sameAsKept = () =>
    page.evaluate(() => {
      const c = [...document.querySelectorAll("[role=dialog] canvas[data-picture=soft]")].filter((c) => !c.__old && c.isConnected && c.width > 0).pop();
      const k = window.__kept;
      if (!c || !k) return { same: false, text: "no picture" };
      if (c.width !== k.w || c.height !== k.h) return { same: false, text: `${c.width}×${c.height}, not ${k.w}×${k.h}` };
      const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
      let off = 0, worst = 0;
      for (let i = 0; i < d.length; i += 4) {
        const m = Math.max(Math.abs(d[i] - k.data[i]), Math.abs(d[i + 1] - k.data[i + 1]), Math.abs(d[i + 2] - k.data[i + 2]), Math.abs(d[i + 3] - k.data[i + 3]));
        if (m > 2) off++;
        worst = Math.max(worst, m);
      }
      return { same: off === 0, text: off ? `${off} px off, by up to ${worst} levels` : `identical${worst ? ` (within ${worst} levels)` : ""}` };
    });
  /* from `link`, each other neckline and back: the picture it had, pixel for pixel */
  const trips = async (link, what, only) => {
    await open(link);
    await bar(w.design).tap();
    await page.waitForTimeout(800);
    await sheet.getByRole("button", { name: w.customise }).tap();
    await page.waitForTimeout(600);
    await sheet.getByRole("button", { name: new RegExp(`^${w.neckline}`) }).first().tap();
    await page.waitForTimeout(1200);
    const card = (name) => sheet.locator(".grid button").filter({ hasText: new RegExp(`^${name}$`) }).first();
    const order = await inTurn(sheet.locator(".grid button"), null, Infinity);
    const [first, rest] = [order[order.length - 1], order.slice(0, -1).slice(0, most)];
    let from = first;
    if (only) {
      /* the user's own trip: square first, the picture kept there */
      const s = await tapFor(card(only[0]));
      if (!s.came) {
        expect(false, `${tag} designs: ${what}, «${only[0]}» first — ${said(s)}`);
        return 1;
      }
      from = only[0];
    }
    const size = await keep();
    let n = 0;
    for (const to of only ? [only[1]] : rest) {
      if (to === from) continue;
      const there = await tapFor(card(to));
      const back = there.came ? await tapFor(card(from)) : null;
      const same = back?.came ? await sameAsKept() : { same: false, text: "" };
      n++;
      expect(there.came && back?.came && same.same, `${tag} designs: ${what}, «${from}» → «${to}» → «${from}» gives the picture it had — ${!there.came ? `«${to}» ${said(there)}` : !back.came ? `back, ${said(back)}` : `${same.text} (${size})`}`);
    }
    await sheet.getByRole("button", { name: w.close, exact: true }).tap();
    await page.waitForTimeout(1200);
    return n;
  };

  const t0 = Date.now();
  let count = 0;
  if (tag === "ar-light") {
    const done = new Set();
    await open(HER_PRINT);
    count += await looks("her", done);
    await open(ABAYA_CLOTH);
    count += await looks("her", done);
  } else if (tag === "ar-dark") {
    await open(HIM);
    count += await looks("his", new Set());
    await open(HER_TARTAN);
    count += await category(w.skirt, "skirt", ".grid button", "[role=group]");
  } else if (tag === "en-light") {
    await open(HER);
    count += await category(w.waist, "waist", ".grid button");
    count += await category(w.neckline, "neckline", ".grid button");
  } else {
    count += await trips(SAILOR, "the sailor look in the yellow floral");
    count += await trips(HER, "the plain dress");
    count += await trips(SAILOR, "the sailor look in the yellow floral, as the user had it", [lang(w) === "ar" ? "مربعة" : "Square", lang(w) === "ar" ? "عالية" : "High"]);
  }
  await tally();
  expect(seen.all > 0 && seen.live === 0 && seen.none === 0, `${tag} designs: through every change (${part}), only finished pictures on screen — ${seen.live} frames with the live drawing, ${seen.none} with no picture, of ${seen.all}`);
  /* the «coming» sign over every tap: on the slow ones, gone with the picture, over none of the figure */
  const slow = signs.filter((s) => s.took > 1200);
  const quick = signs.filter((s) => s.took < 900);
  const missed = slow.filter((s) => s.bare.ms > 100).length;
  const worst = Math.max(0, ...slow.map((s) => s.bare.ms));
  const held = Math.max(0, ...slow.map((s) => s.bare.held));
  const early = quick.filter((s) => s.shows.length > 0).length;
  const shows = signs.flatMap((s) => s.shows.map((c) => ({ ...c, after: c.on - s.tapAt, late: c.off === null ? Infinity : c.off - s.shownAt })));
  const stayed = shows.filter((c) => c.late > 500).length;
  const over = Math.max(0, ...shows.map((c) => c.over));
  const unread = shows.filter((c) => c.over < 0).length;
  const span = (xs) => (xs.length ? `${(Math.min(...xs) / 1000).toFixed(1)}–${(Math.max(...xs) / 1000).toFixed(1)} s` : "-");
  expect(
    signs.length > 0 && missed === 0 && early === 0 && stayed === 0 && over === 0 && unread === 0,
    `${tag} designs: the «coming» sign from 1.2 s after the tap (0.25 s after the design is on the page) until the picture on ${slow.length - missed} of ${slow.length} taps whose picture took longer${missed ? ` (${missed} without it longer: ${slow.filter((s) => s.bare.ms > 100).map((s) => `${Math.round(s.bare.ms)} ms of ${s.bare.n} frames`).join(", ")})` : ""}, frames drawn without it ${Math.round(worst)} ms at most (the drawing holding the page up to ${Math.round(held)} ms in between), on ${early} of ${quick.length} under 0.9 s, ${signs.length - slow.length - quick.length} between; the design on the page ${span(signs.map((s) => s.askedAt - s.tapAt))} after the tap; it came ${span(shows.map((c) => c.after))} after the tap and went ${span(shows.filter((c) => c.late !== Infinity).map((c) => c.late))} after the picture${stayed ? ` — ${stayed} stayed over 0.5 s` : ""}; ${over} of the figure's pixels under it at most${unread ? `, ${unread} times unread` : ""}`
  );
  console.log(`${tag} designs: ${part}, ${count} in ${Math.round((Date.now() - t0) / 1000)} s`);
  await page.close();
}

const lang = (w) => (w.design === "Design" ? "en" : "ar");

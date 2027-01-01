/*
  The speed lab's probe (perflab.mjs), run in the page before the site's own
  scripts. It needs nothing from the app, so it measures any build, the live
  one included. It records:

  - every frame (requestAnimationFrame), so a long gap between two is a frame
    that took that long to draw;
  - the main thread held up: a 20 ms timer, and how late it fires;
  - every change to the figure (the stage's <svg>) and to the rest of the page;
  - every touch and click: when it came, and how long the event had waited;
  - every canvas made (and whether it could be drawn on), every picture
    encoded from one, every blob: address made and freed;
  - script errors, failed loads and console errors.

  `__lab.census()` counts the figure's filters and masks: the buffers WebKit
  draws them into, in device pixels, at the view and scale on screen.
  `__lab.read(since)` hands back everything from `since` on.
*/
(() => {
  if (window.__lab) return;
  const now = () => performance.now();
  const L = (window.__lab = {
    frames: [],
    stalls: [],
    stage: [],
    dom: [],
    inputs: [],
    errors: [],
    pictures: [],
    canvases: { made: 0, failed: 0, blobsFailed: 0 },
    blobs: { made: 0, revoked: 0, bytes: 0, revokedBytes: 0 },
  });

  /* frames */
  const tick = () => {
    L.frames.push(now());
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);

  /* the main thread held up: a timer every 20 ms, late by how long it was kept */
  let due = now() + 20;
  setInterval(() => {
    const t = now();
    if (t - due > 50) L.stalls.push([Math.round(due), Math.round(t - due)]);
    due = t + 20;
  }, 20);

  /* changes: the figure's, and the rest of the page's */
  const isStage = (el) => !!el && !!el.closest && !!el.closest("svg[aria-label=female], svg[aria-label=male]");
  /*
    A picture put in the figure (a fabric's tile, the mannequin's photo):
    how long until it was ready to draw — loaded and decoded. Until then the
    figure is drawn without it: the cloth see-through, the body missing.
  */
  L.imgWaits = [];
  const ready = new Map();
  const watchImage = (href, t) => {
    if (!href) return;
    const key = href.length > 120 ? href.slice(0, 60) + "…" + href.length : href;
    if (ready.has(href)) {
      L.imgWaits.push({ at: t, ms: 0, key, cached: true });
      return;
    }
    ready.set(href, null);
    const img = new Image();
    img.src = href;
    img
      .decode()
      .catch(() => {})
      .then(() => {
        const ms = now() - t;
        ready.set(href, ms);
        L.imgWaits.push({ at: t, ms: +ms.toFixed(1), key, kb: Math.round(href.length / 1024) });
      });
  };
  const start = () => {
    new MutationObserver((records) => {
      const t = now();
      let stage = false;
      let other = false;
      for (const r of records) {
        const el = r.target.nodeType === 1 ? r.target : r.target.parentElement;
        if (isStage(el)) {
          stage = true;
          if (r.type === "attributes" && r.target.tagName === "image" && r.attributeName === "href") watchImage(r.target.getAttribute("href"), t);
          for (const n of r.addedNodes || [])
            if (n.nodeType === 1) {
              if (n.tagName === "image") watchImage(n.getAttribute("href"), t);
              for (const i of n.querySelectorAll ? n.querySelectorAll("image") : []) watchImage(i.getAttribute("href"), t);
            }
        } else other = true;
      }
      if (stage) L.stage.push(t);
      if (other) L.dom.push(t);
    }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true });
  };
  if (document.documentElement) start();
  else document.addEventListener("readystatechange", start, { once: true });

  /* touches and clicks: when each came, and how long it had waited (now − the event's own time) */
  const label = (el) => {
    if (!(el instanceof Element)) return "";
    const b = el.closest("button, a, [role=button]");
    if (b) return (b.getAttribute("aria-label") || b.textContent || "").trim().replace(/\s+/g, " ").slice(0, 30);
    if (isStage(el)) return "figure";
    return el.tagName.toLowerCase();
  };
  for (const type of ["touchstart", "touchend", "touchcancel", "pointerdown", "pointerup", "pointercancel", "click"]) {
    addEventListener(
      type,
      (e) => {
        const t = now();
        L.inputs.push({ type, at: t, delay: +(t - e.timeStamp).toFixed(1), label: label(e.target), trusted: e.isTrusted });
      },
      { capture: true, passive: true }
    );
  }

  /* errors */
  addEventListener(
    "error",
    (e) => {
      const el = e.target;
      const src = el && el !== window ? el.currentSrc || el.src || (el.getAttribute && (el.getAttribute("href") || el.getAttribute("src"))) || el.tagName : "";
      L.errors.push({ at: now(), kind: el && el !== window ? "load" : "script", msg: String(e.message || src || "").slice(0, 200) });
    },
    true
  );
  addEventListener("unhandledrejection", (e) => L.errors.push({ at: now(), kind: "promise", msg: String(e.reason && (e.reason.stack || e.reason)).slice(0, 200) }));
  const consoleError = console.error;
  console.error = (...a) => {
    L.errors.push({ at: now(), kind: "console", msg: a.map((x) => String(x && x.stack ? x.stack : x)).join(" ").slice(0, 200) });
    return consoleError.apply(console, a);
  };

  /* canvases: made, failed, and still held (the browser counts a canvas's pixels until it is collected) */
  const refs = [];
  const getContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (...args) {
    const ctx = getContext.apply(this, args);
    if (!this.__labSeen) {
      this.__labSeen = true;
      L.canvases.made++;
      if (typeof WeakRef === "function") refs.push(new WeakRef(this));
    }
    if (!ctx) L.canvases.failed++;
    return ctx;
  };
  const toBlob = HTMLCanvasElement.prototype.toBlob;
  HTMLCanvasElement.prototype.toBlob = function (cb, ...rest) {
    const t = now();
    const px = this.width * this.height;
    return toBlob.call(
      this,
      (b) => {
        if (!b) L.canvases.blobsFailed++;
        L.pictures.push({ at: t, done: now(), px, bytes: b ? b.size : 0 });
        cb(b);
      },
      ...rest
    );
  };

  /* blob: addresses */
  const sizes = new Map();
  const create = URL.createObjectURL;
  const revoke = URL.revokeObjectURL;
  URL.createObjectURL = function (o) {
    const u = create.call(URL, o);
    const s = (o && o.size) || 0;
    L.blobs.made++;
    L.blobs.bytes += s;
    sizes.set(u, s);
    return u;
  };
  URL.revokeObjectURL = function (u) {
    if (sizes.has(u)) {
      L.blobs.revoked++;
      L.blobs.revokedBytes += sizes.get(u);
      sizes.delete(u);
    }
    return revoke.call(URL, u);
  };

  /* the figure on screen: the tallest stage <svg> */
  const stageSvg = () =>
    [...document.querySelectorAll("svg[aria-label=female], svg[aria-label=male]")].sort((a, b) => b.getBoundingClientRect().height - a.getBoundingClientRect().height)[0] || null;

  /*
    The figure's filters and masks, as WebKit draws them: a mask into a
    buffer the size of each element it is used by (that element's box, cut
    to the mask's region), at the scale on screen; a filter over its element's
    box cut to the filter's region. A filter or mask inside a mask is drawn
    again each time that mask is. Device pixels: `s` is device pixels a unit.
  */
  L.census = () => {
    const svg = stageSvg();
    if (!svg) return null;
    const vb = svg.viewBox.baseVal;
    const rect = svg.getBoundingClientRect();
    const cssW = svg.clientWidth || rect.width;
    const cssH = svg.clientHeight || rect.height;
    const dpr = window.devicePixelRatio || 1;
    const s = (cssW / vb.width) * dpr;
    const k = cssW ? rect.width / cssW : 1;
    const byId = new Map([...svg.querySelectorAll("mask, filter")].map((d) => [d.id, d]));
    const regionOf = (d) => {
      const mask = d.tagName.toLowerCase() === "mask";
      if (d.getAttribute(mask ? "maskUnits" : "filterUnits") !== "userSpaceOnUse") return null;
      const [x, y, w, h] = ["x", "y", "width", "height"].map((a) => Number(d.getAttribute(a)));
      return [x, y, w, h].every(Number.isFinite) ? [x, y, x + w, y + h] : null;
    };
    const boxOf = (el) => {
      try {
        const b = el.getBBox();
        return [b.x, b.y, b.x + b.width, b.y + b.height];
      } catch {
        return null;
      }
    };
    const cut = (a, b) => (a && b ? [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])] : a || b);
    const area = (r) => (r ? Math.max(0, r[2] - r[0]) * Math.max(0, r[3] - r[1]) : 0);
    const maskAbove = (el) => {
      for (let p = el.parentElement; p && p !== svg; p = p.parentElement) if (p.tagName.toLowerCase() === "mask") return p;
      return null;
    };
    /* how many times a def is drawn: once for each user, times the draws of the mask that user lies in */
    const users = new Map();
    for (const el of svg.querySelectorAll("[mask], [filter]"))
      for (const a of ["mask", "filter"]) {
        const m = /url\(#([^)]+)\)/.exec(el.getAttribute(a) || "");
        if (m) users.set(m[1], [...(users.get(m[1]) || []), el]);
      }
    const draws = new Map();
    const drawsOf = (id, depth = 0) => {
      if (draws.has(id)) return draws.get(id);
      if (depth > 6) return 1;
      let n = 0;
      for (const u of users.get(id) || []) {
        const m = maskAbove(u);
        n += m ? drawsOf(m.id, depth + 1) : 1;
      }
      draws.set(id, n);
      return n;
    };
    let masks = 0;
    let filters = 0;
    let px = 0;
    let biggest = 0;
    let biggestId = "";
    const byDef = new Map();
    const view = [vb.x, vb.y, vb.x + vb.width, vb.y + vb.height];
    for (const [id, d] of byId) {
      const mask = d.tagName.toLowerCase() === "mask";
      if (mask) masks++;
      else filters++;
      const region = regionOf(d);
      const name = id.replace(/^.*?-/, "");
      for (const u of users.get(id) || []) {
        const m = maskAbove(u);
        const times = m ? drawsOf(m.id) : 1;
        const a = area(cut(boxOf(u), region)) * s * s;
        if (a > biggest) {
          biggest = a;
          biggestId = name;
        }
        const w = a * times * (mask ? 1 : Math.max(1, d.children.length));
        px += w;
        /* by def: its pixels a redraw, and how far its region reaches past the view (1 = cut to it) */
        const e = byDef.get(name) || { mpx: 0, uses: 0, past: region ? +(area(region) / Math.max(1, area(view))).toFixed(1) : null };
        e.mpx += w / 1e6;
        e.uses += times;
        byDef.set(name, e);
      }
    }
    const top = [...byDef].sort((a, b) => b[1].mpx - a[1].mpx).slice(0, 10).map(([n, e]) => `${n} ${e.mpx.toFixed(1)}×${e.uses}${e.past !== null ? ` (${e.past}× view)` : ""}`);
    return {
      nodes: svg.getElementsByTagName("*").length,
      masks,
      filters,
      patterns: svg.querySelectorAll("pattern").length,
      images: svg.querySelectorAll("image").length,
      dataUriKB: Math.round([...svg.querySelectorAll("image")].reduce((n, i) => n + (i.getAttribute("href") || "").length, 0) / 1024),
      s: +s.toFixed(3),
      k: +k.toFixed(3),
      css: [Math.round(cssW), Math.round(cssH)],
      viewBox: [vb.x, vb.y, vb.width, vb.height].map((v) => Math.round(v)),
      bufferMpx: +(px / 1e6).toFixed(2),
      biggestMpx: +(biggest / 1e6).toFixed(2),
      biggestId,
      top,
    };
  };

  const kept = () => {
    const live = refs.map((r) => r.deref()).filter((c) => c && c.width * c.height > 0);
    return { live: live.length, livePx: live.reduce((n, c) => n + c.width * c.height, 0), biggestPx: live.reduce((n, c) => Math.max(n, c.width * c.height), 0) };
  };
  const since = (list, t, at = (x) => x) => list.filter((x) => at(x) >= t);
  L.read = (t = 0) => ({
    now: now(),
    frames: since(L.frames, t),
    stalls: since(L.stalls, t, (x) => x[0]),
    stage: since(L.stage, t),
    dom: since(L.dom, t),
    inputs: since(L.inputs, t, (x) => x.at),
    errors: since(L.errors, t, (x) => x.at),
    imgWaits: since(L.imgWaits, t, (x) => x.at),
    pictures: since(L.pictures, t, (x) => x.at),
    canvases: { ...L.canvases, ...kept() },
    blobs: { ...L.blobs, live: L.blobs.made - L.blobs.revoked, liveKB: Math.round((L.blobs.bytes - L.blobs.revokedBytes) / 1024) },
    heapMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null,
    nodes: document.getElementsByTagName("*").length,
    imgs: document.images.length,
  });
})();

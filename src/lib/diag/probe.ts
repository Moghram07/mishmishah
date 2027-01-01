/**
 * The diagnostic mode's measuring, in the page — see `flag.ts`. Started once,
 * only with the mode on; it keeps what it sees in memory and hands it to
 * `report.ts` to work out. It sends nothing anywhere and keeps nothing.
 *
 * - every frame drawn, so a long gap between two is a frame that took that long;
 * - the main thread held up: a timer every 20 ms, and how late it fires;
 * - every touch and click, when the phone took it and when the page got to it;
 * - every redraw of the figure: from its change to the frame that showed it;
 * - every canvas made, and every picture made from one;
 * - the phone's figure pictures: each one's size, time and check, and each
 *   drag's time from the touch to the first frame the figure moved in;
 * - pictures put in the figure before they were loaded and decoded;
 * - errors: the page's, failed loads, and the console's.
 */
import {
  awayBetween,
  frameStats,
  stageCensus,
  tapStats,
  type DiagSnapshot,
  type InputEvent,
  type Redraw,
  type StageDef,
} from "./report";
import type { DesignRecord, StageRecord } from "./note";

type Box = [number, number, number, number];
interface Early {
  errors: { at: number; kind: string; msg: string }[];
}

const KEEP_FRAMES = 4000;
const t = () => performance.now();

const frames: number[] = [];
const stalls: [number, number][] = [];
const inputs: InputEvent[] = [];
const redraws: Redraw[] = [];
const pictureMs: number[] = [];
/* the phone's figure pictures (`stagePictures.ts`), and its drags and pinches: touch → first move */
const stageRecs: StageRecord[] = [];
const moves: { touch: number; seen: number }[] = [];
/* each design asked for on the phone's stage, one record each, the latest word on it (round 4) */
const designs: DesignRecord[] = [];
const errors: DiagSnapshot["errors"] = [];
const events: DiagSnapshot["events"] = [];
const counts = { canvases: 0, canvasFailed: 0, pictureFailed: 0, blobs: 0, blobsRevoked: 0, blobBytes: 0, revokedBytes: 0, imgFailed: 0 };
const images = { waited: 0, worst: 0, worstWhat: "" };
const canvases: WeakRef<HTMLCanvasElement>[] = [];
let stageWorst: DiagSnapshot["stageWorst"] = null;
let started = false;

/* the page hidden — another app, another tab: frames and timers stop, and that pause is the phone's, not the page's */
const away: [number, number][] = [];
let hiddenAt: number | null = null;
const wasAway = (from: number, to: number) => (hiddenAt !== null && hiddenAt < to) || awayBetween(away, from, to);

const note = (what: string, at = t()) => {
  events.push({ at, what });
  if (events.length > 60) events.shift();
};

/** The figure on screen: the tallest stage drawing. */
export function stageSvg(): SVGSVGElement | null {
  const all = [...document.querySelectorAll<SVGSVGElement>("svg[aria-label=female], svg[aria-label=male]")];
  return all.sort((a, b) => b.getBoundingClientRect().height - a.getBoundingClientRect().height)[0] ?? null;
}

/* the figure's zoom: its drawing's width now against the widest it has been shown at this size */
let wholeWidth = 0;
let wholeAt = 0;
function zoomOf(svg: SVGSVGElement): number {
  const w = svg.viewBox.baseVal?.width || 0;
  const css = Math.round(svg.clientWidth);
  if (css !== wholeAt) {
    wholeAt = css;
    wholeWidth = w;
  }
  wholeWidth = Math.max(wholeWidth, w);
  return w > 0 ? wholeWidth / w : 1;
}

const url = /url\(#([^)]+)\)/;
const nums = (v: string | null) =>
  (v ?? "")
    .split(/[\s,]+/)
    .filter(Boolean)
    .map(Number)
    .filter(Number.isFinite);

/** The figure's filters and masks as Safari draws them — see `stageCensus`. */
export function readStage(): DiagSnapshot["stage"] {
  const svg = stageSvg();
  const vb = svg?.viewBox.baseVal;
  if (!svg || !vb || !vb.width) return null;
  const scale = ((svg.clientWidth || svg.getBoundingClientRect().width) / vb.width) * (window.devicePixelRatio || 1);
  const byId = new Map([...svg.querySelectorAll("mask, filter")].map((d) => [d.id, d]));
  const users = new Map<string, Element[]>();
  for (const el of svg.querySelectorAll("[mask], [filter]"))
    for (const a of ["mask", "filter"]) {
      const id = url.exec(el.getAttribute(a) ?? "")?.[1];
      if (id) users.set(id, [...(users.get(id) ?? []), el]);
    }
  const maskAbove = (el: Element) => {
    for (let p: Element | null = el.parentElement; p && p !== svg; p = p.parentElement) if (p.tagName.toLowerCase() === "mask") return p;
    return null;
  };
  const draws = new Map<string, number>();
  const drawsOf = (id: string, depth = 0): number => {
    const known = draws.get(id);
    if (known !== undefined) return known;
    if (depth > 6) return 1;
    let n = 0;
    for (const u of users.get(id) ?? []) {
      const m = maskAbove(u);
      n += m ? drawsOf(m.id, depth + 1) : 1;
    }
    draws.set(id, n);
    return n;
  };
  const boxOf = (el: Element): Box | null => {
    try {
      const b = (el as SVGGraphicsElement).getBBox();
      return [b.x, b.y, b.x + b.width, b.y + b.height];
    } catch {
      return null;
    }
  };
  const defs: StageDef[] = [...byId].map(([id, d]) => {
    const mask = d.tagName.toLowerCase() === "mask";
    const [x, y, w, h] = ["x", "y", "width", "height"].map((a) => nums(d.getAttribute(a))[0]);
    const user = d.getAttribute(mask ? "maskUnits" : "filterUnits") === "userSpaceOnUse";
    return {
      kind: mask ? "mask" : "filter",
      name: id.replace(/^.*?-/, ""),
      region: user && [x, y, w, h].every((v) => v !== undefined) ? [x, y, x + w, y + h] : null,
      steps: d.children.length,
      users: (users.get(id) ?? []).map((u) => {
        const m = maskAbove(u);
        return { box: boxOf(u), draws: m ? drawsOf(m.id) : 1 };
      }),
    };
  });
  const c = { ...stageCensus(defs, scale), zoom: +zoomOf(svg).toFixed(2) };
  if (!stageWorst || c.bufferMpx > stageWorst.bufferMpx) stageWorst = c;
  return c;
}

function label(el: EventTarget | null): { control: boolean; label: string } {
  if (!(el instanceof Element)) return { control: false, label: "" };
  const b = el.closest("button, a, input, select, textarea, [role=button], [role=menuitem], [role=tab]");
  if (b) return { control: true, label: (b.getAttribute("aria-label") || b.textContent || b.tagName).trim().replace(/\s+/g, " ").slice(0, 24) };
  return { control: false, label: stageSvg()?.contains(el) ? "figure" : el.tagName.toLowerCase() };
}

/* a picture put in the figure: how long until it was ready to draw */
const ready = new Set<string>();
function watchImage(href: string | null, at: number) {
  if (!href || ready.has(href)) return;
  ready.add(href);
  const img = new Image();
  img.src = href;
  img
    .decode()
    .then(
      () => {
        const ms = t() - at;
        if (ms < 34) return;
        images.waited++;
        if (ms > images.worst) {
          images.worst = Math.round(ms);
          images.worstWhat = href.startsWith("data:") ? "a drawn fabric" : href.split("/").pop()!.split("?")[0].slice(0, 40);
        }
        if (ms > 200) note(`a picture in the figure was ready only after ${Math.round(ms)} ms`, at);
      },
      () => {
        counts.imgFailed++;
        note(`a picture in the figure failed to load (${href.slice(0, 40)})`, at);
      }
    );
}

/* the figure's redraws: from its change to the second frame after it, the one that shows it */
let redrawFrom: number | null = null;
let lastStageChange = 0;
let lastTouch: number | null = null;
function trackRedraw(at: number) {
  if (redrawFrom === null) redrawFrom = at;
  lastStageChange = at;
}
function frameTick(now: number) {
  if (redrawFrom === null || now - lastStageChange < 1) return;
  const after = frames.filter((f) => f > lastStageChange);
  if (after.length < 2) return;
  if (wasAway(redrawFrom, after[1])) {
    redrawFrom = null;
    return;
  }
  const svg = stageSvg();
  const ms = Math.round(after[1] - redrawFrom);
  const tapMs = lastTouch !== null && lastTouch <= redrawFrom && redrawFrom - lastTouch < 2000 ? Math.round(after[1] - lastTouch) : null;
  const zoom = svg ? +zoomOf(svg).toFixed(2) : 1;
  redraws.push({ at: redrawFrom, ms, tapMs, zoom });
  if (redraws.length > 200) redraws.shift();
  if (ms >= 1500) note(`the figure took ${(ms / 1000).toFixed(1)} s to draw at zoom ${zoom.toFixed(1)}×`, redrawFrom);
  redrawFrom = null;
}

/** Start measuring. Once; nothing happens with the mode off, as nothing calls this. */
export function startProbe(): void {
  if (started || typeof window === "undefined") return;
  started = true;
  const early = (window as unknown as { __diagEarly?: Early }).__diagEarly;
  if (early) errors.push(...early.errors);

  const tick = () => {
    const now = t();
    const prev = frames[frames.length - 1];
    frames.push(now);
    if (frames.length > KEEP_FRAMES) frames.splice(0, frames.length - KEEP_FRAMES);
    if (prev !== undefined && now - prev >= 1000 && !wasAway(prev, now)) note(`a frame took ${Math.round(now - prev)} ms`, now);
    frameTick(now);
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);

  document.addEventListener("visibilitychange", () => {
    const now = t();
    if (document.visibilityState === "hidden") hiddenAt ??= now;
    else if (hiddenAt !== null) {
      away.push([hiddenAt, now]);
      if (away.length > 200) away.shift();
      hiddenAt = null;
    }
  });

  let due = t() + 20;
  setInterval(() => {
    const now = t();
    if (now - due > 50 && !wasAway(due - 20, now)) {
      stalls.push([Math.round(due), Math.round(now - due)]);
      if (stalls.length > 2000) stalls.shift();
    }
    due = now + 20;
  }, 20);

  /* the figure's drawing as it shows: the phone's is kept hidden, its pictures shown instead (`stagePictures.ts`) */
  const isStage = (n: Node | null) => {
    const el = n instanceof Element ? n : n?.parentElement;
    const svg = el?.closest("svg[aria-label=female], svg[aria-label=male]");
    return !!svg && getComputedStyle(svg).visibility !== "hidden";
  };
  new MutationObserver((records) => {
    const at = t();
    let stage = false;
    for (const r of records) {
      if (!isStage(r.target)) continue;
      stage = true;
      if (r.type === "attributes" && (r.target as Element).tagName === "image" && r.attributeName === "href") watchImage((r.target as Element).getAttribute("href"), at);
      for (const n of r.addedNodes)
        if (n instanceof Element) {
          if (n.tagName === "image") watchImage(n.getAttribute("href"), at);
          n.querySelectorAll("image").forEach((i) => watchImage(i.getAttribute("href"), at));
        }
    }
    if (stage) trackRedraw(at);
  }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ["d", "href", "viewBox", "fill", "transform", "mask", "filter", "opacity"] });

  const onInput = (e: Event) => {
    const at = t();
    const touch = (e as TouchEvent).changedTouches?.[0];
    const mouse = e as MouseEvent;
    const where = label(e.target);
    const ev: InputEvent = {
      type: e.type as InputEvent["type"],
      stamp: e.timeStamp,
      at,
      x: touch ? touch.clientX : mouse.clientX ?? 0,
      y: touch ? touch.clientY : mouse.clientY ?? 0,
      touches: (e as TouchEvent).touches?.length,
      ...where,
    };
    inputs.push(ev);
    if (inputs.length > 3000) inputs.shift();
    if (e.type === "touchstart") lastTouch = e.timeStamp;
    const wait = at - e.timeStamp;
    if (wait >= 300 && e.type !== "click") note(`a touch waited ${Math.round(wait)} ms before the page saw it`, at);
  };
  for (const type of ["touchstart", "touchend", "touchcancel", "click"]) addEventListener(type, onInput, { capture: true, passive: true });

  addEventListener(
    "error",
    (e) => {
      const el = e.target as (Element & { currentSrc?: string; src?: string }) | Window | null;
      const isEl = !!el && el !== window && el instanceof Element;
      const msg = isEl ? (el as { currentSrc?: string }).currentSrc || (el as { src?: string }).src || (el as Element).getAttribute("href") || (el as Element).tagName : (e as ErrorEvent).message;
      errors.push({ at: t(), kind: isEl ? "load" : "script", msg: String(msg).slice(0, 200) });
    },
    true
  );
  addEventListener("unhandledrejection", (e) => {
    const r = (e as PromiseRejectionEvent).reason;
    errors.push({ at: t(), kind: "promise", msg: String(r?.message ?? r).slice(0, 200) });
  });
  const consoleError = console.error;
  console.error = (...a: unknown[]) => {
    errors.push({ at: t(), kind: "console", msg: a.map((x) => String((x as Error)?.message ?? x)).join(" ").slice(0, 200) });
    return consoleError.apply(console, a);
  };

  /* canvases: made, could not be drawn on, and the pictures made from them */
  const getContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args: Parameters<typeof getContext>) {
    const ctx = (getContext as (...a: unknown[]) => RenderingContext | null).apply(this, args);
    const seen = this as HTMLCanvasElement & { __diag?: true };
    if (!seen.__diag) {
      seen.__diag = true;
      counts.canvases++;
      canvases.push(new WeakRef(this));
      if (canvases.length > 300) canvases.shift();
    }
    if (!ctx) {
      counts.canvasFailed++;
      note(`a ${this.width}×${this.height} canvas could not be drawn on`);
    }
    return ctx;
  } as typeof getContext;
  const toBlob = HTMLCanvasElement.prototype.toBlob;
  HTMLCanvasElement.prototype.toBlob = function (this: HTMLCanvasElement, cb: BlobCallback, ...rest: unknown[]) {
    const w = this.width;
    const h = this.height;
    return toBlob.call(
      this,
      (b) => {
        if (!b) {
          counts.pictureFailed++;
          note(`a ${w}×${h} picture could not be made`);
        }
        cb(b);
      },
      ...(rest as [string?, number?])
    );
  };
  const create = URL.createObjectURL;
  const revoke = URL.revokeObjectURL;
  const sizes = new Map<string, number>();
  URL.createObjectURL = (o: Blob | MediaSource) => {
    const u = create.call(URL, o);
    const size = (o as Blob).size ?? 0;
    counts.blobs++;
    counts.blobBytes += size;
    sizes.set(u, size);
    return u;
  };
  URL.revokeObjectURL = (u: string) => {
    if (sizes.has(u)) {
      counts.blobsRevoked++;
      counts.revokedBytes += sizes.get(u)!;
      sizes.delete(u);
    }
    revoke.call(URL, u);
  };
  (window as unknown as { __diagPicture?: (ms: number) => void }).__diagPicture = (ms) => {
    pictureMs.push(Math.round(ms));
    if (pictureMs.length > 500) pictureMs.shift();
  };
  (window as unknown as { __diagStage?: (r: StageRecord) => void }).__diagStage = (r) => {
    stageRecs.push({ ...r, ms: Math.round(r.ms), draw: r.draw === undefined ? undefined : Math.round(r.draw) });
    if (stageRecs.length > 300) stageRecs.shift();
    if (!r.ok) note(`the ${r.kind} picture failed its check${r.attempt ? ` (try ${r.attempt})` : ""}: ${r.why ?? "?"}`);
    if (r.kind === "sharp" && r.ok && r.pieces && r.pieces.longest >= 1000) note(`a piece of the sharp picture held the page ${r.pieces.longest} ms`);
  };
  (window as unknown as { __diagDesign?: (r: DesignRecord) => void }).__diagDesign = (r) => {
    const i = designs.findIndex((d) => d.n === r.n && d.at === r.at);
    if (i >= 0) designs[i] = { ...r };
    else {
      designs.push({ ...r });
      if (designs.length > 60) designs.shift();
    }
    if (r.state === "shown" && r.tries > 1) note(`design #${r.n} shown on try ${r.tries}${r.why ? ` (${r.why})` : ""}`);
    if (r.state === "trying" && r.tries > 0 && r.tries % 4 === 0) note(`design #${r.n} still not shown after ${r.tries} tries: ${r.why ?? "?"}`);
  };
  (window as unknown as { __diagMove?: (r: { touch: number; seen: number }) => void }).__diagMove = (r) => {
    moves.push(r);
    if (moves.length > 300) moves.shift();
    if (r.touch >= 300) note(`a drag moved the figure only ${r.touch} ms after the touch`);
  };
  note("diagnostic mode on");
}

/** Everything measured so far, worked out. */
export function snapshot(build: string): DiagSnapshot {
  const live = canvases.map((r) => r.deref()).filter((c): c is HTMLCanvasElement => !!c && c.width * c.height > 0);
  const biggest = live.reduce<HTMLCanvasElement | null>((b, c) => (!b || c.width * c.height > b.width * b.height ? c : b), null);
  const taps = tapStats(inputs);
  const memory = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return {
    build,
    when: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`,
    device: `${deviceName()} · ${screen.width}×${screen.height} @${window.devicePixelRatio || 1}x · ${innerWidth}×${innerHeight}`,
    path: location.pathname,
    lang: document.documentElement.lang || "",
    theme: document.documentElement.classList.contains("dark") ? "dark" : "light",
    uptime: t(),
    frames: frameStats(frames, away),
    stalls: { count: stalls.length, total: stalls.reduce((n, [, ms]) => n + ms, 0), worst: stalls.reduce((n, [, ms]) => Math.max(n, ms), 0) },
    taps,
    redraws: [...redraws],
    pictures: { count: pictureMs.length, ms: [...pictureMs], failed: counts.pictureFailed },
    figure: { records: [...stageRecs], moves: [...moves] },
    designs: designs.map((d) => ({ ...d })),
    soft: softOnScreen(),
    nowAt: t(),
    nowEpoch: Date.now(),
    canvases: {
      made: counts.canvases,
      failed: counts.canvasFailed,
      live: live.length,
      liveMpx: +(live.reduce((n, c) => n + c.width * c.height, 0) / 1e6).toFixed(1),
      biggest: biggest ? `${biggest.width}×${biggest.height}` : "",
    },
    blobs: { made: counts.blobs, revoked: counts.blobsRevoked, liveKB: Math.round((counts.blobBytes - counts.revokedBytes) / 1024) },
    images: { ...images, failed: counts.imgFailed },
    stage: readStage(),
    stageWorst,
    heapMB: memory ? Math.round(memory.usedJSHeapSize / 1048576) : null,
    errors: [...errors],
    events: [...events],
  };
}

/** The soft picture of the phone's figure on screen: its pixels, and the CSS pixels it lies over. */
function softOnScreen(): DiagSnapshot["soft"] {
  const c = [...document.querySelectorAll<HTMLCanvasElement>("canvas[data-picture=soft]")].pop();
  if (!c || !c.width) return null;
  return { width: c.width, height: c.height, cssWidth: parseFloat(c.style.width) || c.clientWidth, cssHeight: parseFloat(c.style.height) || c.clientHeight };
}

/** The phone and browser, briefly: from the browser's own description of itself. */
function deviceName(): string {
  const ua = navigator.userAgent;
  const ios = /OS (\d+)_(\d+)/.exec(ua);
  if (/iPhone|iPad/.test(ua) && ios) return `${/iPad/.test(ua) ? "iPad" : "iPhone"} iOS ${ios[1]}.${ios[2]}${/CriOS/.test(ua) ? " Chrome" : /FxiOS/.test(ua) ? " Firefox" : " Safari"}`;
  const android = /Android (\d+)/.exec(ua);
  if (android) return `Android ${android[1]}`;
  return ua.slice(0, 60);
}

/** The badge's few numbers, cheap enough to read every second: the last redraw, slow frames in the last 10 s, taps late or unanswered, errors. */
export function badge(): { redraw: number | null; slow: number; taps: number; errors: number } {
  const now = t();
  /* on the phone, the last soft picture's time from the change to on screen; elsewhere the last redraw */
  const shown = [...stageRecs].reverse().find((r) => r.shown !== undefined)?.shown;
  let slow = 0;
  for (let i = frames.length - 1; i > 0 && frames[i] > now - 10_000; i--) if (frames[i] - frames[i - 1] >= 100 && !wasAway(frames[i - 1], frames[i])) slow++;
  const tp = tapStats(inputs);
  return { redraw: shown ?? (redraws.length ? redraws[redraws.length - 1].ms : null), slow, taps: tp.late + tp.dropped, errors: errors.length };
}

/** Forget what was measured so far, and start counting again. */
export function resetProbe(): void {
  frames.length = 0;
  stalls.length = 0;
  inputs.length = 0;
  redraws.length = 0;
  pictureMs.length = 0;
  stageRecs.length = 0;
  moves.length = 0;
  designs.length = 0;
  errors.length = 0;
  events.length = 0;
  Object.assign(images, { waited: 0, worst: 0, worstWhat: "" });
  /* the blob pictures stay counted: they are still held, and "held" is what the report says */
  for (const k of ["canvases", "canvasFailed", "pictureFailed", "imgFailed"] as const) counts[k] = 0;
  stageWorst = null;
  note("counting again");
}

/** Mark a moment from the panel — "it looks wrong now" — with the figure as it is. */
export function markMoment(): void {
  const c = readStage();
  note(`MARKED${c ? ` — zoom ${c.zoom.toFixed(1)}×, ${c.bufferMpx} Mpx a redraw, biggest ${c.biggestMpx} Mpx` : ""}`);
}

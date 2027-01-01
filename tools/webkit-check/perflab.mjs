/*
  The speed lab: the site on an iPhone XR's screen (414 × 715 in Safari,
  2× pixels), with the CPU slowed, through the pages and the visualizer,
  measured by perfprobe.js in the page and by Windows outside it.

  WebKit (Safari's engine) runs with GPU compositing on, as iOS always is;
  every process but the one that draws is slowed by throttle.ps1. That one
  is reported as work done (CPU time) and when it went quiet: the pixels.
  Edge (Chromium) is slowed by its own DevTools throttling.

  Per step: how long the touch waited, when the page first answered, when
  the figure was drawn, the longest frame, the main thread's stalls, the
  pictures made, errors; and the processes' memory, the canvases and blob:
  addresses still held, the figure's filters and masks (perfprobe's census).

  usage: node perflab.mjs <base> <outFile.json> [webkit|edge] [factor=4] [plan=session|long|load|zoom|taps]
  env:   LANG=ar|en  THEME=light|dark  SHOTS=<dir>  GPU_MB=<n> (Edge: GPU memory cap)
*/
import { webkit, chromium } from "playwright";
import { execSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

const [base, outFile, engine = "webkit", factorArg = "4", plan = "session"] = process.argv.slice(2);
const factor = Number(factorArg);
const here = dirname(fileURLToPath(import.meta.url));
const lang = process.env.LANG === "en" ? "en" : "ar";
const theme = process.env.THEME === "dark" ? "dark" : "light";
const shots = process.env.SHOTS || "";
if (shots) mkdirSync(shots, { recursive: true });

/* An iPhone XR in Safari: 414 × 896 points, 2× pixels; Safari's bars leave 414 × 715 of page */
const XR = {
  viewport: { width: 414, height: 715 },
  screen: { width: 414, height: 896 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1",
};
const W = {
  ar: { seeIt: "شوفه على تصميم", fabric: "القماش", design: "التصميم", share: "مشاركة", close: "إغلاق", customise: "تخصيص", neckline: "فتحة الرقبة", sleeve: "الكم", skirt: "التنورة", undo: "تراجع", evening: "فستان سهرة", sailor: "فستان بحّار", shirt: "فستان قميص", modest: "ماكسي محتشم", abaya: "عباية", comfy: "فستان مريح", back: "رجوع", menu: "القائمة", viz: "المعاينة" },
  en: { seeIt: "See it on a design", fabric: "Fabric", design: "Design", share: "Share", close: "Close", customise: "Customise", neckline: "Neckline", sleeve: "Sleeve", skirt: "Skirt", undo: "Undo", evening: "Evening dress", sailor: "Sailor dress", shirt: "Shirt dress", modest: "Modest maxi", abaya: "Abaya", comfy: "Comfy dress", back: "Back", menu: "Menu", viz: "Visualizer" },
}[lang];

/* ------------------------------------------------------------ the browser */
const profileTag = `perflab-${process.pid}`;
const userDir = join(tmpdir(), profileTag);
let browser;
let context;
if (engine === "edge") {
  const args = process.env.GPU_MB ? [`--force-gpu-mem-available-mb=${process.env.GPU_MB}`] : [];
  context = await chromium.launchPersistentContext(userDir, { channel: "msedge", headless: true, args, ...XR });
} else {
  browser = await webkit.launch({ ignoreDefaultArgs: ["--disable-accelerated-compositing"] });
  context = await browser.newContext(XR);
}
await context.addInitScript(
  ({ lang, theme }) => {
    localStorage.setItem("mishmishah:locale", lang);
    localStorage.setItem("mishmishah:theme", theme);
    localStorage.setItem("mishmishah:beta-banner", "closed");
    localStorage.setItem("mishmishah:skin-tones-seen", "1");
  },
  { lang, theme }
);
await context.addInitScript({ path: join(here, "perfprobe.js") });
const page = context.pages()[0] ?? (await context.newPage());
page.setDefaultTimeout(60000);
const t00 = Date.now();
const fatal = [];
page.on("crash", () => fatal.push(`page crashed at ${Math.round((Date.now() - t00) / 1000)} s`));
page.on("pageerror", (e) => fatal.push(`pageerror ${String(e).slice(0, 160)}`));

/* --------------------------------------------------- the processes, sampled */
const procFilter =
  engine === "edge"
    ? `Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" | Where-Object { $_.CommandLine -like '*${profileTag}*' }`
    : `Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -like '*ms-playwright*webkit*' }`;
const procs = () =>
  execSync(`powershell.exe -NoProfile -Command "${procFilter.replace(/"/g, '\\"')} | ForEach-Object { $_.ProcessId.ToString() + ' ' + $_.Name + ' ' + ($(if ($_.CommandLine -match '--type=([a-z-]+)') { $matches[1] } else { 'main' })) }"`)
    .toString()
    .trim()
    .split(/\r?\n/)
    .map((l) => l.trim().split(/\s+/))
    .filter((p) => p.length >= 3)
    .map(([pid, name, type]) => ({ pid: Number(pid), name: name.replace(/\.exe$/i, ""), type }));
const kindOf = (p) =>
  engine === "edge" ? (p.type === "gpu-process" ? "gpu" : p.type === "renderer" ? "web" : p.type === "main" ? "ui" : "other") : /GPU/.test(p.name) ? "gpu" : /WebProcess/.test(p.name) ? "web" : /Network/.test(p.name) ? "other" : "ui";
let sampled = procs();
const kinds = new Map(sampled.map((p) => [p.pid, kindOf(p)]));
/*
  Every 100 ms: each process's CPU time and private memory. WebKit's by name
  (only Playwright's WebKit has these), so a web process started later is
  seen too; Edge's by the pids its profile started with.
*/
const samples = [];
const listCmd =
  engine === "edge"
    ? `$ps = @(${sampled.map((p) => p.pid).join(",")} | ForEach-Object { Get-Process -Id $_ -ErrorAction SilentlyContinue })`
    : `$ps = @(Get-Process -Name WebKitWebProcess,WebKitGPUProcess,WebKitNetworkProcess,Playwright -ErrorAction SilentlyContinue)`;
const sampler = spawn(
  "powershell.exe",
  [
    "-NoProfile",
    "-Command",
    `while ($true) { $t = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds(); ${listCmd}; $o = @(); foreach ($p in $ps) { $o += ($p.Name + ':' + $p.Id + ':' + [int64]$p.TotalProcessorTime.TotalMilliseconds + ':' + [int]($p.PrivateMemorySize64 / 1MB)) }; [Console]::Out.WriteLine($t.ToString() + ' ' + ($o -join ' ')); Start-Sleep -Milliseconds 100 }`,
  ],
  { stdio: ["ignore", "pipe", "ignore"] }
);
let buf = "";
sampler.stdout.on("data", (b) => {
  buf += b.toString();
  const lines = buf.split(/\r?\n/);
  buf = lines.pop();
  for (const l of lines) {
    const [t, ...rest] = l.trim().split(" ");
    const row = { t: Number(t), p: {} };
    for (const r of rest) {
      const [name, pid, cpu, mb] = r.split(":");
      const id = Number(pid);
      if (!Number.isFinite(id)) continue;
      if (!kinds.has(id)) kinds.set(id, kindOf({ name, type: "main" }));
      row.p[id] = [Number(cpu), Number(mb)];
    }
    if (Number.isFinite(row.t)) samples.push(row);
  }
});
const kindAt = (row, kind) => Object.keys(row.p).map(Number).filter((id) => kinds.get(id) === kind);
/* memory now, MB, by kind */
const memNow = () => {
  const row = samples.at(-1);
  if (!row) return {};
  const out = {};
  for (const [id, [, mb]] of Object.entries(row.p)) {
    const k = kinds.get(Number(id));
    out[k] = (out[k] ?? 0) + mb;
  }
  return out;
};
/* CPU time (ms) of the kind's processes in a row */
const cpuOf = (row, kind) => kindAt(row, kind).reduce((n, id) => n + row.p[id][0], 0);
/* the drawing process's CPU time (ms) since `from` (wall ms), and when it last worked */
const gpuSince = (from) => {
  const rows = samples.filter((r) => r.t >= from - 100);
  if (rows.length < 2 || !kindAt(rows.at(-1), "gpu").length) return null;
  let done = 0;
  for (let i = 1; i < rows.length; i++) if ((cpuOf(rows[i], "gpu") - cpuOf(rows[i - 1], "gpu")) / Math.max(1, rows[i].t - rows[i - 1].t) > 0.15) done = rows[i].t - from;
  return { cpuMs: cpuOf(rows.at(-1), "gpu") - cpuOf(rows[0], "gpu"), webMs: cpuOf(rows.at(-1), "web") - cpuOf(rows[0], "web"), doneMs: Math.max(0, Math.round(done)) };
};
const gpuQuiet = () => {
  const now = Date.now();
  const rows = samples.filter((r) => r.t >= now - 700);
  if (rows.length < 4) return false;
  if (!kindAt(rows.at(-1), "gpu").length) return true;
  return (cpuOf(rows.at(-1), "gpu") - cpuOf(rows[0], "gpu")) / Math.max(1, rows.at(-1).t - rows[0].t) < 0.1;
};

/* --------------------------------------------------------- a slower CPU */
let throttler = null;
let stopFile = null;
let throttled = [];
const unthrottle = async () => {
  if (!throttler) return;
  writeFileSync(stopFile, "stop");
  if (throttler.exitCode === null) await new Promise((r) => throttler.once("exit", r));
  rmSync(stopFile, { force: true });
  throttler = null;
};
const throttleWebKit = async (off) => {
  await unthrottle();
  stopFile = join(tmpdir(), `perflab-stop-${process.pid}`);
  rmSync(stopFile, { force: true });
  const ids = procs().filter((p) => kindOf(p) !== "gpu").map((p) => p.pid);
  throttled = ids;
  throttler = spawn("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", join(here, "throttle.ps1"), "-Pids", ids.join(","), "-On", "2", "-Off", String(off), "-Stop", stopFile], { stdio: "ignore" });
  await new Promise((r) => setTimeout(r, 2500));
};
/* a fixed piece of work, defined once and warmed: how much slower the CPU is */
await page.goto(base + "/favicon.png");
sampled = procs();
await page.evaluate(() => {
  window.__work = () => {
    const t = performance.now();
    let x = 0;
    for (let i = 0; i < 2.4e7; i++) x += Math.sqrt(i) % 7;
    return performance.now() - t + (x < 0 ? 1 : 0);
  };
  for (let i = 0; i < 3; i++) window.__work();
});
const work = async () => {
  const v = [];
  for (let i = 0; i < 5; i++) v.push(await page.evaluate(() => window.__work()));
  return v.sort((a, b) => a - b)[2];
};
/* a phone's memory: the drawing process (MEMCAP_GPU) and the page's (MEMCAP_WEB) capped, MB — see memcap.ps1 */
const capStop = join(tmpdir(), `perflab-cap-${process.pid}`);
rmSync(capStop, { force: true });
const capped = [];
for (const [env, kind] of [["MEMCAP_GPU", "gpu"], ["MEMCAP_WEB", "web"]]) {
  if (!process.env[env] || engine !== "webkit") continue;
  const ids = procs().filter((p) => kindOf(p) === kind).map((p) => p.pid);
  const c = spawn("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", join(here, "memcap.ps1"), "-Pids", ids.join(","), "-MB", process.env[env], "-Stop", capStop], { stdio: ["ignore", "pipe", "ignore"] });
  c.stdout.on("data", (b) => console.log(`  memcap ${kind}: ${b.toString().trim()}`));
  capped.push(c);
}
if (capped.length) await new Promise((r) => setTimeout(r, 2500));
if (engine === "webkit") await throttleWebKit(0);
const plain = await work();
if (factor > 1) {
  if (engine === "webkit") await throttleWebKit(factor === 4 ? 7.8 : 2 * (factor - 1));
  else await (await context.newCDPSession(page)).send("Emulation.setCPUThrottlingRate", { rate: factor });
}
const slowed = await work();
console.log(`${engine} ${lang}-${theme} plan ${plan}: CPU ${(slowed / plain).toFixed(2)}x slower (${Math.round(plain)} → ${Math.round(slowed)} ms)`);

/* ------------------------------------------------------------ measuring */
const labNow = () => page.evaluate(() => performance.now());
const read = (since) => page.evaluate((t) => window.__lab?.read(t) ?? null, since);
/* nothing changing and every frame short for 1.2 s, and the drawing process quiet — or `cap` ms */
async function settle(cap = 90000) {
  const end = Date.now() + cap;
  await page.waitForTimeout(300);
  while (Date.now() < end) {
    const r = await read((await labNow()) - 1500).catch(() => null);
    if (r) {
      const t = r.now;
      const changed = [...r.stage, ...r.dom].some((x) => x > t - 1200);
      const f = r.frames.filter((x) => x > t - 1200);
      let gap = 0;
      for (let i = 1; i < f.length; i++) gap = Math.max(gap, f[i] - f[i - 1]);
      if (!changed && f.length >= 4 && gap < 150 && gpuQuiet()) return true;
    }
    await page.waitForTimeout(250);
  }
  return false;
}

const steps = [];
let census = [];
const firstAfter = (list, t) => list.find((x) => x > t);
/* one step: done, settled, and read back */
async function act(what, fn, { cap = 90000, censusToo = false, nav = false } = {}) {
  const wall = Date.now();
  let t0;
  try {
    t0 = nav ? 0 : await labNow();
    await fn();
  } catch (e) {
    steps.push({ what, ok: false, error: String(e).split("\n")[0].slice(0, 160) });
    console.log(`  ${what}: FAILED ${String(e).split("\n")[0].slice(0, 120)}`);
    await settle(20000).catch(() => {});
    return null;
  }
  /* cap 0: on at once — the next step lands while this one is still being drawn */
  const settled = cap > 0 ? await settle(cap) : false;
  const r = await read(t0);
  const touch = r.inputs.find((i) => i.trusted && (i.type === "touchstart" || i.type === "pointerdown"));
  /* a page loaded: its own clock starts at the navigation */
  const tapAt = touch ? touch.at - touch.delay : t0;
  const click = r.inputs.find((i) => i.type === "click" && i.at >= tapAt);
  const change = Math.min(firstAfter(r.dom, tapAt) ?? Infinity, firstAfter(r.stage, tapAt) ?? Infinity);
  const answered = Number.isFinite(change) ? firstAfter(r.frames, change) : undefined;
  const lastStage = r.stage.filter((x) => x >= tapAt).at(-1);
  const afterStage = lastStage !== undefined ? r.frames.filter((x) => x > lastStage) : [];
  let longest = 0;
  for (let i = 1; i < r.frames.length; i++) longest = Math.max(longest, r.frames[i] - r.frames[i - 1]);
  const slow = r.frames.filter((x, i) => i > 0 && x - r.frames[i - 1] > 100).length;
  const gpu = gpuSince(wall);
  const s = {
    what,
    ok: true,
    settled,
    s: Math.round((Date.now() - t00) / 1000),
    waitMs: touch ? Math.round(touch.delay) : null,
    clickMs: click ? Math.round(click.at - tapAt) : null,
    answerMs: answered !== undefined ? Math.round(answered - tapAt) : null,
    drawnMs: afterStage.length >= 2 ? Math.round(afterStage[1] - tapAt) : afterStage.length ? Math.round(afterStage[0] - tapAt) : null,
    gpuMs: gpu ? gpu.cpuMs : null,
    gpuDoneMs: gpu ? gpu.doneMs : null,
    longestMs: Math.round(longest),
    slowFrames: slow,
    stallMs: r.stalls.reduce((n, [, ms]) => n + ms, 0),
    worstStallMs: r.stalls.reduce((n, [, ms]) => Math.max(n, ms), 0),
    pictures: r.pictures.length,
    pictureMs: r.pictures.reduce((n, p) => n + (p.done - p.at), 0),
    errors: r.errors.map((e) => `${e.kind}: ${e.msg}`),
    imgWaits: r.imgWaits.filter((w) => !w.cached),
    imgWaitMs: r.imgWaits.reduce((n, w) => Math.max(n, w.ms), 0),
    mem: memNow(),
    canvases: r.canvases,
    blobs: r.blobs,
    heapMB: r.heapMB,
    nodes: r.nodes,
  };
  if (censusToo) {
    const c = await page.evaluate(() => window.__lab.census()).catch(() => null);
    if (c) census.push({ what, ...c });
    s.census = c;
  }
  steps.push(s);
  const m = s.mem;
  console.log(
    `  ${what.padEnd(28)} wait ${String(s.waitMs ?? "-").padStart(5)}  answer ${String(s.answerMs ?? "-").padStart(5)}  drawn ${String(s.drawnMs ?? "-").padStart(6)}  gpu ${String(s.gpuMs ?? "-").padStart(5)}/${String(s.gpuDoneMs ?? "-").padStart(5)}  longest ${String(s.longestMs).padStart(5)}  stalls ${String(s.stallMs).padStart(5)}  pics ${s.pictures}  imgwait ${s.imgWaits.length ? `${s.imgWaits.length}/${Math.round(s.imgWaitMs)}ms` : "-"}  mem web ${m.web ?? "-"} gpu ${m.gpu ?? "-"}  canvas ${(s.canvases.livePx / 1e6).toFixed(1)}Mpx/${s.canvases.live}  blobs ${s.blobs.live}/${s.blobs.liveKB}KB${s.errors.length ? `  ERRORS ${s.errors.length}` : ""}${settled ? "" : "  (not settled)"}`
  );
  writeFileSync(outFile + ".partial", JSON.stringify({ steps, census, fatal }, null, 1));
  if (shots) await page.screenshot({ path: join(shots, `${String(steps.length).padStart(2, "0")}-${what.replace(/[^a-z0-9]+/gi, "-")}.png`), timeout: 90000 }).catch(() => {});
  return s;
}

/* ----------------------------------------------------------- the moves */
const dialog = () => page.locator("[role=dialog]");
const sheet = () => dialog().locator("section");
const bar = (name) => dialog().locator("nav").getByRole("button", { name, exact: true });
const tapIn = async (loc) => {
  await loc.first().scrollIntoViewIfNeeded({ timeout: 20000 });
  await loc.first().tap({ timeout: 30000 });
};
const closeSheet = async () => {
  if (await sheet().count()) await tapIn(sheet().getByRole("button", { name: W.close, exact: true }));
};
const look = (name) => tapIn(sheet().getByRole("button", { name, exact: true }));
const option = (i) => tapIn(sheet().locator(".grid button").nth(i));
const fabricTile = (i) => tapIn(sheet().locator("div.grid.grid-cols-2 > button").nth(i));
const category = async (name) => {
  if (!(await sheet().getByRole("button", { name: new RegExp(`^${name}`) }).count())) await tapIn(sheet().getByRole("button", { name: W.customise }));
  await page.waitForTimeout(300);
  await tapIn(sheet().getByRole("button", { name: new RegExp(`^${name}`) }));
};
/* the middle of a part of the figure, as drawn */
const partAt = (region) =>
  page.evaluate((region) => {
    const el = document.querySelector(`[role=dialog] [data-garment] [data-region=${region}]`);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return [r.left + r.width / 2, r.top + r.height * 0.55];
  }, region);
/* a finger on a part of the figure: down, ~120 ms, up — as a real tap is (Edge); WebKit's tap is Playwright's own */
async function tapFigure(region) {
  const p = await page.evaluate((region) => {
    const el = document.querySelector(`[role=dialog] [data-garment] [data-region=${region}]`);
    const stage = document.querySelector("[role=dialog] .touch-none");
    if (!el || !stage) return null;
    const r = el.getBoundingClientRect();
    const s = stage.getBoundingClientRect();
    const [l, t, rr, b] = [Math.max(r.left, s.left + 10), Math.max(r.top, s.top + 60), Math.min(r.right, s.right - 10), Math.min(r.bottom, s.bottom - 10)];
    return rr > l && b > t ? [(l + rr) / 2, t + (b - t) * 0.5] : null;
  }, region);
  if (!p) throw new Error(`no ${region} on screen`);
  if (engine !== "edge") return page.touchscreen.tap(p[0], p[1]);
  const cdp = await context.newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: p[0], y: p[1], id: 1 }] });
  await page.waitForTimeout(120);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}
/* two fingers apart, or one across: Edge through real touches, WebKit through pointer events, one move a frame */
async function gesture(kind, by = 3.5) {
  const box = await page.evaluate(() => {
    const s = document.querySelector("[role=dialog] .touch-none").getBoundingClientRect();
    return { x: s.x, y: s.y, w: s.width, h: s.height };
  });
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h * 0.4;
  if (engine === "edge") {
    const cdp = await context.newCDPSession(page);
    const touch = (type, pts) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: pts.map(([x, y], i) => ({ x, y, id: i })) });
    if (kind === "pinch") {
      await touch("touchStart", [[cx - 20, cy], [cx + 20, cy]]);
      for (let i = 1; i <= 25; i++) await touch("touchMove", [[cx - 20 - ((by - 1) * 20 * i) / 25, cy], [cx + 20 + ((by - 1) * 20 * i) / 25, cy]]);
    } else {
      await touch("touchStart", [[cx, cy]]);
      for (let i = 1; i <= 25; i++) await touch("touchMove", [[cx + 2 * i, cy + 3 * i]]);
    }
    await touch("touchEnd", []);
    return;
  }
  await page.evaluate(
    async ({ kind, cx, cy, by }) => {
      const stage = document.querySelector("[role=dialog] .touch-none");
      const fire = (type, id, x, y) => stage.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: "touch", isPrimary: id === 11, clientX: x, clientY: y, bubbles: true, cancelable: true }));
      const frame = () => new Promise((r) => requestAnimationFrame(r));
      if (kind === "pinch") {
        fire("pointerdown", 11, cx - 20, cy);
        fire("pointerdown", 12, cx + 20, cy);
        for (let i = 1; i <= 25; i++) {
          await frame();
          fire("pointermove", 11, cx - 20 - ((by - 1) * 20 * i) / 25, cy);
          fire("pointermove", 12, cx + 20 + ((by - 1) * 20 * i) / 25, cy);
        }
        fire("pointerup", 11, cx - 20 * by, cy);
        fire("pointerup", 12, cx + 20 * by, cy);
      } else {
        fire("pointerdown", 11, cx, cy);
        for (let i = 1; i <= 25; i++) {
          await frame();
          fire("pointermove", 11, cx + 2 * i, cy + 3 * i);
        }
        fire("pointerup", 11, cx + 50, cy + 75);
      }
    },
    { kind, cx, cy, by }
  );
}
/* the frames while a gesture's moves came: how the picture followed the fingers */
async function gestureStep(what, kind, by) {
  const t0 = await labNow();
  const s = await act(what, () => gesture(kind, by), { censusToo: true });
  if (!s) return;
  const r = await read(t0);
  const ups = r.inputs.filter((i) => i.type === "pointerup" || i.type === "touchend");
  const end = (ups[0]?.at ?? t0) + 20;
  const f = r.frames.filter((x) => x <= end);
  const gaps = f.slice(1).map((x, i) => x - f[i]).sort((a, b) => a - b);
  s.gestureFrames = gaps.length ? { n: gaps.length, median: Math.round(gaps[Math.floor(gaps.length / 2)]), worst: Math.round(gaps.at(-1)) } : null;
  console.log(`    while the fingers moved: ${s.gestureFrames ? `${s.gestureFrames.n} frames, median ${s.gestureFrames.median} ms, worst ${s.gestureFrames.worst} ms` : "no frames"}`);
}
const goto = async (path) => {
  await page.goto(base + path, { waitUntil: "load", timeout: 120000 });
  await page.waitForFunction((dir) => document.documentElement.dir === dir, lang === "ar" ? "rtl" : "ltr", { timeout: 30000 }).catch(() => {});
};

/* ------------------------------------------------------------- the plans */
const openFromFabric = async (id) => {
  await act(`page /fabrics/${id}`, () => goto(`/fabrics/${id}`), { cap: 60000, nav: true });
  await act("open the visualizer", () => tapIn(page.getByRole("button", { name: W.seeIt })), { censusToo: true, cap: waveCap });
};
let waveCap = 90000;

if (plan === "load") {
  await act("page / (home)", () => goto("/"), { cap: 60000, nav: true });
  await act("page / again (cached)", () => goto("/"), { cap: 60000, nav: true });
  await act("page /discover", () => goto("/discover"), { cap: 60000, nav: true });
  await act("page /fabrics/fb-yellow-floral-cotton", () => goto("/fabrics/fb-yellow-floral-cotton"), { cap: 60000, nav: true });
  await act("page /fabrics/fb-rose-silk", () => goto("/fabrics/fb-rose-silk"), { cap: 60000, nav: true });
  await act("open the visualizer", () => tapIn(page.getByRole("button", { name: W.seeIt })), { censusToo: true });
  await act("share link /#d=1.f.0~dress", () => goto("/#d=1.f.0~dress"), { censusToo: true, nav: true });
}

if (plan === "session") {
  /* the looks are drawn 2.5 s after the visualizer opens: a tap at 2.6 s, whatever is drawing then */
  waveCap = 0;
  const opened = Date.now();
  await openFromFabric("fb-yellow-floral-cotton");
  waveCap = 90000;
  {
    await act("tap the figure at 2.6 s", async () => {
      await page.waitForTimeout(Math.max(0, opened + 2600 - Date.now()));
      await tapFigure("top");
    });
    await act("put the bubble away", async () => {
      const b = await page.evaluate(() => { const s = document.querySelector("[role=dialog] .touch-none").getBoundingClientRect(); return [s.left + 14, s.top + s.height * 0.55]; });
      await page.touchscreen.tap(b[0], b[1]);
    });
  }
  await act("tap «design» at 2.6 s", async () => {
    await page.waitForTimeout(Math.max(0, opened + 2600 - Date.now()));
    await tapIn(bar(W.design));
  });
  await act("look: evening dress", () => look(W.evening), { censusToo: true });
  await act("open «design»", () => tapIn(bar(W.design)));
  await act("customise → neckline (zoom)", () => category(W.neckline), { censusToo: true });
  await act("neckline option 2", () => option(2), { censusToo: true });
  await act("neckline option 5", () => option(5));
  await act("→ sleeve", async () => {
    await tapIn(sheet().getByRole("button", { name: W.back, exact: true }));
    await page.waitForTimeout(300);
    await category(W.sleeve);
  });
  await act("sleeve option 3", () => option(3));
  await act("→ skirt", async () => {
    await tapIn(sheet().getByRole("button", { name: W.back, exact: true }));
    await page.waitForTimeout(300);
    await category(W.skirt);
  });
  await act("skirt option 4", () => option(4), { censusToo: true });
  await act("close sheet (whole figure)", () => closeSheet(), { censusToo: true });
  await act("undo", () => tapIn(dialog().locator("[role=status]").getByRole("button", { name: W.undo, exact: true })));
  await act("open «fabric»", () => tapIn(bar(W.fabric)));
  await act("fabric tile 5", () => fabricTile(5));
  await act("fabric tile 12", () => fabricTile(12));
  await act("fabric tile 0 (real floral)", () => fabricTile(0));
  await act("close sheet", () => closeSheet());
  await act("tap the skirt", () => tapFigure("bottom"));
  await act("bubble «design»", () => tapIn(page.locator("[data-bubble] button").first()));
  await act("close sheet", () => closeSheet(), { censusToo: true });
  await gestureStep("pinch out", "pinch");
  await gestureStep("drag", "drag");
  await act("open «share»", async () => {
    await tapIn(bar(W.share));
    await page.waitForFunction(() => { const i = document.querySelector("[role=dialog] section img"); return !!i && i.complete && i.naturalWidth > 0; }, null, { timeout: 90000 });
  });
  await act("close share", () => closeSheet());
  await act("share link /#d=1.f.0~dress", () => goto("/#d=1.f.0~dress"), { censusToo: true, nav: true });
}

if (plan === "long") {
  await openFromFabric("fb-yellow-floral-cotton");
  await page.waitForTimeout(500);
  const looks = [W.evening, W.sailor, W.shirt, W.modest, W.comfy];
  const fabrics = [3, 7, 11, 15, 20, 26, 33, 40];
  let n = 0;
  for (let round = 0; round < 2; round++) {
    for (const name of looks) {
      await act(`${++n}. look ${name}`, async () => {
        if (!(await sheet().count())) await tapIn(bar(W.design));
        await page.waitForTimeout(400);
        await look(name);
      });
    }
    await act(`${++n}. open «fabric»`, () => tapIn(bar(W.fabric)));
    for (const i of fabrics.slice(round * 4, round * 4 + 4)) await act(`${++n}. fabric ${i}`, () => fabricTile(i));
    await act(`${++n}. close`, () => closeSheet());
    await act(`${++n}. open «design»`, () => tapIn(bar(W.design)));
    await act(`${++n}. neckline (zoom)`, () => category(W.neckline));
    for (const i of [1, 3, 4]) await act(`${++n}. neckline ${i}`, () => option(i));
    await act(`${++n}. close (whole)`, () => closeSheet(), { censusToo: true });
    await gestureStep(`${++n}. pinch`, "pinch");
  }
}

if (plan === "taps") {
  /*
    Taps that come while the phone's pictures are being made, as a hurried
    hand's do: at set gaps, not waiting for anything between, each on a
    spot with nothing under it, so a tap only asks the page to answer and
    starts nothing. Two waves: the looks', 2.5 s after the visualizer
    opens; the neckline's options, with its sheet open. Per tap, how long
    it waited before the page took it; per wave, when its last picture was
    done.
  */
  const gaps = [650, 1100, 800, 1300, 700, 950, 1200, 750, 1000, 600, 1150, 900];
  /* the stage's empty side with no sheet; with one, a blank of its own head (no button, link or field under it) */
  const blankSpot = () =>
    page.evaluate(() => {
      const s = document.querySelector("[role=dialog] section");
      if (!s) {
        const st = document.querySelector("[role=dialog] .touch-none").getBoundingClientRect();
        return [st.left + 14, st.top + st.height * 0.55];
      }
      const r = s.getBoundingClientRect();
      for (let y = r.top + 6; y < r.top + 60; y += 4) {
        for (let f = 0.3; f <= 0.7; f += 0.05) {
          const x = r.left + r.width * f;
          const el = document.elementFromPoint(x, y);
          if (el && s.contains(el) && !el.closest("button, a, input, select, textarea, [role=button], [role=slider], [tabindex]")) return [x, y];
        }
      }
      return null;
    });
  const tapSpot = async ([x, y]) => {
    if (engine !== "edge") return page.touchscreen.tap(x, y);
    const cdp = await context.newCDPSession(page);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y, id: 1 }] });
    await page.waitForTimeout(90);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  };
  /*
    A tap's wait, from outside: when it was sent, and when the page's first
    listener had it, on one clock — the page's own (performance.timeOrigin
    + now) set against this one's while nothing is drawing. WebKit stamps a
    tap Playwright sends with the moment it is taken, so the event's own
    time cannot show the wait there.
  */
  let offset = 0;
  let origin = 0;
  const calibrate = async () => {
    let best = Infinity;
    for (let i = 0; i < 7; i++) {
      const a = Date.now();
      const p = await page.evaluate(() => performance.timeOrigin + performance.now());
      const b = Date.now();
      if (b - a < best) {
        best = b - a;
        offset = p - (a + b) / 2;
      }
    }
    origin = await page.evaluate(() => performance.timeOrigin);
  };
  const waves = [];
  const storm = async (what, t0) => {
    const spot = await blankSpot();
    if (!spot) throw new Error(`${what}: no blank spot to tap`);
    const sent = [];
    for (const g of gaps) {
      await page.waitForTimeout(g);
      sent.push(Date.now() + offset);
      await tapSpot(spot);
    }
    await settle(90000);
    const r = await read(t0);
    /* one per tap, in order: its touch (or its pointer, where no touches came), the k-th taken after the first was sent */
    const touches = r.inputs.filter((i) => i.trusted && i.type === "touchstart");
    const downs = (touches.length ? touches : r.inputs.filter((i) => i.trusted && i.type === "pointerdown")).map((i) => origin + i.at).filter((d) => d >= sent[0] - 5);
    const per = sent.map((t, k) => (downs[k] === undefined ? NaN : Math.max(0, downs[k] - t))).filter((d) => !Number.isNaN(d));
    const sorted = [...per].sort((a, b) => a - b);
    const lastPicture = r.pictures.length ? Math.max(...r.pictures.map((p) => p.done)) - t0 : null;
    const w = {
      what,
      taps: per.length,
      waits: per.map(Math.round),
      median: Math.round(sorted[Math.floor(sorted.length / 2)] ?? 0),
      p90: Math.round(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.9))] ?? 0),
      worst: Math.round(sorted.at(-1) ?? 0),
      over100: per.filter((d) => d > 100).length,
      over300: per.filter((d) => d > 300).length,
      pictures: r.pictures.length,
      picturesDoneMs: lastPicture !== null ? Math.round(lastPicture) : null,
      longestMs: (() => { let l = 0; for (let i = 1; i < r.frames.length; i++) l = Math.max(l, r.frames[i] - r.frames[i - 1]); return Math.round(l); })(),
      stallMs: r.stalls.reduce((n, [, ms]) => n + ms, 0),
    };
    waves.push(w);
    console.log(`  ${what.padEnd(28)} ${w.taps} taps  wait median ${w.median}  p90 ${w.p90}  worst ${w.worst}  >100 ms ${w.over100}  >300 ms ${w.over300}  pictures ${w.pictures} done at ${w.picturesDoneMs ?? "-"} ms  longest ${w.longestMs}  stalls ${w.stallMs}`);
    console.log(`    waits: ${w.waits.join(" ")}`);
  };
  await act("page /fabrics/fb-yellow-floral-cotton", () => goto("/fabrics/fb-yellow-floral-cotton"), { cap: 60000, nav: true });
  await calibrate();
  await act("open the visualizer", () => tapIn(page.getByRole("button", { name: W.seeIt })), { cap: 0 });
  {
    const t0 = await labNow();
    await page.waitForTimeout(2300);
    await storm("looks' wave", t0);
  }
  await act("open «design»", () => tapIn(bar(W.design)));
  {
    let t0;
    await act("customise → neckline", async () => {
      if (!(await sheet().getByRole("button", { name: new RegExp(`^${W.neckline}`) }).count())) await tapIn(sheet().getByRole("button", { name: W.customise }));
      await page.waitForTimeout(300);
      t0 = await labNow();
      await tapIn(sheet().getByRole("button", { name: new RegExp(`^${W.neckline}`) }));
      await storm("neckline options' wave", t0);
    }, { cap: 0 });
  }
  steps.push({ what: "taps", waves });
}

if (plan === "zoom") {
  await openFromFabric("fb-yellow-floral-cotton");
  await act("open «design»", () => tapIn(bar(W.design)));
  await act("look: evening dress", () => look(W.evening), { censusToo: true });
  /* 1 → 2 → 3.5 → 5 → 8 */
  const levels = [["pinch to 2x", 2], ["pinch to 3.5x", 1.75], ["pinch to 5x", 1.43], ["pinch to 8x", 1.6]].slice(0, Number(process.env.ZOOM_STEPS || 4));
  for (const [what, by] of levels) await gestureStep(what, "pinch", by);
  /* and a drag across at the closest zoom: the soft picture moved, then drawn sharp */
  await gestureStep("drag at the closest zoom", "drag");
}

/* ------------------------------------------------------------------ out */
await unthrottle();
if (capped.length) {
  writeFileSync(capStop, "stop");
  await Promise.all(capped.map((c) => (c.exitCode === null ? new Promise((r) => c.once("exit", r)) : null)));
  rmSync(capStop, { force: true });
}
sampler.kill();
const out = { engine, lang, theme, plan, factor, slowdown: +(slowed / plain).toFixed(2), procs: sampled, steps, census, fatal, memory: samples.filter((_, i) => i % 10 === 0).map((r) => ({ t: r.t - t00, mb: Object.fromEntries(sampled.map((p) => [kindOf(p) + ":" + p.pid, r.p[p.pid]?.[1]])) })) };
writeFileSync(outFile, JSON.stringify(out, null, 1));
rmSync(outFile + ".partial", { force: true });
if (fatal.length) console.log("FATAL: " + fatal.join(" | "));
const escaped = engine === "webkit" && throttled.length ? [...kinds].filter(([id, k]) => k !== "gpu" && !throttled.includes(id)).map(([id]) => id) : [];
if (escaped.length) console.log("NOT THROTTLED (started later): " + escaped.join(", "));
await context.close().catch(() => {});
if (browser) await browser.close().catch(() => {});
if (engine === "edge") rmSync(userDir, { recursive: true, force: true });

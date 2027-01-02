import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { DIAG_KEY, diagInitScript, diagOn } from "./flag";
import { BUFFER_LIMIT_PX, designLines, figureLines, formatReport, frameStats, recordLine, stageCensus, tapStats, type DiagSnapshot, type InputEvent } from "./report";

/**
 * The hidden diagnostic mode (2026-12-30): `?diag=1` on, `?diag=0` off, off
 * by default, and once on, on from page to page and tab to tab (2026-12-31);
 * it measures in the page, writes a short report to copy, and sends nothing
 * anywhere.
 */
describe("the diagnostic mode", () => {
  it("is on only once ?diag=1 turned it on, and ?diag=0 turns it off", () => {
    expect(diagOn("", null)).toBe(false);
    expect(diagOn("?diag=1", null)).toBe(true);
    expect(diagOn("?a=2&diag=1", null)).toBe(true);
    expect(diagOn("?diag=0", "1")).toBe(false);
    expect(diagOn("", "1")).toBe(true);
    expect(diagOn("?diagnose=1", null)).toBe(false);
    expect(diagOn("?diag=2", null)).toBe(false);
  });

  it("reads the switch in the page's head, keeps it for every page and tab after, and listens for errors only with it on", () => {
    const run = (search: string, stored: Record<string, string> = {}) => {
      const store = { ...stored };
      const listening: string[] = [];
      const window: Record<string, unknown> = {};
      runInNewContext(diagInitScript, {
        window,
        location: { search },
        performance: { now: () => 0 },
        localStorage: {
          getItem: (k: string) => store[k] ?? null,
          setItem: (k: string, v: string) => (store[k] = v),
          removeItem: (k: string) => delete store[k],
        },
        addEventListener: (type: string) => listening.push(type),
      });
      return { store, listening, early: window.__diagEarly };
    };
    const off = run("");
    expect(off.listening).toEqual([]);
    expect(off.early).toBeUndefined();
    const on = run("?diag=1");
    expect(on.store[DIAG_KEY]).toBe("1");
    expect(on.listening.sort()).toEqual(["error", "unhandledrejection"]);
    expect(on.early).toEqual({ errors: [] });
    /* the next page, or a link opened in a new tab: the same storage, no ?diag=1 in the address — still on */
    const next = run("", on.store);
    expect(next.listening.length).toBe(2);
    expect(next.store[DIAG_KEY]).toBe("1");
    const turnedOff = run("?diag=0", { [DIAG_KEY]: "1" });
    expect(turnedOff.store[DIAG_KEY]).toBeUndefined();
    expect(turnedOff.listening).toEqual([]);
  });

  it("works out frames from when they were drawn: the typical one, the slow ones, the worst and when", () => {
    const f = frameStats([0, 16, 33, 50, 450, 466, 483, 1700, 1716]);
    expect(f.count).toBe(8);
    expect(f.long).toBe(2);
    expect(f.worst).toBe(1217);
    expect(f.worstAt).toBe(1700);
    expect(f.typical).toBe(17);
    /* the page hidden from 500 to 1650 — another app: that gap is left out */
    const g = frameStats([0, 16, 33, 50, 450, 466, 483, 1700, 1716], [[500, 1650]]);
    expect(g.count).toBe(7);
    expect(g.long).toBe(1);
    expect(g.worst).toBe(400);
  });

  it("tells a tap answered at once from a late one, and from one on a button that never got its click", () => {
    const ev = (type: InputEvent["type"], stamp: number, at: number, extra: Partial<InputEvent> = {}): InputEvent => ({ type, stamp, at, x: 100, y: 200, control: true, label: "Share", touches: type === "touchstart" ? 1 : 0, ...extra });
    const taps = tapStats([
      /* answered at once */
      ev("touchstart", 0, 2),
      ev("touchend", 90, 92),
      ev("click", 95, 110),
      /* late: its click 1.2 s after the finger lifted, the touch itself kept waiting 900 ms */
      ev("touchstart", 2000, 2900),
      ev("touchend", 2100, 3000),
      ev("click", 2100, 3300),
      /* no click at all, on a button */
      ev("touchstart", 5000, 5001, { label: "Fabric" }),
      ev("touchend", 5080, 5081, { label: "Fabric" }),
      /* moved: a swipe, not a tap */
      ev("touchstart", 8000, 8001),
      ev("touchend", 8100, 8101, { x: 160 }),
      /* two fingers: a pinch, not a tap */
      ev("touchstart", 9000, 9001),
      ev("touchstart", 9010, 9011, { touches: 2 }),
      ev("touchend", 9200, 9201, { touches: 1 }),
      ev("touchend", 9210, 9211),
      /* on the figure, nothing pressed, no click: not a dropped tap */
      ev("touchstart", 11000, 11001, { control: false, label: "figure" }),
      ev("touchend", 11080, 11081, { control: false, label: "figure" }),
    ]);
    expect(taps.taps).toBe(4);
    expect(taps.late).toBe(1);
    expect(taps.worst).toBe(1200);
    expect(taps.dropped).toBe(1);
    expect(taps.droppedOn).toEqual(["Fabric"]);
    expect(taps.worstWait).toBe(900);
  });

  it("adds up the figure's offscreen pictures as Safari draws them, and counts any over its 4096 × 4096", () => {
    const c = stageCensus(
      [
        /* a mask over a 100 × 50 box, its region cutting it to 100 × 40, drawn once */
        { kind: "mask", name: "under", region: [0, 10, 100, 60], steps: 1, users: [{ box: [0, 0, 100, 50], draws: 1 }] },
        /* a filter of two steps over a 10 × 10 box, inside a mask drawn three times */
        { kind: "filter", name: "shrunk", region: null, steps: 2, users: [{ box: [0, 0, 10, 10], draws: 3 }] },
        /* one too big for Safari at this scale */
        { kind: "mask", name: "body", region: [0, 0, 600, 1000], steps: 1, users: [{ box: [0, 0, 600, 1000], draws: 1 }] },
      ],
      10
    );
    expect(c.masks).toBe(2);
    expect(c.filters).toBe(1);
    expect(c.bufferMpx).toBeCloseTo((100 * 40 * 100 + 10 * 10 * 100 * 3 * 2 + 600 * 1000 * 100) / 1e6, 1);
    expect(c.biggest).toBe("body");
    expect(c.overLimit).toBe(1);
    expect(600 * 1000 * 100).toBeGreaterThan(BUFFER_LIMIT_PX);
  });

  it("writes a short report, saying where Safari does not tell its memory", () => {
    const snap: DiagSnapshot = {
      build: "abc1234",
      when: "2026-12-30 21:00",
      device: "iPhone iOS 18.6 Safari · 414×896 @2x · 414×715",
      path: "/fabrics/fb-yellow-floral-cotton",
      lang: "ar",
      theme: "light",
      uptime: 125_000,
      frames: { count: 3000, long: 12, worst: 2400, worstAt: 61_000, typical: 17 },
      stalls: { count: 30, total: 9000, worst: 1900 },
      taps: { taps: 40, late: 3, worst: 1300, dropped: 1, droppedOn: ["القماش"], worstWait: 800 },
      redraws: [
        { at: 1, ms: 600, tapMs: 650, zoom: 1 },
        { at: 2, ms: 4100, tapMs: null, zoom: 3.5 },
      ],
      pictures: { count: 11, ms: [300, 420, 380], failed: 0 },
      figure: {
        records: [
          { kind: "soft", size: "828×1292", ms: 640, ok: true, attempt: 1, pieces: { n: 24, longest: 210, typical: 20, total: 600 } },
          { kind: "soft", size: "828×1292", ms: 0, ok: true, shown: 1200 },
          { kind: "sharp", size: "1656×2584", times: 2, ms: 3900, ok: true, pieces: { n: 38, longest: 620, typical: 90, total: 3400 }, after: 5200 },
        ],
        moves: [{ touch: 40, seen: 10 }, { touch: 900, seen: 850 }],
      },
      canvases: { made: 11, failed: 0, live: 2, liveMpx: 0.3, biggest: "300×500" },
      blobs: { made: 11, revoked: 0, liveKB: 1100 },
      images: { waited: 1, worst: 420, worstWhat: "fb-yellow-floral-cotton.webp", failed: 0 },
      stage: { masks: 16, filters: 28, scale: 4.44, bufferMpx: 242, biggestMpx: 11.9, biggest: "body", overLimit: 0, zoom: 3.5 },
      stageWorst: null,
      heapMB: null,
      errors: [{ at: 64_000, kind: "load", msg: "/fabrics/real/x.webp" }],
      events: [{ at: 61_000, what: "a frame took 2400 ms" }],
      designs: [{ n: 1, at: 100_000, what: "1.f.0~dress_k.gathered.maxi.yoke_f.royal-blue", state: "shown", tries: 1, ms: 900 }],
      soft: { width: 828, height: 1292, cssWidth: 414, cssHeight: 646 },
      nowAt: 125_000,
      nowEpoch: new Date(2026, 11, 30, 21, 0, 25).getTime(),
    };
    const text = formatReport(snap);
    expect(text).toContain("build abc1234");
    expect(text).toContain("Taps 40: 3 late");
    expect(text).toContain("1 with no answer (القماش)");
    expect(text).toContain("worst 4100 ms at zoom 3.5×");
    expect(text).toContain("242 Mpx a redraw");
    expect(text).toContain("Figure pictures: 1 soft (typical 640 ms, worst 640 ms of the page's time, its longest piece 210 ms), on screen typical 1.2 s after the change");
    expect(text).toContain("Sharp pictures: 1 (×2), pieces longest 620 ms");
    expect(text).toContain("Drags and pinches 2: touch to first move typical 900 ms, worst 900 ms");
    expect(text).toContain("Memory: not available in Safari");
    expect(text).toContain("1:04 load: /fabrics/real/x.webp");
    expect(text).toContain("Soft picture on screen: 828×1292 px over 414×646 CSS px (2.00 px a CSS px)");
    expect(text).toContain("21:00:00 #1 1.f.0~dress_k.gathered.maxi.yoke_f.royal-blue: shown 0.9 s after, first try");
    expect(text.split("\n").length).toBeLessThan(30);
  });

  it("gives each design asked for on the phone a line: shown and how soon, or not yet and why — never nothing", () => {
    const at = new Date(2027, 0, 1, 21, 0, 30).getTime();
    const lines = designLines(
      [
        { n: 1, at: 100_000, what: "1.f.0~dress_k.gathered.maxi.yoke_f.royal-blue", state: "shown", tries: 3, ms: 2400, why: "a second drawing of it differs: 2 of 400 blocks, worst 90 levels" },
        { n: 2, at: 110_000, what: "1.f.0~dress_n.square", state: "gone", tries: 1 },
        { n: 3, at: 120_000, what: `1.f.0~dress_${"x".repeat(120)}`, state: "trying", tries: 5, why: "1 of 3 pictures in it not ready" },
        { n: 4, at: 125_000, what: "1.f.0~dress", state: "shown", tries: 1, ms: 600 },
      ],
      130_000,
      at
    );
    expect(lines[0]).toBe("Designs 4: 2 shown, typical 2.4 s after the tap, worst 2.4 s; 1 not yet");
    expect(lines[1]).toBe("  21:00:00 #1 1.f.0~dress_k.gathered.maxi.yoke_f.royal-blue: shown 2.4 s after, try 3 — before that: a second drawing of it differs: 2 of 400 blocks, worst 90 levels");
    expect(lines[2]).toBe("  21:00:10 #2 1.f.0~dress_n.square: not shown — another design asked for first, after 1 try");
    expect(lines[3]).toMatch(/^ {2}21:00:20 #3 1\.f\.0~dress_x+…: NOT SHOWN YET, 5 tries, drawing again — last try: 1 of 3 pictures in it not ready$/);
    expect(lines[3]).toContain(` #3 ${`1.f.0~dress_${"x".repeat(120)}`.slice(0, 95)}…: `);
    expect(lines[4]).toBe("  21:00:25 #4 1.f.0~dress: shown 0.6 s after, first try");
    expect(designLines([], 0, at)).toEqual(["Designs: none asked for yet"]);
  });

  it("tells each of the phone's figure pictures: its size, its time, its check — and why one failed", () => {
    expect(recordLine({ kind: "soft", size: "828×1292", ms: 640, ok: true })).toBe("soft 828×1292 · 0.6 s · passed");
    expect(recordLine({ kind: "soft", size: "828×1292", ms: 700, ok: false, attempt: 1, why: "2 of 5 pictures in it not ready" })).toBe("soft 828×1292 · 0.7 s · FAILED (try 1): 2 of 5 pictures in it not ready");
    expect(recordLine({ kind: "sharp", size: "2484×3876", times: 3, ms: 9100, ok: true, pieces: { n: 80, longest: 1500, typical: 110, total: 8800 } })).toBe("sharp 2484×3876 ×3 · 80 pieces, longest 1.5 s · 9.1 s · passed");
    expect(recordLine({ kind: "soft", size: "828×1292", ms: 0, ok: true, shown: 1234 })).toBe("soft on screen 1.2 s after the change");
    const lines = figureLines({
      records: [
        { kind: "sharp", size: "1656×2584", times: 2, ms: 0, ok: false, why: "no canvas — out of memory" },
        { kind: "soft", size: "828×1292", ms: 640, ok: true, pieces: { n: 24, longest: 30, typical: 2, total: 70 } },
        { kind: "soft", size: "828×1292", ms: 700, ok: false, attempt: 2, why: "1 of 3 pictures in it not ready" },
      ],
      moves: [],
    });
    expect(lines[1]).toContain("1 failed — out of memory, soft only");
    expect(lines[0]).toContain("1 soft (typical 640 ms, worst 640 ms of the page's time, its longest piece 30 ms)");
    expect(lines[0]).toContain("; 1 failed a check");
    expect(lines.at(-1)).toContain("FAILED (try 2): 1 of 3 pictures in it not ready");
  });

  it("is fetched only with the mode on, and sends nothing anywhere", () => {
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.(ts|tsx)$/.test(name) && !/\.test\./.test(name)) files.push(p);
      }
    };
    walk(join(__dirname, "..", ".."));
    /* the measuring and the panel: only the switch imports the panel, lazily; only the panel imports the measuring */
    const importers = (what: RegExp) => files.filter((f) => what.test(readFileSync(f, "utf8"))).map((f) => f.replace(/\\/g, "/").replace(/^.*\/src\//, ""));
    expect(importers(/from ["']@\/lib\/diag\/probe["']|from ["']\.\/probe["']/)).toEqual(["components/diag/DiagPanel.tsx"]);
    expect(importers(/["']\.\/DiagPanel["']|diag\/DiagPanel["']/)).toEqual(["components/diag/Diag.tsx"]);
    expect(readFileSync(join(__dirname, "..", "..", "components", "diag", "Diag.tsx"), "utf8")).toMatch(/import\(["']\.\/DiagPanel["']\)/);
    const mode = files.filter((f) => /[\\/](lib|components)[\\/]diag[\\/]/.test(f));
    expect(mode.length).toBe(6);
    for (const f of mode) expect(readFileSync(f, "utf8"), f).not.toMatch(/\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource|indexedDB|sessionStorage|document\.cookie/);
    /* kept on the phone: the switch alone, under its one key — nothing it measured */
    const kept = mode.flatMap((f) => [...readFileSync(f, "utf8").matchAll(/localStorage\b(?=(.{0,40}))/g)].map((m) => m[1]));
    expect(kept.length).toBe(5);
    for (const k of kept) expect(k).toMatch(/^\.(getItem|setItem|removeItem)\((DIAG_KEY|k)\b/);
  });
});

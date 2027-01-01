/**
 * The diagnostic mode's numbers, worked out and written as the short report
 * the panel copies — see `flag.ts`. Plain functions of what the page
 * recorded (`probe.ts`), so each can be checked without a browser.
 */
import type { DesignRecord, StageRecord } from "./note";

/** Safari's largest offscreen picture: 4096 × 4096 pixels. A mask or filter bigger than this is drawn smaller and stretched. */
export const BUFFER_LIMIT_PX = 4096 * 4096;

/** A frame this long or longer is a slow one. */
export const LONG_FRAME_MS = 100;

/** A tap answered this long after the finger lifted, or later, is a late one. */
export const LATE_TAP_MS = 300;

/** A tap on a button with no click this long after the finger lifted went unanswered. */
export const DROPPED_TAP_MS = 700;

export interface FrameStats {
  count: number;
  /** Frames of `LONG_FRAME_MS` or more. */
  long: number;
  /** The longest frame, and when it ended (ms since the page started). */
  worst: number;
  worstAt: number;
  /** The middle frame's length. */
  typical: number;
}

/** Times the page was hidden — another app or tab — from and to. */
export type Away = readonly (readonly [number, number])[];

/** Whether the page was hidden at some point between `from` and `to`: then the gap is the phone's pause, not the page's. */
export function awayBetween(away: Away, from: number, to: number): boolean {
  for (let i = away.length - 1; i >= 0; i--) {
    const [a, b] = away[i];
    if (b <= from) return false;
    if (a < to) return true;
  }
  return false;
}

/** Frame lengths from the times frames were drawn, in order — leaving out the gaps while the page was hidden. */
export function frameStats(times: readonly number[], away: Away = []): FrameStats {
  const gaps: number[] = [];
  let worst = 0;
  let worstAt = 0;
  for (let i = 1; i < times.length; i++) {
    if (awayBetween(away, times[i - 1], times[i])) continue;
    const g = times[i] - times[i - 1];
    gaps.push(g);
    if (g > worst) {
      worst = g;
      worstAt = times[i];
    }
  }
  return { count: gaps.length, long: gaps.filter((g) => g >= LONG_FRAME_MS).length, worst: Math.round(worst), worstAt: Math.round(worstAt), typical: Math.round(median(gaps)) };
}

export function median(values: readonly number[]): number {
  if (!values.length) return 0;
  const v = [...values].sort((a, b) => a - b);
  return v[Math.floor(v.length / 2)];
}

/** One touch or click, as the page got it. */
export interface InputEvent {
  type: "touchstart" | "touchend" | "touchcancel" | "click";
  /** When the phone took it (the event's own time), and when the page got to it — ms since the page started. */
  stamp: number;
  at: number;
  x: number;
  y: number;
  /** Fingers still down, for a touch. */
  touches?: number;
  /** On a button, a link or a field — something a tap should press. */
  control: boolean;
  label: string;
}

export interface TapStats {
  taps: number;
  /** Taps answered `LATE_TAP_MS` or more after the finger lifted. */
  late: number;
  /** The longest a tap waited, from the finger lifting to its click. */
  worst: number;
  /** Taps on a button that never got a click. */
  dropped: number;
  droppedOn: string[];
  /** The longest the page kept a touch waiting before it saw it at all. */
  worstWait: number;
}

/**
 * What became of each tap: a finger down and up, one finger, not moved —
 * on a button, then answered by its click, late or not, or never.
 */
export function tapStats(events: readonly InputEvent[]): TapStats {
  const out: TapStats = { taps: 0, late: 0, worst: 0, dropped: 0, droppedOn: [], worstWait: 0 };
  let down: InputEvent | null = null;
  let multi = false;
  for (let i = 0; i < events.length; i++) {
    const e = events[i];
    if (e.type !== "click") out.worstWait = Math.max(out.worstWait, Math.round(e.at - e.stamp));
    if (e.type === "touchstart") {
      if (down) multi = true;
      else {
        down = e;
        multi = (e.touches ?? 1) > 1;
      }
      continue;
    }
    if (e.type === "touchcancel") {
      down = null;
      continue;
    }
    if (e.type !== "touchend" || !down) continue;
    if ((e.touches ?? 0) > 0) continue;
    const start = down;
    down = null;
    if (multi || Math.hypot(e.x - start.x, e.y - start.y) > 10) continue;
    out.taps++;
    const click = events.slice(i + 1).find((c) => c.type === "click" && c.stamp >= e.stamp - 5 && c.stamp - e.stamp <= DROPPED_TAP_MS + 2000);
    if (click && click.at - e.stamp <= DROPPED_TAP_MS + 2000) {
      const ms = Math.round(click.at - e.stamp);
      out.worst = Math.max(out.worst, ms);
      if (ms >= LATE_TAP_MS) out.late++;
    } else if (start.control) {
      out.dropped++;
      out.droppedOn.push(start.label);
    }
  }
  return out;
}

/** A filter or mask of the figure, as the probe read it from the page. */
export interface StageDef {
  kind: "mask" | "filter";
  name: string;
  /** Its own region, in the drawing's units, when it states one. */
  region: readonly [number, number, number, number] | null;
  /** How many steps it has — a filter's buffers, one a step. */
  steps: number;
  /** Each element drawn through it: that element's box, and how many times it is drawn (once, or once each time a mask it lies in is). */
  users: readonly { box: readonly [number, number, number, number] | null; draws: number }[];
}

export interface StageCensus {
  masks: number;
  filters: number;
  /** Device pixels a unit of the drawing takes on screen. */
  scale: number;
  /** Every offscreen picture one redraw of the figure works through, in millions of pixels. */
  bufferMpx: number;
  /** The biggest single one, and whose. */
  biggestMpx: number;
  biggest: string;
  /** How many are over Safari's 4096 × 4096. */
  overLimit: number;
}

const overlap = (a: readonly number[] | null, b: readonly number[] | null) =>
  a && b ? [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])] : a ?? b;
const area = (r: readonly number[] | null) => (r ? Math.max(0, r[2] - r[0]) * Math.max(0, r[3] - r[1]) : 0);

/**
 * The offscreen pictures a redraw of the figure needs, as Safari draws them:
 * each mask into a picture the size of the element drawn through it, cut to
 * the mask's region; each filter over its element's box cut to its region,
 * a picture a step — at `scale` device pixels a unit.
 */
export function stageCensus(defs: readonly StageDef[], scale: number): StageCensus {
  let px = 0;
  let biggest = 0;
  let biggestName = "";
  let over = 0;
  for (const d of defs) {
    for (const u of d.users) {
      const one = area(overlap(u.box, d.region)) * scale * scale;
      if (one > BUFFER_LIMIT_PX) over++;
      if (one > biggest) {
        biggest = one;
        biggestName = d.name;
      }
      px += one * u.draws * (d.kind === "mask" ? 1 : Math.max(1, d.steps));
    }
  }
  return {
    masks: defs.filter((d) => d.kind === "mask").length,
    filters: defs.filter((d) => d.kind === "filter").length,
    scale: +scale.toFixed(2),
    bufferMpx: +(px / 1e6).toFixed(1),
    biggestMpx: +(biggest / 1e6).toFixed(1),
    biggest: biggestName,
    overLimit: over,
  };
}

/** A redraw of the figure: from the change (and the tap before it, if any) to the frame that showed it. */
export interface Redraw {
  at: number;
  ms: number;
  tapMs: number | null;
  zoom: number;
}

export interface DiagSnapshot {
  build: string;
  when: string;
  device: string;
  path: string;
  lang: string;
  theme: string;
  uptime: number;
  frames: FrameStats;
  stalls: { count: number; total: number; worst: number };
  taps: TapStats;
  redraws: Redraw[];
  pictures: { count: number; ms: number[]; failed: number };
  /** The phone's figure pictures, each as drawn and checked (`stagePictures.ts`), and its drags: touch → first move. */
  figure: { records: StageRecord[]; moves: { touch: number; seen: number }[] };
  /** Each design asked for on the phone's stage, in order, as it stands now (round 4) — see `DesignRecord`. */
  designs: DesignRecord[];
  /** The soft picture on screen: its pixels and the CSS pixels it lies over, or null with none. */
  soft: { width: number; height: number; cssWidth: number; cssHeight: number } | null;
  /** The report's moment: the page's clock, and the time of day (ms since 1970). */
  nowAt: number;
  nowEpoch: number;
  canvases: { made: number; failed: number; live: number; liveMpx: number; biggest: string };
  blobs: { made: number; revoked: number; liveKB: number };
  images: { waited: number; worst: number; worstWhat: string; failed: number };
  stage: (StageCensus & { zoom: number }) | null;
  stageWorst: (StageCensus & { zoom: number }) | null;
  /** The page's memory, where the browser tells it (Chrome); null in Safari. */
  heapMB: number | null;
  errors: { at: number; kind: string; msg: string }[];
  /** The notable moments, in order: slow frames, late or dropped taps, errors. */
  events: { at: number; what: string }[];
}

const s1 = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
const clock = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
const census = (c: StageCensus & { zoom: number }) =>
  `zoom ${c.zoom.toFixed(1)}×, ${c.masks} masks + ${c.filters} filters, ${c.bufferMpx} Mpx a redraw (~${Math.round(c.bufferMpx * 4)} MB); biggest ${c.biggestMpx} Mpx (${c.biggest})${c.overLimit ? `; ${c.overLimit} over 16.7 Mpx` : ""}`;

const sec = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
const typical = (v: readonly number[]) => Math.round(median(v));
const most = (v: readonly number[]) => Math.round(Math.max(0, ...v));

/** One picture of the phone's figure, in a line. */
export function recordLine(r: StageRecord): string {
  if (r.shown !== undefined) return `${r.kind} on screen ${sec(r.shown)} after the change`;
  if (r.skipped) return `${r.kind} skipped, ${r.why ?? "late"} (${sec(r.ms)})`;
  const what = [r.kind, r.size, r.times ? `×${r.times}` : ""].filter(Boolean).join(" ");
  const pieces = r.pieces ? ` · ${r.pieces.n} pieces, longest ${sec(r.pieces.longest)}` : "";
  return `${what}${pieces} · ${sec(r.ms)} · ${r.ok ? "passed" : `FAILED${r.attempt ? ` (try ${r.attempt})` : ""}: ${r.why ?? "?"}`}`;
}

/**
 * The phone's figure, worked out (2027-01-01): its soft pictures — drawn,
 * the page's time each took, how long after a change each came on screen,
 * and how many failed their check; its sharp ones and their pieces; the
 * lit parts' glows; and how soon the figure followed a finger.
 */
export function figureLines(f: DiagSnapshot["figure"]): string[] {
  const drawn = (kind: StageRecord["kind"]) => f.records.filter((r) => r.kind === kind && r.shown === undefined);
  const [soft, sharp, glow] = [drawn("soft"), drawn("sharp"), drawn("glow")];
  const shown = f.records.filter((r) => r.shown !== undefined).map((r) => r.shown!);
  const passed = (rs: StageRecord[]) => rs.filter((r) => r.ok);
  const failed = (rs: StageRecord[]) => rs.filter((r) => !r.ok && !r.skipped).length;
  const skipped = glow.filter((r) => r.skipped).length;
  const okSharp = passed(sharp);
  const memory = sharp.some((r) => /memory/.test(r.why ?? ""));
  const touch = f.moves.map((m) => m.touch);
  const seen = f.moves.map((m) => m.seen);
  return [
    `Figure pictures: ${passed(soft).length} soft (typical ${typical(passed(soft).map((r) => r.ms))} ms, worst ${most(passed(soft).map((r) => r.ms))} ms of the page's time, its longest piece ${most(passed(soft).map((r) => r.pieces?.longest ?? r.ms))} ms), on screen typical ${sec(typical(shown))} after the change, worst ${sec(most(shown))}; ${failed(soft)} failed a check`,
    `Sharp pictures: ${okSharp.length}${okSharp.length ? ` (×${okSharp[okSharp.length - 1].times})` : ""}, pieces longest ${most(okSharp.map((r) => r.pieces?.longest ?? 0))} ms, typical ${typical(okSharp.map((r) => r.pieces?.typical ?? 0))} ms; first piece to last typical ${sec(typical(okSharp.map((r) => r.after ?? 0)))}; ${failed(sharp)} failed${memory ? " — out of memory, soft only" : ""}`,
    `Glows: ${passed(glow).length}, typical ${typical(passed(glow).map((r) => r.ms))} ms, longest piece ${most(passed(glow).map((r) => r.pieces?.longest ?? r.ms))} ms; ${failed(glow)} failed${skipped ? `; ${skipped} skipped, not ready soon enough after the tap` : ""}`,
    `Drags and pinches ${f.moves.length}: touch to first move typical ${typical(touch)} ms, worst ${most(touch)} ms (the touch seen after typical ${typical(seen)} ms, worst ${most(seen)} ms)`,
    `Last pictures:`,
    ...f.records.slice(-4).map((r) => `  ${recordLine(r)}`),
  ];
}

/** The page's clock as the time of day it was, from the report's own moment. */
const dayTime = (at: number, nowAt: number, nowEpoch: number) => {
  const d = new Date(nowEpoch - (nowAt - at));
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
};

/**
 * One line for each design asked for on the phone's stage (round 4, the
 * user's ask): when, the design as a link writes it, and shown — how long
 * after, in how many tries — or not yet and why, or gone before it showed.
 * `nowAt` and `nowEpoch`: the page's clock and the time of day at the report.
 */
export function designLines(ds: readonly DesignRecord[], nowAt: number, nowEpoch: number): string[] {
  if (!ds.length) return [`Designs: none asked for yet`];
  const shown = ds.filter((d) => d.state === "shown");
  const lines = [`Designs ${ds.length}: ${shown.length} shown, typical ${sec(typical(shown.map((d) => d.ms ?? 0)))} after the tap, worst ${sec(most(shown.map((d) => d.ms ?? 0)))}; ${ds.filter((d) => d.state === "trying").length} not yet`];
  for (const d of ds.slice(-14)) {
    const what = d.what.length > 96 ? `${d.what.slice(0, 95)}…` : d.what;
    const failed = d.why ? ` — ${d.state === "shown" ? "before that" : "last try"}: ${d.why}` : "";
    const outcome =
      d.state === "shown"
        ? `shown ${sec(d.ms ?? 0)} after, ${d.tries === 1 ? "first try" : `try ${d.tries}`}${failed}`
        : d.state === "gone"
          ? `not shown — another design asked for first, after ${d.tries} ${d.tries === 1 ? "try" : "tries"}${failed}`
          : `NOT SHOWN YET, ${d.tries} ${d.tries === 1 ? "try" : "tries"}, drawing again${failed}`;
    lines.push(`  ${dayTime(d.at, nowAt, nowEpoch)} #${d.n} ${what}: ${outcome}`);
  }
  return lines;
}

/** The report, short enough to paste into a message. */
export function formatReport(s: DiagSnapshot): string {
  const r = s.redraws.map((x) => x.ms);
  const worstRedraw = s.redraws.reduce<Redraw | null>((w, x) => (!w || x.ms > w.ms ? x : w), null);
  const lines = [
    `Mishmishah diag · ${s.when} · build ${s.build}`,
    `${s.device} · ${s.lang}/${s.theme} · ${s.path} · on for ${clock(s.uptime)}`,
    `Frames ${s.frames.count}: typical ${s.frames.typical} ms, ${s.frames.long} slow (≥${LONG_FRAME_MS} ms), worst ${s.frames.worst} ms at ${clock(s.frames.worstAt)}`,
    `Main thread held up ${s.stalls.count}× for ${s1(s.stalls.total)} in all, worst ${s.stalls.worst} ms`,
    `Taps ${s.taps.taps}: ${s.taps.late} late (≥${LATE_TAP_MS} ms), worst ${s.taps.worst} ms; ${s.taps.dropped} with no answer${s.taps.droppedOn.length ? ` (${s.taps.droppedOn.slice(-4).join(", ")})` : ""}; a touch kept waiting up to ${s.taps.worstWait} ms`,
    r.length
      ? `Live figure redraws ${r.length}: typical ${Math.round(median(r))} ms, worst ${worstRedraw ? `${worstRedraw.ms} ms at zoom ${worstRedraw.zoom.toFixed(1)}×` : "–"}`
      : `Live figure redraws: none — pictures only`,
    ...figureLines(s.figure),
    `Soft picture on screen: ${s.soft ? `${s.soft.width}×${s.soft.height} px over ${Math.round(s.soft.cssWidth)}×${Math.round(s.soft.cssHeight)} CSS px (${(s.soft.width / s.soft.cssWidth).toFixed(2)} px a CSS px)` : "none"}`,
    ...designLines(s.designs, s.nowAt, s.nowEpoch),
    `Option and look pictures drawn ${s.pictures.count}: typical ${Math.round(median(s.pictures.ms))} ms, worst ${Math.round(Math.max(0, ...s.pictures.ms))} ms${s.pictures.failed ? `, ${s.pictures.failed} failed` : ""}`,
    `Figure now: ${s.stage ? census(s.stage) : "not open"}`,
    `Figure at its heaviest: ${s.stageWorst ? census(s.stageWorst) : "–"}`,
    `Canvases: ${s.canvases.made} made, ${s.canvases.live} held (${s.canvases.liveMpx} Mpx${s.canvases.biggest ? `, biggest ${s.canvases.biggest}` : ""})${s.canvases.failed ? `, ${s.canvases.failed} FAILED` : ""}; blob pictures ${s.blobs.made - s.blobs.revoked} held (${s.blobs.liveKB} KB)`,
    `Pictures put in the figure before they were ready: ${s.images.waited}${s.images.waited ? `, worst ${s.images.worst} ms (${s.images.worstWhat})` : ""}${s.images.failed ? `; ${s.images.failed} failed to load` : ""}`,
    `Memory: ${s.heapMB === null ? "not available in Safari" : `${s.heapMB} MB of script memory`}`,
    `Errors: ${s.errors.length}`,
    ...s.errors.slice(-6).map((e) => `  ${clock(e.at)} ${e.kind}: ${e.msg.slice(0, 140)}`),
    `Moments:`,
    ...s.events.slice(-12).map((e) => `  ${clock(e.at)} ${e.what}`),
  ];
  return lines.join("\n");
}

/**
 * A photo's automatic run on the server (the phone-fabric plan, round 4): one
 * step a call, each well inside a function's time limit (the route allows
 * 300 s; the longest step takes about 40 s on the laptop), the run kept in the
 * private store between calls as `runs/<id>.json`, and at the end the tile and
 * the straightened photo round it as `runs/<id>-tile.webp` and
 * `runs/<id>-photo.webp`, for the review. Server only.
 *
 * The page drives it, a call at a time, so it can show the progress. Each
 * call takes the steps of one stage (`STAGES`): the quick ones together, the
 * long windows step alone. The record is written once a call, and before the
 * windows step also a mark that a call is at it (a call that finds the mark is
 * told so, 409, and waits; a mark older than any call can live is a call that
 * died, and is taken over). So a whole run writes the store 6 times (4 records
 * and the 2 pictures), where it wrote 14 a step at a time: Hobby's storage
 * allows 2,000 writes a month, and over it shuts for 30 days (round 5). The
 * quick stages need no mark: a second call at one does the same steps to the
 * same end.
 */
import { STEPS, newRun, photoView, rerunFrom, runStep } from "../../../../tools/fabric-import/auto.mjs";
import { cleanNudge, NO_NUDGE, type Nudge } from "@/lib/admin/nudge";
import { readMeta } from "./photos";
import { readBytes, readJSON, remove, writeBytes, writeJSON } from "./store";

export const RUN_STEPS = STEPS as readonly string[];
/** The steps a call takes together: the checks and the rough repeat (a second or two, and where a bad photo is turned down), the windows (the long step), and the rest. */
export const STAGES: readonly (readonly string[])[] = [["check", "lattice"], ["windows"], ["camera", "repeat", "tile"]];
const stageOf = (step: string) => STAGES.find((s) => s.includes(step)) ?? [step];
export const RUN_IMAGES = ["tile", "photo"] as const;
export type RunImage = (typeof RUN_IMAGES)[number];

const runPath = (id: string) => `runs/${id}.json`;
export const runImagePath = (id: string, name: RunImage) => `runs/${id}-${name}.webp`;
const BUSY_MS = 330_000; // a call lasts at most 300 s (the route's maxDuration)

type Note = { code: string; level: "retake" | "check" | "info"; en: string; ar: string; values?: Record<string, unknown> };
/* the run as auto.mjs keeps it: plain data; its inner shape is the tool's */
type Run = {
  opts: { lens: boolean; f35: number | null; length: "down" | "across"; taps?: [number, number][] };
  verdict: "running" | "ready" | "check" | "retake";
  next: string | null;
  notes: Note[];
  steps: { step: string; ms: number; cpuMs: number; peakMB: number }[];
  kept: Record<string, unknown>;
  photo?: { w: number; h: number; focalPx: number; focalFrom: string };
  cards?: { card: number; pxPerCm: number }[];
  light?: { darkShare: number; darkest: number };
  camera?: { tiltDeg: number; trusted: number; cards: { card: number; printedAt: number; flat: boolean }[]; repeat: { acrossCm: number; alongCm: number; shiftCm: number } };
  repeat?: { acrossCm?: number; alongCm?: number; shiftCm?: number; match: { across?: number; along?: number } };
  draft?: { tilePx: number; tileHeightPx: number; cmPerPixel: number; shiftCm: number; color: string; source: { auto: { bands: { rows: number; cols: number } } } };
};

interface RunRecord {
  id: string;
  run: Run;
  /** the step a call is working on, and since when (ms) */
  busy: { step: string; since: number } | null;
  /** the step the run ended at, once it has */
  endedAt: string | null;
  /** a step that threw (not a turn-down: a fault), for the page to offer a retry */
  failed: { step: string; message: string } | null;
  /** each call's own time on the server, the photo's loading included */
  calls: { step: string; ms: number; at: string }[];
  tile: { NW: number; NH: number; t: number } | null;
  view: { w: number; h: number; cm: [number, number]; tileAt: [number, number] } | null;
  nudge: Nudge;
  updatedAt: string;
}

/** What the page is told: the progress, what the run said and measured, the review's numbers. Nothing of the photo itself. */
export interface RunView {
  id: string;
  steps: { name: string; state: "done" | "running" | "waiting" | "stopped"; ms?: number }[];
  next: string | null;
  busy: { step: string; since: number } | null;
  failed: { step: string; message: string } | null;
  verdict: Run["verdict"];
  notes: Note[];
  length: "down" | "across";
  /** whether the first step passed, so the run can be taken again from the second with the length the other way */
  canTurn: boolean;
  photo: { w: number; h: number; lens: "exif" | "assumed" | "given" } | null;
  cards: { count: number; trusted: number | null; smallerPct: number | null; notFlat: number[] };
  tiltDeg: number | null;
  repeat: { acrossCm: number; alongCm: number; shiftCm: number; match: { across: number | null; along: number | null }; twoWaysPct: number | null } | null;
  tile: { NW: number; NH: number; cmPerPixel: number; shiftCm: number; color: string; bands: { rows: number; cols: number } } | null;
  view: RunRecord["view"];
  nudge: Nudge;
  totalMs: number;
  calls: RunRecord["calls"];
}

function fresh(id: string): RunRecord {
  return { id, run: newRun() as Run, busy: null, endedAt: null, failed: null, calls: [], tile: null, view: null, nudge: NO_NUDGE, updatedAt: new Date().toISOString() };
}

async function save(rec: RunRecord) {
  rec.updatedAt = new Date().toISOString();
  await writeJSON(runPath(rec.id), rec, { replace: true });
}

const busyNow = (rec: RunRecord) => !!rec.busy && Date.now() - rec.busy.since < BUSY_MS;

export function viewOf(rec: RunRecord): RunView {
  const { run } = rec;
  const stopAt = rec.endedAt ? RUN_STEPS.indexOf(rec.endedAt) : -1;
  /* the steps before this one have run; a run that stopped early never ran the rest */
  const nextAt = run.next ? RUN_STEPS.indexOf(run.next) : stopAt >= 0 ? stopAt + 1 : RUN_STEPS.length;
  const msOf = (name: string) => rec.calls.filter((c) => c.step === name).at(-1)?.ms;
  const steps = RUN_STEPS.map((name, i) => {
    const state: RunView["steps"][number]["state"] =
      rec.busy && busyNow(rec) && rec.busy.step === name ? "running" : run.next === null && i === stopAt && run.verdict === "retake" && !rec.tile ? "stopped" : i < nextAt ? "done" : "waiting";
    return { name, state, ...(state === "done" || state === "stopped" ? { ms: msOf(name) } : {}) };
  });
  const cam = run.camera;
  const S = cam?.cards.map((c) => c.printedAt) ?? [];
  const rep = run.repeat;
  const camRep = cam?.repeat;
  const lens = !run.photo ? null : run.photo.focalFrom.startsWith("none") ? "assumed" : run.photo.focalFrom.startsWith("given") ? "given" : "exif";
  return {
    id: rec.id,
    steps,
    next: run.next,
    busy: busyNow(rec) ? rec.busy : null,
    failed: rec.failed,
    verdict: run.verdict,
    notes: run.notes,
    length: run.opts.length,
    canTurn: !!(run.kept as { colour?: unknown }).colour,
    photo: run.photo && lens ? { w: run.photo.w, h: run.photo.h, lens } : null,
    cards: {
      count: run.cards?.length ?? 0,
      trusted: cam ? cam.trusted : null,
      smallerPct: S.length > 1 ? +((1 - Math.min(...S) / Math.max(...S)) * 100).toFixed(1) : null,
      notFlat: cam ? cam.cards.filter((c) => !c.flat).map((c) => c.card) : [],
    },
    tiltDeg: cam ? cam.tiltDeg : null,
    repeat:
      rep && rep.acrossCm !== undefined && rep.alongCm !== undefined
        ? {
            acrossCm: rep.acrossCm,
            alongCm: rep.alongCm,
            shiftCm: rep.shiftCm ?? 0,
            match: { across: rep.match.across ?? null, along: rep.match.along ?? null },
            twoWaysPct: camRep ? +(Math.max(Math.abs(rep.acrossCm / camRep.acrossCm - 1), Math.abs(rep.alongCm / camRep.alongCm - 1)) * 100).toFixed(1) : null,
          }
        : null,
    tile:
      rec.tile && run.draft
        ? { NW: run.draft.tilePx, NH: run.draft.tileHeightPx, cmPerPixel: run.draft.cmPerPixel, shiftCm: run.draft.shiftCm, color: run.draft.color, bands: run.draft.source.auto.bands }
        : null,
    view: rec.view,
    nudge: rec.nudge,
    totalMs: rec.calls.reduce((s, c) => s + c.ms, 0),
    calls: rec.calls,
  };
}

export type RunResult = { view?: RunView; error?: string; status?: number };

export async function readRun(id: string): Promise<RunResult> {
  if (!(await readMeta(id))) return { error: "no such photo", status: 404 };
  return { view: viewOf((await readJSON<RunRecord>(runPath(id))) ?? fresh(id)) };
}

/** The run's next stage (see `STAGES`), if it has one and no other call is at it. */
export async function stepRun(id: string): Promise<RunResult> {
  const meta = await readMeta(id);
  if (!meta) return { error: "no such photo", status: 404 };
  const rec = (await readJSON<RunRecord>(runPath(id))) ?? fresh(id);
  if (!rec.run.next) return { view: viewOf(rec) };
  if (busyNow(rec)) return { view: viewOf(rec), error: "a step is running", status: 409 };
  const stage = stageOf(rec.run.next);
  rec.failed = null;
  if (stage.includes("windows")) {
    rec.busy = { step: rec.run.next, since: Date.now() };
    await save(rec);
  }
  let step = rec.run.next;
  let t0 = Date.now();
  try {
    const stored = await readBytes(meta.file);
    if (!stored) throw new Error("the photo is not in the store");
    const bytes = Buffer.from(stored);
    const ctx: { tile?: { webp: Buffer; NW: number; NH: number; t: number } } = {};
    /* each step's own time, the photo's loading in the first */
    for (;;) {
      step = rec.run.next!;
      await runStep(rec.run, bytes, ctx);
      if (ctx.tile) {
        await writeBytes(runImagePath(id, "tile"), new Uint8Array(ctx.tile.webp), { replace: true });
        const pv = await photoView(rec.run, bytes, ctx);
        await writeBytes(runImagePath(id, "photo"), new Uint8Array(pv.webp), { replace: true });
        rec.tile = { NW: ctx.tile.NW, NH: ctx.tile.NH, t: ctx.tile.t };
        rec.view = { w: pv.w, h: pv.h, cm: pv.cm as [number, number], tileAt: pv.tileAt as [number, number] };
      }
      const now = Date.now();
      rec.calls.push({ step, ms: now - t0, at: new Date(now).toISOString() });
      t0 = now;
      if (!rec.run.next) {
        rec.endedAt = step;
        break;
      }
      if (!stage.includes(rec.run.next)) break;
    }
  } catch (e) {
    rec.busy = null;
    rec.failed = { step, message: (e instanceof Error ? e.message : String(e)).slice(0, 300) };
    await save(rec);
    return { view: viewOf(rec), error: "the step failed", status: 500 };
  }
  rec.busy = null;
  await save(rec);
  return { view: viewOf(rec) };
}

/**
 * The card from four rough taps on the photo (photo px, as the run sees it:
 * turned upright), where the finder missed it: the run taken again from its
 * first step with them.
 */
export async function setTaps(id: string, taps: unknown): Promise<RunResult> {
  const meta = await readMeta(id);
  if (!meta) return { error: "no such photo", status: 404 };
  const rec = (await readJSON<RunRecord>(runPath(id))) ?? fresh(id);
  if (busyNow(rec)) return { view: viewOf(rec), error: "a step is running", status: 409 };
  const W = rec.run.photo?.w ?? Infinity;
  const H = rec.run.photo?.h ?? Infinity;
  const ok =
    Array.isArray(taps) &&
    taps.length === 4 &&
    taps.every((t) => Array.isArray(t) && t.length === 2 && t.every((v) => typeof v === "number" && Number.isFinite(v)) && t[0] >= 0 && t[1] >= 0 && t[0] <= W && t[1] <= H);
  if (!ok) return { error: "taps must be four points on the photo", status: 400 };
  const { lens, f35, length } = rec.run.opts;
  rec.run = newRun({ lens, f35, length, taps: (taps as [number, number][]).map(([x, y]) => [Math.round(x), Math.round(y)] as [number, number]) }) as Run;
  rec.calls = [];
  rec.endedAt = null;
  rec.failed = null;
  rec.tile = null;
  rec.view = null;
  await save(rec);
  return { view: viewOf(rec) };
}

/**
 * Which way the cloth's length runs in the photo, as the user says (the photo
 * can't tell): the other way, and the run is taken again from its second step.
 */
export async function setLength(id: string, length: unknown): Promise<RunResult> {
  if (length !== "down" && length !== "across") return { error: "length must be down or across", status: 400 };
  if (!(await readMeta(id))) return { error: "no such photo", status: 404 };
  const rec = (await readJSON<RunRecord>(runPath(id))) ?? fresh(id);
  if (busyNow(rec)) return { view: viewOf(rec), error: "a step is running", status: 409 };
  if (rec.run.opts.length === length) return { view: viewOf(rec) };
  if (!(rec.run.kept as { colour?: unknown }).colour) {
    /* not past the first step yet: the run simply starts with it */
    rec.run.opts.length = length;
  } else {
    rec.run = rerunFrom(rec.run, { length }) as Run;
    rec.calls = rec.calls.filter((c) => c.step === RUN_STEPS[0]);
    rec.endedAt = null;
    rec.tile = null;
    rec.view = null;
    await Promise.all(RUN_IMAGES.map((n) => remove(runImagePath(id, n)).catch(() => null)));
  }
  rec.failed = null;
  await save(rec);
  return { view: viewOf(rec) };
}

/** The user's colour nudge, kept for publishing (round 5). */
export async function setNudge(id: string, nudge: unknown): Promise<RunResult> {
  if (!(await readMeta(id))) return { error: "no such photo", status: 404 };
  const rec = await readJSON<RunRecord>(runPath(id));
  if (!rec?.tile) return { error: "there is no tile to nudge yet", status: 409 };
  rec.nudge = cleanNudge(nudge);
  await save(rec);
  return { view: viewOf(rec) };
}

/** The run's files, when its photo is deleted. */
export async function removeRun(id: string): Promise<void> {
  await Promise.all([runPath(id), ...RUN_IMAGES.map((n) => runImagePath(id, n))].map((p) => remove(p).catch(() => null)));
}

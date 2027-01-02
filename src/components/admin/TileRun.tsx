"use client";

import { useEffect, useRef, useState } from "react";
import type { PhotoMeta } from "@/lib/admin/server/photos";
import type { RunView } from "@/lib/admin/server/runs";
import { NO_NUDGE, NUDGE_TAPS, nudgeHex, nudgePixels, type Nudge } from "@/lib/admin/nudge";
import { pxPerCm } from "@/lib/fabrics/screenCm";
import { useI18n } from "@/lib/i18n/I18nProvider";
import { Note, buttonClass, useAdminWords } from "./AdminFrame";
import { call } from "./api";
import type { AdminWords } from "./words";

type Answer = { run?: RunView; error?: string };
type Length = RunView["length"];

const STEP_WORD: Record<string, keyof AdminWords> = {
  check: "stepCheck",
  lattice: "stepLattice",
  windows: "stepWindows",
  camera: "stepCamera",
  repeat: "stepRepeat",
  tile: "stepTile",
};

const quietButton =
  "btn-focus inline-flex min-h-[48px] items-center justify-center rounded-2xl border border-border bg-card px-3 text-[15px] font-semibold text-foreground disabled:opacity-50";

/**
 * A photo's tile (the phone-fabric plan, rounds 4 and 5): the automatic run,
 * a stage a call, with its progress; a photo turned down, plainly, with a
 * retake — and where no card was found, the card's four corners tapped on the
 * photo; and the review — one panel the page's width at real size, flipped
 * between the photo and the result in the same spot, with a 5 cm bar, the
 * scores, the warnings, which way the cloth's width runs, and the colour nudge.
 * Starts by itself when the page opens, and carries on from the run's last
 * step when it is opened again, or when the phone wakes or the connection
 * comes back.
 */
export function TileRun({ meta }: { meta: PhotoMeta }) {
  const w = useAdminWords();
  const { locale } = useI18n();
  const url = `/api/admin/photos/${meta.id}/run`;
  const [run, setRun] = useState<RunView | null>(null);
  const [fault, setFault] = useState<string | null>(null);
  const [inFlight, setInFlight] = useState<{ body: "step" | "length"; since: number } | null>(null);
  const [wanted, setWanted] = useState<Length | null>(null);
  const [tried, setTried] = useState<Length[]>([]);
  const [offline, setOffline] = useState(false);
  const [, tick] = useState(0);
  const waitTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  /* the run as the server has it, then on from its last step; with no answer (the phone asleep, no signal) asked again in a moment, and at once when the page shows again */
  const look = useRef(() => {});
  look.current = () => {
    if (waitTimer.current) clearTimeout(waitTimer.current);
    waitTimer.current = null;
    call<Answer>(url, "GET")
      .then((r) => {
        if (r.data.run) {
          setOffline(false);
          setRun(r.data.run);
        } else if (r.status >= 500 || r.status === 0) later();
        else setFault(r.data.error ?? w.error);
      })
      .catch(later);
  };
  const later = () => {
    setOffline(true);
    if (waitTimer.current) clearTimeout(waitTimer.current);
    waitTimer.current = setTimeout(() => look.current(), 3000);
  };
  useEffect(() => {
    look.current();
    const shown = () => document.visibilityState === "visible" && waitTimer.current && look.current();
    document.addEventListener("visibilitychange", shown);
    window.addEventListener("online", shown);
    return () => {
      document.removeEventListener("visibilitychange", shown);
      window.removeEventListener("online", shown);
      if (waitTimer.current) clearTimeout(waitTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, for this photo
  }, [url]);

  /* the running step's seconds */
  useEffect(() => {
    if (!inFlight) return;
    const t = setInterval(() => tick((n) => n + 1), 500);
    return () => clearInterval(t);
  }, [inFlight]);

  /* one call at a time: the width answer first, when there is one, then the next step */
  useEffect(() => {
    if (!run || inFlight || fault || waitTimer.current) return;
    const send = async (body: Record<string, unknown>, kind: "step" | "length") => {
      setInFlight({ body: kind, since: Date.now() });
      const r = await call<Answer>(url, "POST", body).catch(() => null);
      setInFlight(null);
      /* no answer: the page left, the phone locked, the signal gone — the server keeps the run's last step, so look again and carry on from it */
      if (!r) return later();
      if (r.status === 409) {
        /* another tab or device is at this run: look again in a moment */
        waitTimer.current = setTimeout(() => {
          waitTimer.current = null;
          call<Answer>(url, "GET").then((g) => g.data.run && setRun(g.data.run));
        }, 3000);
        return;
      }
      if (r.data.run) setRun(r.data.run);
      if (!r.ok && r.status !== 500) setFault(r.data.error ?? w.error);
    };
    if (wanted && wanted !== run.length) {
      setWanted(null);
      setTried((t) => (t.includes(run.length) ? t : [...t, run.length]));
      void send({ action: "length", length: wanted }, "length");
    } else if (run.next && !run.failed) {
      void send({ action: "step" }, "step");
    }
  }, [run, inFlight, fault, wanted, url, w.error]);

  const retry = () => {
    if (!run) return;
    setFault(null);
    setRun({ ...run, failed: null });
  };
  const askLength = (length: Length) => {
    if (!run || length === run.length) return;
    setWanted(length);
  };

  if (fault)
    return (
      <section className="mb-6">
        <h2 className="text-[18px] font-bold text-foreground">{w.tileTitle}</h2>
        <Note kind="error">{fault}</Note>
      </section>
    );
  if (!run)
    return (
      <section className="mb-6">
        <h2 className="text-[18px] font-bold text-foreground">{w.tileTitle}</h2>
        <Note>{w.loading}</Note>
      </section>
    );

  const say = (n: RunView["notes"][number]) => (locale === "ar" ? n.ar : n.en);
  const turnedDown = run.verdict === "retake" && !run.tile;
  const running = !!run.next || !!inFlight;
  const length = wanted ?? run.length;
  const firstPassed = run.canTurn;
  const codes = run.notes.map((n) => n.code);
  /* no card found: tap its corners; the repeat not found with this answer to the width question: the other one */
  const canTap = turnedDown && !running && (codes.includes("noCard") || codes.includes("tapsMissed"));
  const other: Length = length === "down" ? "across" : "down";
  /* not "plain": that is the cloth's contrast, read before either way is */
  const tryOther = turnedDown && !running && firstPassed && !tried.includes(other) && ["noRepeat", "tooShort", "repeatUnsure"].some((c) => codes.includes(c));

  return (
    <section className="mb-6" data-tile-run data-verdict={run.verdict} data-next={run.next ?? ""}>
      <h2 className="text-[18px] font-bold text-foreground">{w.tileTitle}</h2>
      {!run.tile && <p className="mt-1 text-[14px] leading-6 text-muted-foreground">{w.runLead}</p>}

      {(running || !run.tile) && (
        <ol className="mt-3 space-y-2 rounded-2xl border border-border bg-card p-3" data-run-steps>
          {run.steps.map((s) => {
            const now = inFlight?.body === "step" && run.next === s.name;
            const state = now ? "running" : s.state === "running" ? "waiting" : s.state;
            const secs = now ? (Date.now() - inFlight!.since) / 1000 : s.ms !== undefined ? s.ms / 1000 : null;
            return (
              <li key={s.name} className="flex items-center gap-2 text-[14px] leading-5" data-step={s.name} data-state={state}>
                <span aria-hidden className="inline-flex h-5 w-5 shrink-0 items-center justify-center">
                  {state === "done" ? (
                    <span className="text-emerald-600 dark:text-emerald-400">✓</span>
                  ) : state === "running" ? (
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-apricot-500 border-t-transparent" />
                  ) : state === "stopped" ? (
                    <span className="text-red-600 dark:text-red-400">✕</span>
                  ) : (
                    <span className="h-2 w-2 rounded-full bg-border" />
                  )}
                </span>
                <span className={`flex-1 ${state === "waiting" ? "text-muted-foreground" : "text-foreground"}`}>{w[STEP_WORD[s.name]]}</span>
                {secs !== null && (
                  <span className="shrink-0 tabular-nums text-[13px] text-muted-foreground">
                    <bdi dir="ltr">{secs.toFixed(1)}</bdi> {w.sec}
                  </span>
                )}
              </li>
            );
          })}
        </ol>
      )}

      {inFlight?.body === "length" && <Note>{w.measuringAgain}</Note>}
      {offline && <Note>{w.reconnecting}</Note>}

      {run.failed && (
        <>
          <Note kind="error">
            {w.stepFailed} <bdi dir="ltr">{run.failed.message}</bdi>
          </Note>
          <button type="button" onClick={retry} className={`${buttonClass} mt-3`}>
            {w.tryAgain}
          </button>
        </>
      )}

      {turnedDown && (
        <div data-turned-down>
          <Note kind="error">
            <span className="block font-semibold">{w.turnedDown}</span>
            {run.notes.filter((n) => n.level === "retake").map((n) => (
              <span key={n.code} className="mt-1 block" data-note={n.code}>
                {say(n)}
              </span>
            ))}
          </Note>
          {run.notes.filter((n) => n.level !== "retake").map((n) => (
            <Note key={n.code}>{say(n)}</Note>
          ))}
          {canTap && <CardTaps run={run} onDone={setRun} />}
          {tryOther && (
            <div className="mt-3" data-try-other>
              <Note>{w.tryOtherWay}</Note>
              <button type="button" className={`${quietButton} mt-2 w-full`} onClick={() => askLength(other)} data-length-other={other}>
                {other === "down" ? w.widthAcross : w.widthDown}
              </button>
            </div>
          )}
          <a href="/admin/add" className={`${buttonClass} mt-3`} data-retake>
            {w.retake}
          </a>
        </div>
      )}

      {/* the one tap: asked from the start, so an early answer costs nothing; a later change measures again from the second step */}
      {!(turnedDown && !firstPassed) && <WidthQuestion length={length} onPick={askLength} disabled={inFlight?.body === "length"} />}

      {run.tile && !running && <Review run={run} />}
    </section>
  );
}

/**
 * The card's four corners, tapped on the photo where the finder missed them
 * (the shop's lights greyed its squares): rough taps, each snapped on the
 * server to the nearest square, then the run again from its first step.
 */
function CardTaps({ run, onDone }: { run: RunView; onDone: (r: RunView) => void }) {
  const w = useAdminWords();
  const [taps, setTaps] = useState<[number, number][]>([]);
  const [sending, setSending] = useState(false);
  const size = run.photo;
  if (!size) return null;
  const tap = (e: React.PointerEvent<HTMLImageElement>) => {
    if (taps.length >= 4 || sending) return;
    const r = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * size.w;
    const y = ((e.clientY - r.top) / r.height) * size.h;
    setTaps([...taps, [Math.round(x), Math.round(y)]]);
  };
  const use = async () => {
    setSending(true);
    const r = await call<Answer>(`/api/admin/photos/${run.id}/run`, "POST", { action: "taps", taps }).catch(() => null);
    setSending(false);
    setTaps([]);
    if (r?.data.run) onDone(r.data.run);
  };
  return (
    <div className="mt-4" data-card-taps>
      <p className="text-[14px] leading-6 text-foreground">{w.tapLead}</p>
      <div className="relative mt-2 overflow-hidden rounded-xl border border-border" dir="ltr">
        {/* eslint-disable-next-line @next/next/no-img-element -- a private preview behind the admin's cookie */}
        <img src={`/api/admin/photos/${run.id}/preview`} alt="" draggable={false} onPointerUp={tap} className="block w-full touch-manipulation select-none" data-tap-photo />
        {taps.map(([x, y], i) => (
          <span
            key={i}
            aria-hidden
            className="pointer-events-none absolute h-6 w-6 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-apricot-500/70 shadow"
            style={{ left: `${(x / size.w) * 100}%`, top: `${(y / size.h) * 100}%` }}
            data-tap-mark
          />
        ))}
      </div>
      <p className="mt-2 text-[13px] text-muted-foreground" data-tap-count>
        {w.tapCount}: <bdi dir="ltr">{taps.length} / 4</bdi>
      </p>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <button type="button" className={quietButton} onClick={() => setTaps([])} disabled={!taps.length || sending} data-tap-clear>
          {w.tapClear}
        </button>
        <button type="button" className={buttonClass} onClick={use} disabled={taps.length !== 4 || sending} data-tap-use>
          {w.tapUse}
        </button>
      </div>
    </div>
  );
}

function WidthQuestion({ length, onPick, disabled }: { length: Length; onPick: (l: Length) => void; disabled: boolean }) {
  const w = useAdminWords();
  const option = (value: Length, label: string) => (
    <button
      type="button"
      onClick={() => onPick(value)}
      disabled={disabled}
      aria-pressed={length === value}
      data-length={value}
      className={`btn-focus inline-flex min-h-[48px] items-center justify-center rounded-2xl border px-3 text-[15px] font-semibold disabled:opacity-60 ${length === value ? "border-apricot-500 bg-apricot-500 text-white" : "border-border bg-card text-foreground"}`}
    >
      {label}
    </button>
  );
  return (
    <fieldset className="mt-4 rounded-2xl border border-border p-3" data-width-question>
      {/* floated, the legend sits inside the frame instead of across its top line (it wraps to two lines on a phone) */}
      <legend className="float-left w-full text-[15px] font-bold leading-6 text-foreground">{w.widthQuestion}</legend>
      <p className="clear-both pt-1 text-[13px] leading-5 text-muted-foreground">{w.widthHint}</p>
      {/* "down": the cloth's length runs down the photo, so its width runs across */}
      <div className="mt-2 grid grid-cols-2 gap-2">
        {option("down", w.widthAcross)}
        {option("across", w.widthDown)}
      </div>
    </fieldset>
  );
}

/** The tile with the nudge applied, as a picture's address: drawn on a canvas, each channel through a table. */
function useNudgedTile(src: string, nudge: Nudge): string | null {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [out, setOut] = useState<string | null>(null);
  const last = useRef<string | null>(null);
  useEffect(() => {
    const i = new Image();
    i.onload = () => setImg(i);
    i.src = src;
    return () => {
      i.onload = null;
    };
  }, [src]);
  useEffect(() => {
    if (!img) return;
    const c = document.createElement("canvas");
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const g = c.getContext("2d");
    if (!g) return;
    g.drawImage(img, 0, 0);
    const px = g.getImageData(0, 0, c.width, c.height);
    nudgePixels(px.data, nudge);
    g.putImageData(px, 0, 0);
    let live = true;
    c.toBlob((b) => {
      if (!b || !live) return;
      const u = URL.createObjectURL(b);
      const old = last.current;
      last.current = u;
      setOut(u);
      if (old) setTimeout(() => URL.revokeObjectURL(old), 2000);
    }, "image/png");
    return () => {
      live = false;
    };
  }, [img, nudge]);
  return out;
}

function Review({ run }: { run: RunView }) {
  const w = useAdminWords();
  const { locale } = useI18n();
  const [perCm, setPerCm] = useState<number | null>(null);
  useEffect(() => setPerCm(pxPerCm()), []);
  const [nudge, setNudge] = useState<Nudge>(run.nudge ?? NO_NUDGE);
  const [show, setShow] = useState<"photo" | "result">("photo");
  const tile = run.tile!;
  const view = run.view;
  const v = `v=${encodeURIComponent(run.calls.at(-1)?.at ?? "")}`;
  const tileUrl = useNudgedTile(`/api/admin/photos/${run.id}/run/tile?${v}`, nudge);
  const say = (n: RunView["notes"][number]) => (locale === "ar" ? n.ar : n.en);

  /* kept on the server a moment after the last tap, so quick taps are one save and never arrive out of order; one still waiting is sent if the page goes */
  const pending = useRef<Nudge | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flush = useRef(() => {});
  flush.current = () => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = null;
    const n = pending.current;
    pending.current = null;
    if (n) void call(`/api/admin/photos/${run.id}/run`, "POST", { action: "nudge", nudge: n });
  };
  useEffect(() => () => flush.current(), []);
  const change = (n: Nudge) => {
    setNudge(n);
    pending.current = n;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => flush.current(), 400);
  };

  const across = tile.NW * tile.cmPerPixel;
  const t = tile.shiftCm / across;
  const reach = `${+(t * 100).toFixed(4)}%`;
  const panelH = perCm ? Math.round(8 * perCm) : 0;
  const n1 = (x: number) => (Math.round(x * 10) / 10).toFixed(1);
  const n2 = (x: number) => x.toFixed(2);
  const signed = (x: number) => (x > 0 ? `+${x}` : `${x}`);
  const rep = run.repeat;
  const bandsPct = Math.max(Math.abs(tile.bands.rows), Math.abs(tile.bands.cols)) * 100;
  const warnings = run.notes;

  return (
    <div className="mt-5" data-review>
      <h3 className="text-[17px] font-bold text-foreground">{w.reviewTitle}</h3>
      <Note kind={run.verdict === "ready" ? "ok" : run.verdict === "check" ? "info" : "error"}>
        {run.verdict === "ready" ? w.verdictReady : run.verdict === "check" ? w.verdictCheck : w.turnedDown}
      </Note>

      {/* one panel the page's width at real size, flipped between the same cloth as photographed and as the tile lays it, in the same spot: the tile's corner is the photo's `tileAt` */}
      {perCm && (
        <div className="mt-3" data-true-size data-px-per-cm={perCm.toFixed(2)}>
          <p className="text-[13px] leading-5 text-muted-foreground">{w.trueSize}</p>
          <div role="group" aria-label={w.viewWhich} className="mt-2 grid grid-cols-2 gap-1 rounded-2xl border border-border bg-card p-1" data-view-toggle>
            {(["photo", "result"] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setShow(k)}
                aria-pressed={show === k}
                data-show={k}
                className={`btn-focus inline-flex min-h-[44px] items-center justify-center rounded-xl text-[15px] font-semibold ${show === k ? "bg-apricot-500 text-white" : "text-foreground"}`}
              >
                {k === "photo" ? w.photoLabel : w.resultLabel}
              </button>
            ))}
          </div>
          <div dir="ltr" className="mt-2">
            {show === "photo" ? (
              <div
                className="overflow-hidden rounded-xl border border-border bg-card"
                style={{
                  height: panelH,
                  backgroundImage: view ? `url("/api/admin/photos/${run.id}/run/photo?${v}")` : undefined,
                  backgroundSize: view ? `${view.cm[0] * perCm}px auto` : undefined,
                  backgroundPosition: view ? `${-view.tileAt[0] * perCm}px ${-view.tileAt[1] * perCm}px` : undefined,
                  backgroundRepeat: "no-repeat",
                }}
                role="img"
                aria-label={w.photoLabel}
                data-photo-panel
              />
            ) : (
              <div className="relative overflow-hidden rounded-xl border border-border" style={{ height: panelH, backgroundColor: nudgeHex(tile.color, nudge) }} role="img" aria-label={w.resultLabel} data-tile-panel>
                {tileUrl && (
                  <div
                    aria-hidden
                    style={{
                      position: "absolute",
                      left: 0,
                      top: 0,
                      width: "100%",
                      height: "100%",
                      boxSizing: "content-box",
                      marginTop: `-${reach}`,
                      paddingBottom: reach,
                      backgroundImage: `url("${tileUrl}")`,
                      backgroundSize: `${across * perCm}px auto`,
                      backgroundRepeat: "repeat",
                      transform: `skewY(${+((Math.atan2(tile.shiftCm, across) * 180) / Math.PI).toFixed(6)}deg)`,
                      transformOrigin: "0 0",
                    }}
                  />
                )}
              </div>
            )}
          </div>
          <div className="mt-2 inline-block rounded-xl bg-card px-3 py-2" data-five-cm>
            <div className="h-2 rounded-full bg-foreground" style={{ width: `${5 * perCm}px` }} />
            <div className="mt-1 text-[13px] font-semibold text-foreground">
              5 {w.cm}
            </div>
          </div>
        </div>
      )}

      <h3 className="mt-5 text-[16px] font-bold text-foreground">{w.scores}</h3>
      <dl className="mt-2 divide-y divide-border rounded-2xl border border-border bg-card px-4" data-scores>
        {rep && (
          <Row label={w.repeatSize}>
            <bdi dir="ltr">
              {n2(rep.acrossCm)} × {n2(rep.alongCm)}
            </bdi>{" "}
            {w.cm}
            {" · "}
            {w.shiftWord} <bdi dir="ltr">{n2(rep.shiftCm)}</bdi> {w.cm}
            <span className="mt-0.5 block text-[12px] font-normal leading-5 text-muted-foreground" data-size-if-flat>
              {w.sizeIfFlat}
            </span>
          </Row>
        )}
        {rep && (
          <Row label={w.match}>
            {w.acrossWord} <bdi dir="ltr">{rep.match.across ?? "—"}%</bdi> · {w.alongWord} <bdi dir="ltr">{rep.match.along ?? "—"}%</bdi>
          </Row>
        )}
        {rep?.twoWaysPct !== null && rep?.twoWaysPct !== undefined && (
          <Row label={w.twoWays}>
            {w.agreeWithin} <bdi dir="ltr">{n1(rep.twoWaysPct)}%</bdi>
          </Row>
        )}
        <Row label={w.cardsLabel}>
          {run.cards.count === 1 ? w.oneCard : `${run.cards.count}`}
          {run.cards.count > 1 && run.cards.trusted && (
            <>
              {" · "}
              {w.cardTrusted} {run.cards.trusted}
              {run.cards.smallerPct ? (
                <>
                  {locale === "ar" ? "، " : ", "}
                  {w.cardSmaller} <bdi dir="ltr">{n1(run.cards.smallerPct)}%</bdi>
                </>
              ) : null}
            </>
          )}
          {run.cards.notFlat.length > 0 && (
            <>
              {" · "}
              {w.notFlatWord} {run.cards.notFlat.join(", ")}
            </>
          )}
        </Row>
        {run.tiltDeg !== null && (
          <Row label={w.tilt}>
            <bdi dir="ltr">{n1(run.tiltDeg)}°</bdi>
          </Row>
        )}
        {run.photo && <Row label={w.lens}>{run.photo.lens === "exif" ? w.lensFromPhoto : run.photo.lens === "given" ? w.lensGiven : w.lensAssumed}</Row>}
        <Row label={w.bandsLabel}>
          <bdi dir="ltr">{n1(bandsPct)}%</bdi> ({w.bandsLimit} <bdi dir="ltr">3%</bdi>)
        </Row>
        <Row label={w.tileSize}>
          <bdi dir="ltr">
            {tile.NW} × {tile.NH} px
          </bdi>
        </Row>
        <Row label={w.serverTime}>
          <bdi dir="ltr">{n1(run.totalMs / 1000)}</bdi> {w.sec}
        </Row>
      </dl>

      {warnings.length > 0 && (
        <>
          <h3 className="mt-5 text-[16px] font-bold text-foreground">{w.warnings}</h3>
          {warnings.map((n) => (
            <Note key={n.code} kind={n.level === "retake" ? "error" : "info"}>
              <span data-note={n.code}>{say(n)}</span>
            </Note>
          ))}
        </>
      )}

      <h3 className="mt-5 text-[16px] font-bold text-foreground">{w.colourTitle}</h3>
      <Note>{w.colourReminder}</Note>
      <div className="mt-3 flex items-center justify-center gap-4" data-colour>
        <Swatch hex={tile.color} label={w.autoColour} />
        <span aria-hidden className="text-muted-foreground">
          {locale === "ar" ? "←" : "→"}
        </span>
        <Swatch hex={nudgeHex(tile.color, nudge)} label={w.yourColour} />
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button type="button" className={quietButton} onClick={() => change({ ...nudge, warm: nudge.warm - 1 })} disabled={nudge.warm <= -NUDGE_TAPS} data-nudge="cooler">
          {w.cooler}
        </button>
        <button type="button" className={quietButton} onClick={() => change({ ...nudge, warm: nudge.warm + 1 })} disabled={nudge.warm >= NUDGE_TAPS} data-nudge="warmer">
          {w.warmer}
        </button>
        <button type="button" className={quietButton} onClick={() => change({ ...nudge, light: nudge.light - 1 })} disabled={nudge.light <= -NUDGE_TAPS} data-nudge="darker">
          {w.darker}
        </button>
        <button type="button" className={quietButton} onClick={() => change({ ...nudge, light: nudge.light + 1 })} disabled={nudge.light >= NUDGE_TAPS} data-nudge="lighter">
          {w.lighter}
        </button>
      </div>
      <p className="mt-2 text-center text-[13px] text-muted-foreground" data-nudge-state>
        {w.warmth} <bdi dir="ltr">{signed(nudge.warm)}</bdi> · {w.lightness} <bdi dir="ltr">{signed(nudge.light)}</bdi>
      </p>
      <p className="mt-1 text-center text-[12px] leading-5 text-muted-foreground">{w.nudgeNote}</p>
      {(nudge.warm !== 0 || nudge.light !== 0) && (
        <button type="button" className={`${quietButton} mt-2 w-full`} onClick={() => change(NO_NUDGE)} data-nudge-reset>
          {w.resetColour}
        </button>
      )}

      <a href="/admin/add" className={`${quietButton} mt-5 w-full`} data-retake>
        {w.retake}
      </a>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 py-2.5">
      <dt className="shrink-0 text-[14px] text-muted-foreground">{label}</dt>
      <dd className="text-end text-[14px] font-semibold text-foreground">{children}</dd>
    </div>
  );
}

function Swatch({ hex, label }: { hex: string; label: string }) {
  return (
    <figure className="text-center">
      <div className="mx-auto h-14 w-14 rounded-xl border border-border" style={{ backgroundColor: hex }} />
      <figcaption className="mt-1 text-[12px] text-muted-foreground">{label}</figcaption>
      <bdi dir="ltr" className="block text-[12px] font-semibold text-foreground">
        {hex}
      </bdi>
    </figure>
  );
}

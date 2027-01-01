"use client";

import { useEffect, useRef, useState } from "react";
import { badge, markMoment, resetProbe, snapshot, startProbe } from "@/lib/diag/probe";
import { formatReport } from "@/lib/diag/report";
import { DIAG_KEY } from "@/lib/diag/flag";
import { readSharp3, setSharp3 } from "@/lib/visualizer/sharp3";

/** The build, as Vercel names it — its commit — or "local". */
const BUILD = process.env.NEXT_PUBLIC_BUILD_ID || "local";

/*
  The diagnostic mode's panel (2026-12-30) — see `lib/diag/flag.ts`. A small
  badge at the top of the screen with the last redraw's time — in the
  browser's top layer where it has one (2026-12-31), so nothing covers it: not
  the visualizer, not Vercel's round button on a preview, not a full screen;
  between the visualizer's two top buttons, clear of both. Tapped, the
  report, a button to copy it, one to mark a moment ("it looks wrong now"),
  one to count again, and one to turn the mode off. In English: it is for
  reading back, not for visitors. Only ever loaded with the mode on.
*/
export default function DiagPanel() {
  const [open, setOpen] = useState(false);
  const [b, setB] = useState(() => ({ redraw: null as number | null, slow: 0, taps: 0, errors: 0 }));
  const [report, setReport] = useState("");
  const [copied, setCopied] = useState<"" | "yes" | "select">("");
  /* the phone's sharp picture at 3× the screen's pixels, zoom to 4× — or 2×, to 3× (2027-01-01) */
  const [sharp3, setSharp3Now] = useState(false);
  useEffect(() => setSharp3Now(readSharp3()), []);
  const pre = useRef<HTMLPreElement | null>(null);
  const root = useRef<HTMLDivElement | null>(null);

  /* over everything: shown again after a full screen begins or ends, the newest in the top layer being the one on top */
  useEffect(() => {
    const el = root.current;
    if (!el || typeof el.showPopover !== "function") return;
    const lift = () => {
      try {
        if (el.matches(":popover-open")) el.hidePopover();
        el.showPopover();
      } catch {
        /* no top layer here: its z-index alone */
      }
    };
    lift();
    document.addEventListener("fullscreenchange", lift);
    document.addEventListener("webkitfullscreenchange", lift);
    return () => {
      document.removeEventListener("fullscreenchange", lift);
      document.removeEventListener("webkitfullscreenchange", lift);
    };
  }, []);
  useEffect(() => {
    startProbe();
    const id = setInterval(() => setB(badge()), 1000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    if (!open) return;
    const read = () => setReport(formatReport(snapshot(BUILD)));
    read();
    const id = setInterval(read, 2000);
    return () => clearInterval(id);
  }, [open]);

  const copy = async () => {
    const text = formatReport(snapshot(BUILD));
    setReport(text);
    try {
      await navigator.clipboard.writeText(text);
      setCopied("yes");
    } catch {
      /* no clipboard here: the report selected, to copy by hand */
      const sel = window.getSelection();
      if (pre.current && sel) {
        const range = document.createRange();
        range.selectNodeContents(pre.current);
        sel.removeAllRanges();
        sel.addRange(range);
      }
      setCopied("select");
    }
    setTimeout(() => setCopied(""), 2500);
  };
  const off = () => {
    try {
      localStorage.removeItem(DIAG_KEY);
    } catch {
      /* storage closed: it was never kept, so it ends with the page */
    }
    location.reload();
  };

  const button = "h-11 rounded-full border border-white/25 px-4 text-[14px] font-semibold text-white active:bg-white/20";
  return (
    <div
      ref={root}
      popover="manual"
      dir="ltr"
      data-diag=""
      className="pointer-events-none fixed inset-x-0 bottom-auto top-0 z-[2147483647] m-0 flex h-auto w-full max-w-none flex-col items-center overflow-visible border-0 bg-transparent p-0 font-mono"
    >
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="pointer-events-auto mt-[max(2px,env(safe-area-inset-top))] flex max-w-[50vw] flex-col items-center rounded-[12px] bg-black/85 px-2.5 py-1 text-[11px] leading-4 text-white shadow-lift ring-1 ring-white/40"
        aria-label="Diagnostic report"
      >
        {/* two short lines, not one long one: narrow enough for the gap between the visualizer's top buttons */}
        <span className="max-w-full truncate">
          diag {b.redraw === null ? "–" : `${b.redraw}ms`} · {b.slow} slow
        </span>
        {b.taps || b.errors ? (
          <span className="max-w-full truncate">
            {[b.taps ? `${b.taps} tap${b.taps === 1 ? "" : "s"}` : "", b.errors ? `${b.errors} err` : ""].filter(Boolean).join(" · ")}
          </span>
        ) : null}
      </button>
      {open && (
        <div className="pointer-events-auto fixed inset-x-2 bottom-2 flex max-h-[70dvh] flex-col gap-2 rounded-2xl bg-black/90 p-3 text-white shadow-lift">
          <pre ref={pre} className="min-h-0 flex-1 select-text overflow-auto whitespace-pre-wrap break-words text-[11px] leading-[15px]">
            {report}
          </pre>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={copy} className={button}>
              {copied === "yes" ? "Copied" : copied === "select" ? "Selected — copy it" : "Copy report"}
            </button>
            <button type="button" onClick={markMoment} className={button}>
              Mark
            </button>
            <button
              type="button"
              onClick={() => {
                setSharp3(!sharp3);
                setSharp3Now(!sharp3);
              }}
              className={button}
              aria-pressed={sharp3}
            >
              {sharp3 ? "Sharp 3× · zoom 4× (on)" : "Sharp 2× · zoom 3×"}
            </button>
            <button
              type="button"
              onClick={() => {
                resetProbe();
                setReport(formatReport(snapshot(BUILD)));
              }}
              className={button}
            >
              Reset
            </button>
            <button type="button" onClick={() => setOpen(false)} className={button}>
              Close
            </button>
            <button type="button" onClick={off} className={button}>
              Turn off
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

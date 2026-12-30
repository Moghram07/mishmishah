"use client";

import { useEffect, useRef, useState } from "react";
import { badge, markMoment, resetProbe, snapshot, startProbe } from "@/lib/diag/probe";
import { formatReport } from "@/lib/diag/report";
import { DIAG_KEY } from "@/lib/diag/flag";

/** The build, as Vercel names it — its commit — or "local". */
const BUILD = process.env.NEXT_PUBLIC_BUILD_ID || "local";

/*
  The diagnostic mode's panel (2026-12-30) — see `lib/diag/flag.ts`. A small
  badge at the top of the screen with the last redraw's time; tapped, the
  report, a button to copy it, one to mark a moment ("it looks wrong now"),
  one to count again, and one to turn the mode off. In English: it is for
  reading back, not for visitors. Only ever loaded with the mode on.
*/
export default function DiagPanel() {
  const [open, setOpen] = useState(false);
  const [b, setB] = useState(() => ({ redraw: null as number | null, slow: 0, taps: 0, errors: 0 }));
  const [report, setReport] = useState("");
  const [copied, setCopied] = useState<"" | "yes" | "select">("");
  const pre = useRef<HTMLPreElement | null>(null);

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
      sessionStorage.removeItem(DIAG_KEY);
    } catch {
      /* storage closed: the mode ends with the tab anyway */
    }
    location.reload();
  };

  const button = "h-11 rounded-full border border-white/25 px-4 text-[14px] font-semibold text-white active:bg-white/20";
  return (
    <div dir="ltr" data-diag="" className="pointer-events-none fixed inset-x-0 top-0 z-[2147483000] flex flex-col items-center font-mono">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="pointer-events-auto mt-[max(2px,env(safe-area-inset-top))] rounded-full bg-black/75 px-3 py-1 text-[11px] leading-4 text-white"
        aria-label="Diagnostic report"
      >
        diag · {b.redraw === null ? "–" : `${b.redraw} ms`} · {b.slow} slow{b.taps ? ` · ${b.taps} taps` : ""}
        {b.errors ? ` · ${b.errors} err` : ""}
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

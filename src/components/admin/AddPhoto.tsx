"use client";

import { useState } from "react";
import { uploadPresigned } from "@vercel/blob/client";
import type { PhotoMeta } from "@/lib/admin/server/photos";
import type { StoreMode } from "@/lib/admin/server/store";
import { findLocation, scrubLocation, storedSize } from "@/lib/admin/stripLocation";
import { formatOf } from "@/lib/lab/photoInfo";
import { Note, buttonClass, useAdminWords } from "./AdminFrame";
import { call } from "./api";
import { PhotoFacts } from "./PhotoFacts";

const MAX_BYTES = 40 * 1024 * 1024;

type State =
  | { step: "idle" }
  | { step: "reading" | "checking" }
  | { step: "uploading"; pct: number }
  | { step: "done"; meta: PhotoMeta }
  | { step: "error"; text: string };

/** Local testing only: the signed upload address on this machine, with progress (fetch has none for uploads). */
function putLocal(url: string, body: Blob, type: string, onPct: (n: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open("PUT", url);
    x.setRequestHeader("Content-Type", type);
    x.upload.onprogress = (e) => e.lengthComputable && onPct(Math.round((e.loaded / e.total) * 100));
    x.onload = () => (x.status >= 200 && x.status < 300 ? resolve() : reject(new Error(`HTTP ${x.status}`)));
    x.onerror = () => reject(new Error("network"));
    x.send(body);
  });
}

/**
 * A shop photo, added from the phone:
 *  1. read at full size (nothing is redrawn or shrunk: the file's own bytes);
 *  2. its location taken out here, before it leaves the phone, by blanking
 *     those fields in place: the picture's bytes are not touched, and the
 *     file keeps its length;
 *  3. sent straight to private storage under a new random name;
 *  4. checked again on the server (anything left is taken out and the
 *     original replaced), and described: its size against the camera's.
 */
export function AddPhoto({ mode }: { mode: StoreMode }) {
  const w = useAdminWords();
  const [state, setState] = useState<State>({ step: "idle" });

  const go = async (via: "photos" | "files", file: File | undefined) => {
    if (!file) return;
    setState({ step: "reading" });
    try {
      if (file.size > MAX_BYTES) return setState({ step: "error", text: w.tooBig });
      const original = new Uint8Array(await file.arrayBuffer());
      const kind = formatOf(original);
      if (kind !== "jpeg" && kind !== "heic") return setState({ step: "error", text: w.notPhoto });
      /* said at once, before any upload: the run can't read HEIC (round 5) — the camera set to Most Compatible takes JPEG */
      if (kind === "heic") return setState({ step: "error", text: w.heicPicked });
      const size = storedSize(original);
      let body: Blob = file;
      let removed: string[] = [];
      try {
        const clean = scrubLocation(original);
        if (clean.removed.length) {
          removed = clean.removed;
          body = new Blob([clean.bytes as BlobPart]);
        }
        if (findLocation(clean.bytes).length) removed = []; // the server takes out the rest, and replaces the original
      } catch {
        /* left to the server, which takes it out after upload and replaces the original, or deletes the photo */
      }
      const type = kind === "jpeg" ? "image/jpeg" : "image/heic";
      const pathname = `photos/${crypto.randomUUID()}.${kind === "jpeg" ? "jpg" : "heic"}`;
      setState({ step: "uploading", pct: 0 });
      const onPct = (pct: number) => setState({ step: "uploading", pct });
      if (mode === "blob") {
        await uploadPresigned(pathname, body, {
          access: "private",
          handleUploadUrl: "/api/admin/upload",
          contentType: type,
          onUploadProgress: ({ percentage }) => onPct(Math.round(percentage)),
        });
      } else {
        const start = await call<{ url: string }>("/api/admin/upload", "POST", { type: "local.start", pathname });
        if (!start.ok) throw new Error(start.data.error ?? `HTTP ${start.status}`);
        await putLocal(start.data.url, body, type, onPct);
      }
      setState({ step: "checking" });
      const done = await call<{ meta: PhotoMeta }>("/api/admin/photos/finish", "POST", {
        pathname,
        removedInBrowser: removed,
        picked: { bytes: file.size, width: size?.width, height: size?.height, name: file.name, via },
      });
      if (done.status === 422) return setState({ step: "error", text: w.cantStrip });
      if (!done.ok) throw new Error(done.data.error ?? `HTTP ${done.status}`);
      setState({ step: "done", meta: done.data.meta });
    } catch (e) {
      setState({ step: "error", text: `${w.uploadFailed} ${e instanceof Error ? e.message : ""}`.trim() });
    }
  };

  const busy = state.step === "reading" || state.step === "uploading" || state.step === "checking";
  const pick = (via: "photos" | "files", label: string, hint?: string) => (
    <label
      className={`btn-focus flex min-h-[56px] cursor-pointer flex-col items-center justify-center rounded-2xl border border-border bg-card px-4 py-3 text-center text-[15px] font-semibold text-foreground shadow-soft ${busy || mode === "none" ? "pointer-events-none opacity-50" : ""}`}
    >
      {label}
      {hint && <span className="mt-0.5 text-[12px] font-normal text-muted-foreground">{hint}</span>}
      <input
        type="file"
        className="sr-only"
        disabled={busy || mode === "none"}
        data-admin-pick={via}
        {...(via === "photos" ? { accept: "image/*" } : {})}
        onChange={(e) => {
          void go(via, e.target.files?.[0]);
          e.target.value = "";
        }}
      />
    </label>
  );

  return (
    <section>
      <h1 className="text-[22px] font-bold text-foreground">{w.addTitle}</h1>
      <p className="mt-2 text-[14px] leading-6 text-muted-foreground">{w.addLead}</p>
      {mode === "none" && <Note kind="error">{w.noStore}</Note>}
      {mode === "local" && <Note>{w.localStore}</Note>}
      {state.step !== "done" && (
        <div className="mt-4 grid grid-cols-2 gap-3">
          {pick("photos", w.fromPhotos)}
          {pick("files", w.fromFiles, w.filesHint)}
        </div>
      )}
      {state.step === "reading" && <Note>{w.reading}</Note>}
      {state.step === "uploading" && (
        <div className="mt-4" role="status" aria-live="polite">
          <p className="text-[14px] text-muted-foreground">
            {w.uploading} <bdi dir="ltr">{state.pct}%</bdi>
          </p>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-apricot-500 transition-[width]" style={{ width: `${state.pct}%` }} />
          </div>
        </div>
      )}
      {state.step === "checking" && <Note>{w.checking}</Note>}
      {state.step === "error" && <Note kind="error">{state.text}</Note>}
      {state.step === "done" && (
        <div data-admin-done>
          <Note kind="ok">{w.uploaded}</Note>
          <PhotoFacts meta={state.meta} />
          <div className="mt-4 grid grid-cols-2 gap-3">
            <a href={`/admin/photos/${state.meta.id}`} className={buttonClass}>
              {w.openPhoto}
            </a>
            <button
              type="button"
              onClick={() => setState({ step: "idle" })}
              className="btn-focus inline-flex min-h-[48px] items-center justify-center rounded-2xl border border-border bg-card px-4 text-[15px] font-semibold text-foreground"
            >
              {w.addAnother}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

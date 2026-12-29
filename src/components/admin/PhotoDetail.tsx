"use client";

import { useState } from "react";
import type { PhotoMeta } from "@/lib/admin/server/photos";
import { Note, useAdminWords } from "./AdminFrame";
import { call } from "./api";
import { PhotoFacts } from "./PhotoFacts";
import { TileRun } from "./TileRun";

/** One photo: its tile (the run, then the review), the preview, the facts, the original (opened only with the session), and delete. */
export function PhotoDetail({ meta }: { meta: PhotoMeta }) {
  const w = useAdminWords();
  const [err, setErr] = useState(false);
  const del = async () => {
    if (!window.confirm(w.confirmDelete)) return;
    const r = await call(`/api/admin/photos/${meta.id}`, "DELETE");
    if (r.ok) window.location.assign("/admin");
    else setErr(true);
  };
  return (
    <section>
      <TileRun meta={meta} />
      {meta.preview ? (
        // eslint-disable-next-line @next/next/no-img-element -- private: served by the admin's own route
        <img src={`/api/admin/photos/${meta.id}/preview`} alt="" className="w-full rounded-2xl border border-border bg-card" />
      ) : (
        <Note>{w.noPreview}</Note>
      )}
      <PhotoFacts meta={meta} />
      <div className="mt-4 grid grid-cols-2 gap-3">
        <a
          href={`/api/admin/photos/${meta.id}/file`}
          target="_blank"
          rel="noopener noreferrer"
          className="btn-focus inline-flex min-h-[48px] items-center justify-center rounded-2xl border border-border bg-card px-4 text-[15px] font-semibold text-foreground"
        >
          {w.openOriginal}
        </a>
        <button
          type="button"
          onClick={del}
          className="btn-focus inline-flex min-h-[48px] items-center justify-center rounded-2xl border border-red-300 bg-card px-4 text-[15px] font-semibold text-red-700 dark:border-red-900 dark:text-red-300"
        >
          {w.deletePhoto}
        </button>
      </div>
      {err && <Note kind="error">{w.error}</Note>}
    </section>
  );
}

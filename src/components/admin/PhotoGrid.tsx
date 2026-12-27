"use client";

import { useI18n } from "@/lib/i18n/I18nProvider";
import type { PhotoMeta } from "@/lib/admin/server/photos";
import type { StoreMode } from "@/lib/admin/server/store";
import { Note, buttonClass, useAdminWords } from "./AdminFrame";
import { when } from "./api";

/** The photos, newest first: a preview each (served only to a signed-in admin), its size and when it came. */
export function PhotoGrid({ photos, mode }: { photos: PhotoMeta[]; mode: StoreMode }) {
  const w = useAdminWords();
  const { locale } = useI18n();
  return (
    <section>
      <h1 className="text-[22px] font-bold text-foreground">{w.photos}</h1>
      {mode === "none" && <Note kind="error">{w.noStore}</Note>}
      {mode === "local" && <Note>{w.localStore}</Note>}
      {photos.length === 0 ? (
        <>
          <Note>{w.noPhotos}</Note>
          {mode !== "none" && (
            <a href="/admin/add" className={`${buttonClass} mt-4`}>
              {w.add}
            </a>
          )}
        </>
      ) : (
        <ul className="mt-4 grid grid-cols-2 gap-3">
          {photos.map((p) => (
            <li key={p.id}>
              <a href={`/admin/photos/${p.id}`} className="btn-focus block overflow-hidden rounded-2xl border border-border bg-card" data-photo-card>
                {p.preview ? (
                  // eslint-disable-next-line @next/next/no-img-element -- private: served by the admin's own route, never through the image optimiser
                  <img src={`/api/admin/photos/${p.id}/preview`} alt="" className="aspect-square w-full object-cover" loading="lazy" />
                ) : (
                  <div className="flex aspect-square w-full items-center justify-center p-3 text-center text-[12px] text-muted-foreground">{w.noPreview}</div>
                )}
                <div className="px-3 py-2 text-[12px] leading-5">
                  <bdi dir="ltr" className="block font-semibold text-foreground">
                    {p.width && p.height ? `${((p.width * p.height) / 1e6).toFixed(1)} MP · ${p.format.toUpperCase()}` : p.format.toUpperCase()}
                  </bdi>
                  <span className="block text-muted-foreground">{when(p.uploadedAt, locale)}</span>
                </div>
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

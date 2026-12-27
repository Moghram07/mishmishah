"use client";

import { useI18n } from "@/lib/i18n/I18nProvider";
import type { PhotoMeta } from "@/lib/admin/server/photos";
import { useAdminWords } from "./AdminFrame";
import { when } from "./api";

const mb = (n: number) => `${(n / 1024 / 1024).toFixed(2)} MB`;
const same = (a: [number, number], b: [number, number]) => (a[0] === b[0] && a[1] === b[1]) || (a[0] === b[1] && a[1] === b[0]);

/**
 * Whether the photo arrived whole: its pixels against the size the camera
 * recorded and against the file picked, its bytes against the file picked;
 * and its lens data, colour profile and what was done about its location.
 */
export function fullSizeVerdict(m: Pick<PhotoMeta, "width" | "height" | "exifWidth" | "exifHeight" | "picked">) {
  if (!m.width || !m.height) return { full: null as boolean | null, asPicked: null as boolean | null };
  const stored: [number, number] = [m.width, m.height];
  const full = m.exifWidth && m.exifHeight ? same(stored, [m.exifWidth, m.exifHeight]) || stored[0] * stored[1] > m.exifWidth * m.exifHeight : null;
  const asPicked = m.picked?.width && m.picked?.height ? same(stored, [m.picked.width, m.picked.height]) : null;
  return { full, asPicked };
}

export function PhotoFacts({ meta }: { meta: PhotoMeta }) {
  const w = useAdminWords();
  const { locale } = useI18n();
  const { full, asPicked } = fullSizeVerdict(meta);
  const mp = meta.width && meta.height ? ((meta.width * meta.height) / 1e6).toFixed(1) : null;
  const loc = meta.location;
  const rows: [string, React.ReactNode, ("ok" | "warn")?][] = [
    [
      w.pixels,
      <>
        <bdi dir="ltr">{meta.width && meta.height ? `${meta.width} × ${meta.height} px · ${mp} MP` : "—"}</bdi>
        <span className="block text-[13px]">{full === null ? w.noCameraSize : full ? w.fullSize : w.smaller}</span>
        {asPicked && <span className="block text-[13px] text-muted-foreground">{w.sameAsPicked}</span>}
      </>,
      full === false ? "warn" : full ? "ok" : undefined,
    ],
    [
      w.cameraSize,
      <bdi dir="ltr" key="c">{meta.exifWidth && meta.exifHeight ? `${meta.exifWidth} × ${meta.exifHeight} px` : "—"}</bdi>,
    ],
    [
      w.fileSize,
      <>
        <bdi dir="ltr">{mb(meta.bytes)}</bdi>
        {meta.picked?.bytes === meta.bytes && <span className="block text-[13px] text-muted-foreground">{w.sameAsPicked}</span>}
      </>,
    ],
    [w.format, meta.format.toUpperCase()],
    [w.lens, meta.focal35 ? <bdi dir="ltr" key="l">{`${meta.focal35} mm (35 mm)${meta.model ? ` · ${meta.model}` : ""}`}</bdi> : w.lensNone],
    [w.profile, meta.profile ?? w.profileNone],
    [w.taken, meta.taken ? <bdi dir="ltr" key="t">{meta.taken}</bdi> : "—"],
    [
      w.location,
      <>
        {loc.removedIn === "browser" ? w.removedBrowser : loc.removedIn === "server" ? w.removedServer : w.locationNone}
        {loc.what.length > 0 && <span className="block text-[12px] text-muted-foreground"><bdi dir="ltr">{loc.what.join(", ")}</bdi></span>}
      </>,
      "ok",
    ],
    [w.uploadedAt, when(meta.uploadedAt, locale)],
    ...(meta.storeUrl
      ? ([
          [
            w.storeAddress,
            <>
              <bdi dir="ltr" className="block break-all text-[12px] leading-5" data-store-url>
                {meta.storeUrl}
              </bdi>
              <span className="mt-1 block text-[12px] text-muted-foreground">{w.storeAddressNote}</span>
            </>,
          ],
        ] as [string, React.ReactNode][])
      : []),
  ];
  return (
    <dl className="mt-3 divide-y divide-border rounded-2xl border border-border bg-card text-[14px]" data-photo-facts>
      {rows.map(([k, v, tone]) => (
        <div key={k} className="grid grid-cols-[8.5rem_1fr] gap-3 px-4 py-2.5">
          <dt className="text-muted-foreground">{k}</dt>
          <dd className={tone === "warn" ? "font-semibold text-red-700 dark:text-red-300" : tone === "ok" ? "text-emerald-800 dark:text-emerald-300" : "text-foreground"}>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

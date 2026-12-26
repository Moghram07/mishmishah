"use client";

import { useState } from "react";
import { useI18n } from "@/lib/i18n/I18nProvider";
import { cameraFit, readPhotoInfo, type PhotoInfo } from "@/lib/lab/photoInfo";

/*
  The upload test: pick a photo two ways — from Photos, and from Files — and
  see what reached the page. The file is read here, in the browser, and never
  leaves the phone.
*/

const WORDS = {
  ar: {
    title: "اختبار رفع الصورة",
    lead: "اختر صورة القماش مرتين: من الصور، ثم من الملفات. تُقرأ الصورة هنا في المتصفح ولا تُرسل إلى أي مكان.",
    photos: "من الصور",
    files: "من الملفات",
    filesHint: "اختر «اختيار ملف» ثم الصورة",
    file: "الملف",
    type: "النوع",
    size: "حجم الملف",
    pixels: "أبعاد الصورة",
    recorded: "الأبعاد كما صوّرتها الكاميرا",
    camera: "الجهاز",
    lens: "العدسة",
    focal: "البعد البؤري",
    focal35: "المكافئ لـ 35 مم",
    turn: "الاتجاه",
    taken: "وقت التصوير",
    location: "الموقع",
    kept: "باقٍ في الصورة",
    removed: "حُذف",
    profile: "ملف الألوان",
    none: "لا يوجد",
    noExif: "لم تصل أي بيانات من الكاميرا",
    fitOk: "تكفي لمطابقة الكاميرا",
    fitNo: "لا تكفي لمطابقة الكاميرا",
    fitWhy: "تحتاج المطابقة البعد البؤري المكافئ لـ 35 مم، والصورة بحجمها الكامل.",
    unreadable: "لم يستطع المتصفح فتح الصورة",
  },
  en: {
    title: "Photo upload test",
    lead: "Pick the fabric photo twice: from Photos, then from Files. It is read here, in the browser, and sent nowhere.",
    photos: "From Photos",
    files: "From Files",
    filesHint: "Choose “Choose File”, then the photo",
    file: "File",
    type: "Type",
    size: "File size",
    pixels: "Picture size",
    recorded: "Size the camera took",
    camera: "Camera",
    lens: "Lens",
    focal: "Focal length",
    focal35: "35 mm equivalent",
    turn: "Orientation",
    taken: "Taken",
    location: "Location",
    kept: "left in the photo",
    removed: "removed",
    profile: "Colour profile",
    none: "none",
    noExif: "No camera data reached the page",
    fitOk: "Enough for the camera fit",
    fitNo: "Not enough for the camera fit",
    fitWhy: "The fit needs the 35 mm focal length and the photo at its full size.",
    unreadable: "The browser could not open the picture",
  },
} as const;

interface Result {
  route: "photos" | "files";
  name: string;
  mime: string;
  bytes: number;
  info: PhotoInfo;
  width: number | null;
  height: number | null;
}

export function PhotoLab() {
  const { locale } = useI18n();
  const w = WORDS[locale];
  const [results, setResults] = useState<Result[]>([]);

  const read = async (route: Result["route"], file: File | undefined) => {
    if (!file) return;
    const info = readPhotoInfo(await file.arrayBuffer());
    let width: number | null = null, height: number | null = null;
    try {
      const bmp = await createImageBitmap(file);
      width = bmp.width;
      height = bmp.height;
      bmp.close();
    } catch {
      /* not a picture this browser opens (a HEIC elsewhere than Safari, say) */
    }
    setResults((r) => [{ route, name: file.name, mime: file.type || "?", bytes: file.size, info, width, height }, ...r.filter((x) => x.route !== route)]);
  };

  const pick = (route: Result["route"], label: string, hint?: string) => (
    <label className="btn-focus flex min-h-[44px] cursor-pointer flex-col items-center justify-center rounded-2xl border border-border bg-card px-4 py-3 text-center text-[15px] font-semibold text-foreground shadow-soft">
      {label}
      {hint && <span className="mt-0.5 text-[12px] font-normal text-muted-foreground">{hint}</span>}
      <input
        type="file"
        className="sr-only"
        {...(route === "photos" ? { accept: "image/*" } : {})}
        onChange={(e) => {
          void read(route, e.target.files?.[0]);
          e.target.value = "";
        }}
      />
    </label>
  );

  return (
    <div className="mx-auto max-w-xl px-4 pb-16 pt-6">
      <h1 className="text-[22px] font-bold text-foreground">{w.title}</h1>
      <p className="mt-2 text-[14px] leading-6 text-muted-foreground">{w.lead}</p>
      <div className="mt-4 grid grid-cols-2 gap-3">
        {pick("photos", w.photos)}
        {pick("files", w.files, w.filesHint)}
      </div>
      {results.map((r) => (
        <ResultCard key={r.route} r={r} w={w} />
      ))}
    </div>
  );
}

function ResultCard({ r, w }: { r: Result; w: (typeof WORDS)[keyof typeof WORDS] }) {
  const { info } = r;
  const fit = r.width && r.height ? cameraFit(info, r.width, r.height) : null;
  const mp = r.width && r.height ? ((r.width * r.height) / 1e6).toFixed(1) : null;
  const rows: [string, string][] = [
    [w.file, r.name],
    [w.type, `${info.format.toUpperCase()} (${r.mime})`],
    [w.size, `${(r.bytes / 1e6).toFixed(2)} MB`],
    [w.pixels, r.width && r.height ? `${r.width} × ${r.height} (${mp} MP)` : w.unreadable],
    [w.recorded, info.exifWidth && info.exifHeight ? `${info.exifWidth} × ${info.exifHeight}` : w.none],
    [w.camera, [info.make, info.model].filter(Boolean).join(" ") || w.none],
    [w.lens, info.lens ?? w.none],
    [w.focal, info.focalMm ? `${info.focalMm.toFixed(2)} mm` : w.none],
    [w.focal35, info.focal35 ? `${info.focal35} mm${fit?.focalPx ? ` → ${Math.round(fit.focalPx)} px` : ""}` : w.none],
    [w.turn, info.orientation ? String(info.orientation) : w.none],
    [w.taken, info.taken ?? w.none],
    [w.location, info.hasExif ? (info.hasLocation ? w.kept : w.removed) : w.none],
    [w.profile, info.profile ?? w.none],
  ];
  return (
    <section className="mt-5 rounded-2xl border border-border bg-card p-4 shadow-soft">
      <h2 className="text-[16px] font-bold text-foreground">{r.route === "photos" ? w.photos : w.files}</h2>
      {!info.hasExif && <p className="mt-2 text-[14px] font-semibold text-red-600 dark:text-red-400">{w.noExif}</p>}
      <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-[14px]">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-muted-foreground">{k}</dt>
            <dd className="break-words font-medium text-foreground" dir="auto">{v}</dd>
          </div>
        ))}
      </dl>
      {fit && (
        <p className={`mt-3 rounded-xl px-3 py-2 text-[14px] font-semibold ${fit.ok ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" : "bg-red-500/15 text-red-700 dark:text-red-300"}`}>
          {fit.ok ? w.fitOk : w.fitNo}
          {!fit.ok && <span className="mt-0.5 block text-[13px] font-normal">{w.fitWhy}</span>}
        </p>
      )}
    </section>
  );
}

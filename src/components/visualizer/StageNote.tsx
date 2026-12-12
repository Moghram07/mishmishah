"use client";

import { X } from "lucide-react";
import { useI18n } from "@/lib/i18n/I18nProvider";

/** A short note on the stage, read out as it comes, with a way to put it away. */
export function StageNote({ text, onClose }: { text: string; onClose: () => void }) {
  const { t } = useI18n();
  return (
    <div role="status" className="pointer-events-auto flex max-w-sm items-start gap-1 rounded-2xl border border-border/60 bg-card/95 pe-1 ps-3.5 text-[13px] font-medium leading-snug text-foreground shadow-lift">
      <p className="py-3">{text}</p>
      <button onClick={onClose} aria-label={t("viz.close")} title={t("viz.close")} className="btn-focus inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:text-foreground">
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}

"use client";

import { useEffect } from "react";
import { useI18n } from "@/lib/i18n/I18nProvider";

/*
  The new phone journey (a prototype at /m, branch mobile-new): its own
  screen over the site's bar and footer, Arabic unless the visitor has chosen
  English before.
*/
export function MobileShell({ children }: { children: React.ReactNode }) {
  const { setLocale, dir } = useI18n();
  useEffect(() => {
    try {
      if (!localStorage.getItem("mishmishah:locale")) setLocale("ar");
    } catch {
      setLocale("ar");
    }
  }, [setLocale]);
  return (
    <div dir={dir} className="fixed inset-0 z-[90] overflow-y-auto overscroll-contain bg-background text-foreground">
      {children}
    </div>
  );
}

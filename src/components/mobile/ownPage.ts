"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { useI18n } from "@/lib/i18n/I18nProvider";

/**
 * The pages a phone sees in their own layout — the home and a fabric's page:
 * under 1024 px the site's bar, its beta notice and its footer step aside
 * for them (their own header and menu carry the same). Desktop's are the
 * site's as ever.
 */
export function usePhoneOwnPage(): boolean {
  const path = usePathname() ?? "";
  return path === "/" || path.startsWith("/fabrics/");
}

/** The private admin (/admin): its own frame on every screen, without the site's bar, notice or footer. */
export function useAdminPage(): boolean {
  const path = usePathname() ?? "";
  return path === "/admin" || path.startsWith("/admin/");
}

/**
 * Gone under 1024 px, as the site's bar, notice and footer are on those
 * pages. Spelled as its media query: the sideways screen (`land`) leaves
 * Tailwind without its `max-lg:` variants.
 */
export const OFF_ON_PHONE = "[@media(max-width:1023.98px)]:hidden";

/** Under 1024 px: where the phone's own pages show. */
export const PHONE_QUERY = "(max-width: 1023.98px)";

/**
 * Arabic first on a phone: a visitor who has never chosen a language sees
 * these pages in Arabic. Runs before the site's own reading of the choice
 * (a child's effect comes before its parent's), so a first visit is told
 * apart from a choice. Desktop keeps the site's own default.
 */
export function useArabicFirst() {
  const { setLocale } = useI18n();
  useEffect(() => {
    if (!window.matchMedia(PHONE_QUERY).matches) return;
    try {
      if (!window.localStorage.getItem("mishmishah:locale")) setLocale("ar");
    } catch {
      setLocale("ar");
    }
  }, [setLocale]);
}

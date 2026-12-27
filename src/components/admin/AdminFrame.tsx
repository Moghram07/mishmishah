"use client";

import { usePathname } from "next/navigation";
import { LocaleToggle } from "@/components/ui/LocaleToggle";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { useI18n } from "@/lib/i18n/I18nProvider";
import { ADMIN_WORDS, type AdminWords } from "./words";

export function useAdminWords(): AdminWords {
  const { locale } = useI18n();
  return ADMIN_WORDS[locale];
}

/**
 * The admin's frame: its name, the language and theme switches, and, once
 * signed in, the way round (photos, add, passkeys) and, at the foot, sign
 * out. Arabic and English, light and dark, as the rest of the site.
 */
export function AdminFrame({ signedIn, children }: { signedIn: boolean; children: React.ReactNode }) {
  const w = useAdminWords();
  const path = usePathname();
  const signOut = async () => {
    await fetch("/api/admin/auth/sign-out", { method: "POST" }).catch(() => null);
    window.location.assign("/admin/sign-in");
  };
  const link = (href: string, label: string) => {
    const on = href === "/admin" ? path === "/admin" || path.startsWith("/admin/photos") : path.startsWith(href);
    return (
      <a
        href={href}
        aria-current={on ? "page" : undefined}
        className={`btn-focus inline-flex min-h-[44px] items-center justify-center rounded-full border px-2 text-center text-[14px] font-semibold leading-tight transition-colors ${on ? "border-apricot-500 bg-apricot-500 text-white" : "border-border bg-card text-foreground hover:border-apricot-400"}`}
      >
        {label}
      </a>
    );
  };
  return (
    <div className="mx-auto max-w-xl px-4 pb-16 pt-4" data-admin>
      <header className="flex items-center justify-between gap-3 border-b border-border pb-3">
        <a href="/admin" className="btn-focus text-[19px] font-bold text-foreground">
          {w.title}
        </a>
        <div className="flex items-center gap-2">
          <LocaleToggle />
          <ThemeToggle />
        </div>
      </header>
      {signedIn && (
        <nav className="mt-3 grid grid-cols-3 gap-2" aria-label={w.title}>
          {link("/admin", w.photos)}
          {link("/admin/add", w.add)}
          {link("/admin/passkeys", w.passkeys)}
        </nav>
      )}
      <div className="mt-5">{children}</div>
      {signedIn && (
        <footer className="mt-10 border-t border-border pt-4 text-center">
          <button
            type="button"
            onClick={signOut}
            data-admin-signout
            className="btn-focus inline-flex min-h-[44px] items-center rounded-full px-4 text-[14px] font-semibold text-muted-foreground underline underline-offset-4 hover:text-foreground"
          >
            {w.signOut}
          </button>
        </footer>
      )}
    </div>
  );
}

/** A plain message box: info, or an error in red. */
export function Note({ kind = "info", children }: { kind?: "info" | "error" | "ok"; children: React.ReactNode }) {
  const tone =
    kind === "error"
      ? "border-red-300 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200"
      : kind === "ok"
        ? "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200"
        : "border-border bg-card text-muted-foreground";
  return <p className={`mt-3 rounded-2xl border px-4 py-3 text-[14px] leading-6 ${tone}`} role={kind === "error" ? "alert" : undefined}>{children}</p>;
}

/**
 * What keeps the admin from working here, said plainly: the session secret
 * missing, no store connected, or a store that belongs to another environment.
 */
export function ProblemNote({ problem }: { problem: string | null }) {
  const w = useAdminWords();
  if (!problem) return null;
  if (problem === "ADMIN_SESSION_SECRET") return <Note kind="error">{w.noSecret}</Note>;
  if (problem.startsWith("No private storage")) return <Note kind="error">{w.noStore}</Note>;
  return (
    <Note kind="error">
      {w.storeWrong}
      <bdi dir="ltr" className="mt-1 block text-[12px] leading-5">
        {problem}
      </bdi>
    </Note>
  );
}

export const buttonClass =
  "btn-focus inline-flex min-h-[48px] w-full items-center justify-center rounded-2xl bg-apricot-500 px-5 text-[16px] font-bold text-white shadow-soft transition-colors hover:bg-apricot-600 disabled:opacity-60";
export const inputClass =
  "btn-focus mt-1 block min-h-[48px] w-full rounded-2xl border border-border bg-card px-4 text-[16px] text-foreground placeholder:text-muted-foreground";

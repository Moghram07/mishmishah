"use client";

import Link from "next/link";
import { useI18n } from "@/lib/i18n/I18nProvider";
import { MessageSquare } from "lucide-react";
import { Logo } from "@/components/ui/Logo";
import { cn } from "@/lib/utils/cn";
import { OFF_ON_PHONE, useAdminPage, usePhoneOwnPage } from "@/components/mobile/ownPage";
import { FeedbackEmail, FeedbackLink } from "@/components/feedback/Feedback";
import { shopJoinMailto } from "@/lib/contact";

export function Footer() {
  const { t } = useI18n();
  const own = usePhoneOwnPage();
  const admin = useAdminPage();

  // Only links that lead somewhere real. Privacy and terms return with accounts.
  const columns: { title: string; links: { label: string; href: string }[] }[] =
    [
      {
        title: t("footer.explore"),
        links: [
          { label: t("footer.discover"), href: "/discover" },
          { label: t("footer.visualizer"), href: "/visualizer" },
        ],
      },
      {
        title: t("footer.sell"),
        // until shop accounts exist, a shop joins by email
        links: [{ label: t("footer.becomeSeller"), href: shopJoinMailto() }],
      },
      {
        title: t("footer.company"),
        links: [{ label: t("footer.about"), href: "/#why" }],
      },
    ];

  if (admin) return null;
  return (
    <footer className={cn("border-t border-border bg-muted/40", own && OFF_ON_PHONE)}>
      <div className="container-wide py-14">
        <div className="grid gap-10 lg:grid-cols-[1.4fr_repeat(3,1fr)]">
          <div className="max-w-xs">
            <Logo href={null} />
            <p className="mt-4 text-sm text-muted-foreground">
              {t("footer.tagline")}
            </p>
            {/* feedback on the beta: the link, and the address to copy for a phone with no mail app */}
            <div className="mt-5 flex flex-col items-start gap-2">
              <FeedbackLink className="inline-flex items-center gap-1.5 text-sm font-semibold text-apricot-600 underline-offset-4 hover:underline dark:text-apricot-400">
                <MessageSquare className="h-4 w-4" />
                {t("feedback.send")}
              </FeedbackLink>
              <FeedbackEmail />
            </div>
          </div>

          {columns.map((col) => (
            <div key={col.title}>
              <h4 className="mb-4 text-sm font-semibold text-foreground">
                {col.title}
              </h4>
              <ul className="space-y-2.5">
                {col.links.map((l) => (
                  <li key={l.label}>
                    {l.href.startsWith("mailto:") ? (
                      <a href={l.href} className="text-sm text-muted-foreground transition-colors hover:text-apricot-600">
                        {l.label}
                      </a>
                    ) : (
                      <Link
                        href={l.href}
                        className="text-sm text-muted-foreground transition-colors hover:text-apricot-600"
                      >
                        {l.label}
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="mt-12 flex flex-col items-center justify-between gap-3 border-t border-border pt-6 text-sm text-muted-foreground sm:flex-row">
          <p>
            © {new Date().getFullYear()} {t("brand.name")}. {t("footer.rights")}
          </p>
        </div>
      </div>
    </footer>
  );
}

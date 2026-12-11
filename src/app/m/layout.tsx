import type { Metadata } from "next";
import { MobileShell } from "@/components/mobile/MobileShell";

/* The new phone journey — a prototype, on branch mobile-new only. Not for search engines. */
export const metadata: Metadata = { title: "النموذج الجديد", robots: { index: false, follow: false } };

export default function MobileLayoutRoute({ children }: { children: React.ReactNode }) {
  return <MobileShell>{children}</MobileShell>;
}

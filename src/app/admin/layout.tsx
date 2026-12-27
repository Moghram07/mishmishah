import type { Metadata } from "next";

/*
  The private admin (the phone-fabric plan, round 3): Face ID sign-in, the
  shop photos. Every page checks the session on the server before it shows
  anything; kept out of search and out of every cache (next.config.mjs).
*/
export const metadata: Metadata = {
  title: "Admin",
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false, noimageindex: true } },
  referrer: "no-referrer",
};

export const dynamic = "force-dynamic";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return children;
}

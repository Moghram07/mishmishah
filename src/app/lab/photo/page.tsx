import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PhotoLab } from "@/components/lab/PhotoLab";

/*
  A private test page (the phone-fabric plan, round 1, 2026-12-26): what of a
  photo survives the phone's upload — its size, its lens data, its colour
  profile — read in the phone's own browser; nothing is sent. Linked from
  nowhere, kept out of search, and not on the live site: a preview only
  (previews sit behind Vercel's sign-in).
*/
export const metadata: Metadata = { title: "Photo test", robots: { index: false, follow: false } };

export default function PhotoLabPage() {
  if (process.env.VERCEL_ENV === "production") notFound();
  return <PhotoLab />;
}

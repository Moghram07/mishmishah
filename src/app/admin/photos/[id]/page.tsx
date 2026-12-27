import { notFound, redirect } from "next/navigation";
import { AdminFrame } from "@/components/admin/AdminFrame";
import { PhotoDetail } from "@/components/admin/PhotoDetail";
import { readMeta } from "@/lib/admin/server/photos";
import { currentAdmin } from "@/lib/admin/server/session";

export const dynamic = "force-dynamic";

/** One photo: its preview, what it is, the original, delete. */
export default async function PhotoPage({ params }: { params: Promise<{ id: string }> }) {
  if (!(await currentAdmin())) redirect("/admin/sign-in");
  const { id } = await params;
  const meta = await readMeta(id);
  if (!meta) notFound();
  return (
    <AdminFrame signedIn>
      <PhotoDetail meta={meta} />
    </AdminFrame>
  );
}

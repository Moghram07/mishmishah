import { redirect } from "next/navigation";
import { AdminFrame } from "@/components/admin/AdminFrame";
import { PhotoGrid } from "@/components/admin/PhotoGrid";
import { listPhotos } from "@/lib/admin/server/photos";
import { currentAdmin } from "@/lib/admin/server/session";
import { storeMode } from "@/lib/admin/server/store";

export const dynamic = "force-dynamic";

/** The admin's first page: the photos, newest first. Signed out, the sign-in. */
export default async function AdminHome() {
  if (!(await currentAdmin())) redirect("/admin/sign-in");
  const mode = storeMode();
  const photos = mode === "none" ? [] : await listPhotos();
  return (
    <AdminFrame signedIn>
      <PhotoGrid photos={photos} mode={mode} />
    </AdminFrame>
  );
}

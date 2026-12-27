import { redirect } from "next/navigation";
import { AdminFrame } from "@/components/admin/AdminFrame";
import { AddPhoto } from "@/components/admin/AddPhoto";
import { currentAdmin } from "@/lib/admin/server/session";
import { storeMode } from "@/lib/admin/server/store";

export const dynamic = "force-dynamic";

/** A shop photo, full size, from the phone straight to private storage, with its location taken out first. */
export default async function AddPhotoPage() {
  if (!(await currentAdmin())) redirect("/admin/sign-in");
  return (
    <AdminFrame signedIn>
      <AddPhoto mode={storeMode()} />
    </AdminFrame>
  );
}

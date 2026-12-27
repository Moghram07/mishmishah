import { redirect } from "next/navigation";
import { AdminFrame } from "@/components/admin/AdminFrame";
import { SignIn } from "@/components/admin/SignIn";
import { currentAdmin } from "@/lib/admin/server/session";
import { storeMode } from "@/lib/admin/server/store";

export const dynamic = "force-dynamic";

/** The way in: Face ID (or the laptop's Windows Hello). It shows nothing private. */
export default async function SignInPage() {
  if (await currentAdmin()) redirect("/admin");
  return (
    <AdminFrame signedIn={false}>
      <SignIn noStore={storeMode() === "none"} />
    </AdminFrame>
  );
}

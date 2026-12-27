import { redirect } from "next/navigation";
import { AdminFrame } from "@/components/admin/AdminFrame";
import { Setup } from "@/components/admin/Setup";
import { setupCodeSet } from "@/lib/admin/server/passkeys";
import { currentAdmin } from "@/lib/admin/server/session";
import { storeMode } from "@/lib/admin/server/store";

export const dynamic = "force-dynamic";

/**
 * The first passkeys, with the setup code. It shows only the form: whether a
 * code is right, and whether there is room for another passkey, is told only
 * after a right code. Signed in, the passkeys page adds the second.
 */
export default async function SetupPage() {
  if (await currentAdmin()) redirect("/admin/passkeys");
  return (
    <AdminFrame signedIn={false}>
      <Setup codeSet={setupCodeSet()} noStore={storeMode() === "none"} />
    </AdminFrame>
  );
}

import { notFound, redirect } from "next/navigation";
import { AdminFrame } from "@/components/admin/AdminFrame";
import { Setup } from "@/components/admin/Setup";
import { setupCodeSet } from "@/lib/admin/server/passkeys";
import { currentAdmin, sessionKeyReady } from "@/lib/admin/server/session";
import { storeProblem } from "@/lib/admin/server/store";

export const dynamic = "force-dynamic";

/**
 * The first passkeys, with the setup code. Without ADMIN_SETUP_CODE set, there
 * is no such page (404): the user removes the code once the passkeys are made,
 * and setup closes itself. It shows only the form: whether a code is right,
 * and whether there is room for another passkey, is told only after a right
 * code. Signed in, the passkeys page adds the second.
 */
export default async function SetupPage() {
  if (!setupCodeSet()) notFound();
  if (await currentAdmin()) redirect("/admin/passkeys");
  const problem = sessionKeyReady() ? await storeProblem() : "ADMIN_SESSION_SECRET";
  return (
    <AdminFrame signedIn={false}>
      <Setup problem={problem} />
    </AdminFrame>
  );
}

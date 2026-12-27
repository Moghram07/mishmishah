import { redirect } from "next/navigation";
import { AdminFrame } from "@/components/admin/AdminFrame";
import { SignIn } from "@/components/admin/SignIn";
import { setupCodeSet } from "@/lib/admin/server/passkeys";
import { currentAdmin, sessionKeyReady } from "@/lib/admin/server/session";
import { storeProblem } from "@/lib/admin/server/store";

export const dynamic = "force-dynamic";

/** The way in: Face ID (or the laptop's Windows Hello). It shows nothing private; the link to setup only while setup is open. */
export default async function SignInPage() {
  if (await currentAdmin()) redirect("/admin");
  const problem = sessionKeyReady() ? await storeProblem() : "ADMIN_SESSION_SECRET";
  return (
    <AdminFrame signedIn={false}>
      <SignIn problem={problem} setupOpen={setupCodeSet()} />
    </AdminFrame>
  );
}
